import {expand} from "../lib/productionPolicy";
import {useEditorStore} from "../store/useEditorStore";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { checkpoint, type ExportProgress } from "../lib/exportJob";
import { proSizeRange, readProFile, releaseProFile, type ProReview } from "../lib/exportReview";
import type { Layer } from "../lib/recipe";
import { ExportOmissions } from "./ExportOmissions";
import type { Group } from "three";
import { Box, Check, Download, Group as GroupIcon, Layers, MousePointer2, Type } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { componentGroups } from "../lib/componentGroups";
import { libraryKey, readLibrary, visibleSets } from "../lib/partLibrary";
import type { PaintGroup } from "../lib/paintGroups";
import { layoutExportChoices, prepareExport, type ExportScope } from "../lib/exportScope";
import {
  disposeOwnedExportGeometries,
  exportDesign,
  exportFixedSceneImage,
  exportViewportImage,
  type DesignExportFormat,
  type DesignExportSelection,
  type PreviewImageMode,
} from "../lib/exportScene";
import type { PartsReport } from "./EditorModel";
import { BALANCED_CALIBRATION_STUDIO } from "../lib/studioEnvironment";
import { ExportPreview } from "./ExportPreview";

interface Props {
  source: RefObject<Group>;
  en: boolean;
  display: boolean;
  memberId: string | null;
  format: DesignExportFormat;
  name: string;
  report: PartsReport | null;
  selected: DesignExportSelection[];
  groups: readonly PaintGroup[];
  hidden: number[];
  layers: readonly Layer[];
  blocked: boolean;
  close: () => void;
}

export function ExportManager({
  source,
  en,
  display,
  memberId,
  format: initialFormat,
  name,
  report,
  selected,
  groups,
  hidden,
  layers,
  blocked,
  close,
}: Props) {
  const tr = (english: string, chinese: string) => (en ? english : chinese);
  const [scope, setScope] = useState<ExportScope>("all");
  const [format,setFormat] = useState<DesignExportFormat>(initialFormat);
  const [mode, setMode] = useState<"pro" | "basic" | "png" | "jpeg">(display ? "pro" : "basic");
  const [view, setView] = useState<PreviewImageMode>("front");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const running = useRef<AbortController | null>(null);
  const cancel = () => {
    if (!running.current) return;
    running.current.abort();
    setCancelling(true);
  };
  const stages = {
    prepare: tr("Preparing model", "準備模型"),
    layout: tr("Mapping surfaces", "整理表面"),
    finish: tr("Baking finishes", "生成材質貼圖"),
    pack: tr("Packing GLB", "組裝 GLB"),
    review: tr("Opening preview", "讀取預覽"),
    ready: tr("Starting download", "準備下載"),
  };
  const [status, setStatus] = useState("");
  const host = useRef<HTMLDivElement>(null);
  const [snapshot] = useState(() => {
    const inspection = report?.inspection;
    const choices = groups.map((group) => ({
      id: "paint-" + group.id,
      name: group.name,
      members: group.members,
    }));
    choices.push(...layoutExportChoices(layers));
    if (inspection) {
      let library = readLibrary(null, 0);
      try {
        library = readLibrary(
          localStorage.getItem(libraryKey(memberId ?? undefined, inspection.key)),
          inspection.meshes.length,
        );
      } catch {
        /* Automatic groups are available even without browser storage. */
      }
      for (const set of visibleSets(library, componentGroups(inspection.meshes), en)) {
        choices.push({
          id: set.id,
          name: set.name,
          members: set.indices.map((id) => ({ kind: "part", id: String(id) })),
        });
      }
    }
    const rules=useEditorStore.getState().manufacturing;
    if(inspection && rules?.key===inspection.key){
      for(const unit of rules.groups.filter(g=>g.policy?.mode==="linked")){
        choices.unshift({id:"unit-"+unit.indices[0],name:unit.name,members:unit.indices.map(id=>({kind:"part",id:String(id)}))});
      }
      for(const item of choices){
        const ids=item.members.filter(m=>m.kind==="part").map(m=>Number(m.id));
        if(ids.length)item.members=[...item.members.filter(m=>m.kind!=="part"),...expand(rules.groups,ids).map(id=>({kind:"part" as const,id:String(id)}))];
      }
    }
    return {
      root: source.current,
      choices,
      selected,
      hidden: new Set(hidden),
      visible: new Set(layers.filter((l) => l.visible).map((l) => l.id)),
      layers,
      report,
    };
  });
  const [groupId, setGroupId] = useState(snapshot.choices[0]?.id ?? "");
  const choice = snapshot.choices.find((g) => g.id === groupId);
  const plan = useMemo(() => {
    if (!snapshot.root) return null;
    try {
      return prepareExport(snapshot.root, {
        scope,
        hiddenParts: snapshot.hidden,
        visibleLayers: snapshot.visible,
        members: scope === "group" ? choice?.members : snapshot.selected,
      });
    } catch {
      return null;
    }
  }, [snapshot, scope, choice]);
  useEffect(
    () => () => {
      if (plan?.content && plan.zone) disposeOwnedExportGeometries(plan.content);
    },
    [plan],
  );
  const image = mode === "png" || mode === "jpeg";
  const empty = !plan?.content;
  const options = [
    ["all", Layers, "All visible layers", "所有可見圖層", false],
    ["selection", MousePointer2, "Selected layers", "已選圖層", !snapshot.selected.length],
    ["group", GroupIcon, "Choose a group", "指定分組", !snapshot.choices.length],
    ["body", Box, "Product body", "原始產品主體", false],
    ["branding", Type, "Text & logos", "新增文字及 Logo", !snapshot.visible.size],
  ] as const;
  const [review, setReview] = useState<ProReview | null>(null);
  const [showFile, setShowFile] = useState(false);
  const [actual, setActual] = useState<{ source: Group; size: number } | null>(null);
  const pro = mode === "pro" && !plan?.zone;
  const current = pro && review?.source === plan?.content ? review : null;
  const range = proSizeRange(plan?.triangles ?? 0);
  const size = actual?.source === plan?.content ? actual?.size : undefined;
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      running.current?.abort();
    };
  }, []);
  useEffect(
    () => () => {
      if (review) releaseProFile(review);
    },
    [review],
  );
  useEffect(() => {
    setReview(null);
    setActual(null);
    setShowFile(false);
    setStatus("");
  }, [plan, mode]);
  const processExport = async (inspect = false) => {
    const content = plan?.content;
    if (!content || blocked || busy || running.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    running.current = controller;
    const job = { signal, report: setProgress };
    setCancelling(false);
    if (pro) setProgress({ stage: "prepare", percent: 0 });
    setBusy(true);
    setStatus("");
    try {
      if (display) {
        const { data, error } = await supabase.auth.getUser();
        if (error || !memberId || data.user?.id !== memberId || data.user.is_anonymous)
          throw Error(tr("Sign in again to download.", "請重新登入後下載。"));
      }
      signal.throwIfAborted();
      if (!active.current || !source.current || source.current !== snapshot.root)
        throw Error(tr("Reopen the preview.", "請重新開啟預覽。"));
      const base = name.replace(/\.(obj|stl|glb)$/i, "") + "-" + scope;
      const canvas = host.current?.querySelector("canvas");
      if (image && view === "current-view" && !canvas) throw Error(tr("Preview loading", "預覽載入中"));
      if (inspect && !pro) return;
      const result = image
        ? view === "current-view"
          ? await exportViewportImage(canvas!, base, mode)
          : await exportFixedSceneImage(
              content,
              base,
              mode,
              view,
              display ? BALANCED_CALIBRATION_STUDIO : undefined,
            )
        : pro
          ? (current?.result ?? (await (await import("../lib/exportPro")).exportPro(content, undefined, job)))
          : await exportDesign(content, format, base);
      signal.throwIfAborted();
      if (!active.current || source.current !== snapshot.root) return;
      if (pro) setActual({ source: content, size: result.blob.size });
      if (inspect && "warnings" in result) {
        await checkpoint(job, "review", 97);
        const file = await readProFile(result, content, job);
        if (signal.aborted || !active.current || source.current !== snapshot.root) {
          releaseProFile(file);
          signal.throwIfAborted();
          return;
        }
        setReview(file);
        setShowFile(true);
        setStatus(tr("100% · Preview ready", "100% · 預覽完成"));
        return;
      }
      if (pro) await checkpoint(job, "ready", 99);
      if (!active.current || source.current !== snapshot.root) return;
      const link = document.createElement("a");
      link.download = mode === "pro" && !plan.zone ? "WINC-Export-Pro-" + scope + ".glb" : result.filename;
      link.href = URL.createObjectURL(result.blob);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      setStatus(
        [...(pro ? ["100%"] : []), link.download, ...("warnings" in result ? result.warnings : [])].join(
          " · ",
        ),
      );
    } catch (error) {
      if (!active.current) return;
      if (signal.aborted) {
        setStatus(tr("Cancelled. Your design is unchanged.", "已取消，設計保持不變。"));
        return;
      }
      setStatus(
        inspect
          ? tr(
              "Could not load this GLB. Try a smaller group or download directly.",
              "未能讀回 GLB，請縮小分組或直接下載。",
            )
          : error instanceof Error
            ? error.message
            : tr("Export failed", "匯出失敗"),
      );
    } finally {
      running.current = null;
      if (active.current) {
        setProgress(null);
        setBusy(false);
      }
    }
  };
  const style =
    "rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-sm text-stone-700 hover:border-teal-700 aria-pressed:border-teal-800 aria-pressed:bg-teal-50 aria-pressed:text-teal-950 disabled:opacity-40";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent
        data-testid="design-export-panel"
        onKeyDown={(e) => e.stopPropagation()}
        onEscapeKeyDown={(e) => {
          if (progress) {
            e.preventDefault();
            cancel();
          }
        }}
        className="flex max-h-[94dvh] w-[96vw] max-w-[1100px] flex-col gap-0 overflow-auto rounded-xl border-0 p-0 text-left"
      >
        <header className={`shrink-0 border-b bg-white px-5 py-4 ${progress ? "sticky top-0 z-10" : ""}`}>
          {progress && (
            <div className="flex items-center gap-4 pr-6" data-testid="export-progress">
              <div className="min-w-0 flex-1">
                <div className="mb-2 flex items-center justify-between gap-2 font-semibold text-teal-950">
                  <span role="status" className="text-sm">
                    {cancelling ? tr("Cancelling…", "正在取消…") : stages[progress.stage]}
                  </span>
                  <span className="tabular-nums">{progress.percent}%</span>
                </div>
                <div
                  role="progressbar"
                  aria-label="Export Pro"
                  aria-valuenow={progress.percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-2 overflow-hidden rounded-full bg-stone-100"
                >
                  <div
                    className="h-full rounded-full bg-teal-700"
                    style={{ width: progress.percent + "%" }}
                  />
                </div>
              </div>
              <button
                type="button"
                data-testid="export-cancel"
                className={style}
                disabled={cancelling}
                onClick={cancel}
              >
                {tr("Cancel", "取消匯出")}
              </button>
            </div>
          )}
          <div className={progress ? "sr-only" : "pr-6"}>
            <DialogTitle className="text-lg font-semibold text-teal-950">
              {tr("Export Manager", "匯出管理")}
            </DialogTitle>
            <DialogDescription className="mt-1 text-xs">
              {tr(
                "Hidden layers are excluded. Drag to rotate the preview.",
                "隱藏圖層不會匯出。拖動預覽可旋轉，滾輪可縮放。",
              )}
            </DialogDescription>
          </div>
        </header>
        <div className="grid min-h-0 md:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col bg-[#efefec]">
            {pro && !empty && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-white px-4 py-2 text-xs">
                <div className="flex items-center gap-1 rounded-lg bg-stone-100 p-1">
                  <button
                    className="rounded-md px-3 py-2 aria-pressed:bg-teal-900 aria-pressed:text-white"
                    data-testid="show-editor"
                    aria-pressed={!current || !showFile}
                    onClick={() => setShowFile(false)}
                  >
                    {tr("Editor", "編輯器")}
                  </button>
                  {current ? (
                    <button
                      className="rounded-md px-3 py-2 aria-pressed:bg-teal-900 aria-pressed:text-white"
                      data-testid="show-pro"
                      aria-pressed={showFile}
                      onClick={() => setShowFile(true)}
                    >
                      GLB
                    </button>
                  ) : (
                    <button
                      data-testid="read-pro"
                      className="rounded-md bg-white px-3 py-2 text-teal-900 shadow-sm disabled:opacity-50"
                      disabled={busy || blocked}
                      onClick={() => processExport(true)}
                    >
                      {busy ? tr("Preparing…", "準備中…") : tr("Preview GLB", "預覽實際 GLB")}
                    </button>
                  )}
                </div>
                {current && (
                  <button
                    type="button"
                    disabled={busy}
                    data-testid="release-pro"
                    onClick={() => {
                      setReview(null);
                      setShowFile(false);
                      setStatus("");
                    }}
                    className="rounded-md px-2 py-2 text-teal-900 hover:bg-teal-50"
                  >
                    {tr("Release preview", "釋放預覽記憶體")}
                  </button>
                )}
                <span className="tabular-nums text-stone-600" data-testid="export-file-size">
                  {size != null
                    ? tr("Actual", "實際") + " " + (size / 1e6).toFixed(2)
                    : tr("Est.", "預計") + " " + range.join("–")}{" "}
                  MB
                </span>
              </div>
            )}
            <div className="h-[32dvh] min-h-52 md:h-auto md:flex-1">
              {plan?.content ? (
                <ExportPreview
                  decoded={showFile && current ? current.scene : undefined}
                  display={display}
                  content={plan.content}
                  en={en}
                  host={host}
                />
              ) : (
                <div className="grid h-full place-items-center px-6 text-sm text-stone-600" role="status">
                  {tr("No visible geometry in this scope.", "此範圍沒有可見模型，請更改選項。")}
                </div>
              )}
            </div>
            <div
              className="flex flex-wrap gap-x-5 gap-y-1 border-t bg-white px-5 py-3 text-xs tabular-nums text-stone-700"
              data-testid="export-summary"
            >
              <span>
                {tr("Parts", "部件")} <b>{plan?.parts ?? 0}</b>
              </span>
              <span>
                {tr("Text & logos", "圖文")} <b>{plan?.layers ?? 0}</b>
              </span>
              <span>
                {tr("Triangles", "三角面")} <b>{(plan?.triangles ?? 0).toLocaleString("en-US")}</b>
              </span>
            </div>
            <ExportOmissions
              key={scope + groupId}
              en={en}
              hidden={snapshot.hidden}
              report={snapshot.report}
              layers={snapshot.layers}
              plan={plan}
            />
          </div>
          <div className="border-l p-5 md:h-[min(77dvh,660px)] md:overflow-auto">
            <fieldset disabled={busy} className="space-y-1.5">
              <legend className="mb-2 text-xs font-semibold text-stone-500">
                {tr("INCLUDE", "匯出範圍")}
              </legend>
              {options.map(([id, Icon, english, chinese, disabled]) => (
                <button
                  key={id}
                  type="button"
                  className={style + " flex w-full items-center gap-3"}
                  data-testid={"export-scope-" + id}
                  aria-pressed={scope === id}
                  disabled={disabled}
                  onClick={() => {
                    setScope(id);
                    setStatus("");
                    if (
                      id === "selection" &&
                      snapshot.selected.some((s) => s.kind === "zone") &&
                      mode === "pro"
                    )
                      setMode("basic");
                  }}
                >
                  <Icon size={16} />
                  {tr(english, chinese)}
                  {scope === id && <Check className="ml-auto" size={16} />}
                </button>
              ))}
              {scope === "group" && (
                <select
                  data-testid="export-group"
                  aria-label={tr("Group", "分組")}
                  className={style + " w-full"}
                  value={groupId}
                  onChange={(e) => {
                    setGroupId(e.target.value);
                    setStatus("");
                  }}
                >
                  {snapshot.choices.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              )}
            </fieldset>
            <p className="mt-2 text-xs leading-relaxed text-stone-500">
              {plan?.zone
                ? tr("Only the zone's current faces are included.", "只包括所選分區目前可見的面。")
                : scope === "body"
                  ? tr(
                      "Visible product parts with current finishes, without added lettering or logos.",
                      "保留可見主體及現有材質，不包括後加圖文。",
                    )
                  : scope === "branding"
                    ? tr("Keeps the position of each visible design layer.", "保留各可見圖文在模型上的位置。")
                    : tr(
                        "Select layers or create groups in the editor first.",
                        "可先在編輯器選取圖層或建立分組。",
                      )}
            </p>
            <fieldset disabled={busy} className="mt-5 grid grid-cols-2 gap-1.5">
              <legend className="mb-2 text-xs font-semibold text-stone-500">{tr("FORMAT", "格式")}</legend>
              {display && (
                <button
                  className={style}
                  data-testid="export-pro"
                  disabled={plan?.zone}
                  aria-pressed={mode === "pro"}
                  onClick={() => {
                    setMode("pro");
                    setStatus("");
                  }}
                >
                  Export Pro
                </button>
              )}
              {(["glb","obj","stl"] as const).map(f=>
                <button key={f} className={style} data-testid={f==="glb"?"export-standard":"export-"+f}
                  aria-pressed={mode==="basic" && format===f}
                  onClick={()=>{setFormat(f);setMode("basic");setStatus("")}}>
                  {f==="glb" ? tr("Basic GLB","基本 GLB") : f==="obj" ? "OBJ + MTL" : "STL"}
                </button>)}
              {(["png", "jpeg"] as const).map((f) => (
                <button
                  key={f}
                  className={style}
                  data-testid={"export-" + f}
                  aria-pressed={mode === f}
                  onClick={() => {
                    setMode(f);
                    setStatus("");
                  }}
                >
                  {f.toUpperCase()}
                </button>
              ))}
              {image && (
                <select
                  data-testid="preview-image-mode"
                  className={style + " col-span-2"}
                  value={view}
                  aria-label={tr("View", "角度")}
                  onChange={(e) => {
                    setView(e.target.value as PreviewImageMode);
                    setStatus("");
                  }}
                >
                  <option value="front">{tr("Front", "正面")} · 1200 × 1200</option>
                  <option value="studio-render">{tr("Angled", "斜角")} · 1200 × 1200</option>
                  <option value="current-view">{tr("Current preview angle", "目前預覽角度")}</option>
                </select>
              )}
            </fieldset>
            <p className="my-3 text-xs leading-relaxed text-stone-600">
              {image
                ? tr("Image only. Use GLB for 3D geometry.", "只輸出圖片，不包含立體幾何。")
                : mode === "pro"
                  ? tr(
                      "Full mesh and baked finishes. Preview reads the download file. Reflections vary by viewer.",
                      "保留原精度網格及烘焙材質。預覽會讀取下載檔，反光視乎檢視軟件。",
                    )
                  : format === "obj"
                    ? tr(
                        "ZIP with OBJ and MTL. Some surface effects may differ.",
                        "ZIP 內含 OBJ 及 MTL，部分材質效果可能有差異。",
                      )
                    : format === "stl"
                      ? tr("Geometry only · No material or colour.", "只有幾何，不含材質或顏色。")
                      : tr(
                          "Standard materials only. Procedural finish and Zone effects may differ.",
                          "保留標準材質，程序紋理及分區效果可能有差異。",
                        )}
            </p>
            {pro && range[1] > 200 && (
              <p className="mb-2 text-xs text-amber-800">
                {tr(
                  "Large file. Preview needs extra memory. You can also download directly.",
                  "大型檔案，預覽需要額外記憶體，亦可直接下載。",
                )}
              </p>
            )}
            {blocked && (
              <p role="alert" className="mb-2 text-xs text-amber-800">
                {tr(
                  "Resolve placement or finish editing before export.",
                  "請先處理超出範圍的圖文或完成編輯。",
                )}
              </p>
            )}
            <button
              type="button"
              data-testid={image ? "preview-image-download" : "design-export-download"}
              disabled={blocked || empty || busy}
              onClick={() => processExport()}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-teal-900 px-3 py-3 text-sm font-semibold text-white disabled:opacity-40"
            >
              <Download size={16} />
              {busy ? tr("Preparing…", "準備中…") : tr("Download", "下載")}{" "}
              {image ? mode.toUpperCase() : pro ? "GLB" : format.toUpperCase()}
            </button>
            {status && (
              <p role="status" className="mt-2 break-words text-xs">
                {status}
              </p>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
