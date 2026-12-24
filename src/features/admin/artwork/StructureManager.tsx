import {Production} from "./Production";
import { useArtworkText } from "@/features/admin/artwork/useArtworkText";
import { StructureBatch } from "./StructureBatch";
import { StructureHistory } from "./StructureHistory";
import { StructureBox } from "./StructureBox";
import { StructureTools } from "./StructureTools";
import { inStructureBox, describeParts, suggestedNames } from "../../editor/lib/structureProfile";
import { StructureThumbnail } from "../../editor/components/StructureThumbnail";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Mesh } from "three";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { catalogue, loadDisplay, type DisplayModel } from "../../editor/lib/displayGeometry";
import { displayLayers } from "../../editor/lib/displayLayers";
import { emptyRecipe } from "../../editor/lib/recipe";
import { viewer } from "../../editor/lib/artworkViewer";
import { finishNames } from "../../editor/lib/materials/approvedPreview";
import { structureSets } from "../../editor/lib/structureSets";
import { transfer, validLayout, type StructureGroup } from "../../editor/lib/structureLayout";
import { readStructure } from "../../editor/hooks/useStructure";
import { rulesSchema } from "../../editor/lib/processingRules";

type Model = DisplayModel & { private?: boolean };
async function models(signal: AbortSignal) {
  const access = await supabase.rpc("artwork_access").abortSignal(signal);
  if (!access.data) throw Error("Operator required");
  const list: Model[] = await catalogue(signal,"admin");
  for (let from = 0; ; from += 300) {
    const { data, error } = await supabase
      .from("artwork_releases")
      .select("serial_no,model_key,category,layers,chunks")
      .eq("stage", "review")
      .order("serial_no")
      .range(from, from + 299)
      .abortSignal(signal);
    if (error) throw error;
    for (const r of data)
      list.push({
        id: "A" + r.serial_no,
        key: r.model_key,
        kind: "obj",
        private: true,
        layers: r.layers,
        chunks: r.chunks,
        category: r.category,
        parents: [],
        cards: [],
        points: [],
        missing: 0,
        faces: r.layers.reduce((a, b) => a + b, 0),
      });
    if (data.length < 300) break;
  }
  return list;
}

const input = "border rounded px-3 h-9 min-w-0 bg-white text-sm";
export default function StructureManager({ close, en }: { close: () => void; en: boolean }) {
  const t = useArtworkText(en);
  const {
    data: list = [],
    isError,
    isLoading,
  } = useQuery({
    queryKey: ["structure-models"],
    queryFn: ({ signal }) => models(signal),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const [search, filter] = useState(""),
    [key, choose] = useState(sessionStorage.getItem("cms-model")??""),
    [dirty, mark] = useState(false),
    [busy, lock] = useState(false);
  const [batch, showBatch] = useState(false);
  useEffect(()=>{if(key)sessionStorage.setItem("cms-model",key)},[key]);
  const current = list.find((m) => m.key === key);
  const leave = () => !dirty || confirm(t("放棄未儲存的修改？", "Discard unsaved changes?", "放弃未储存的修改？"));
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const [reviewOnly,review]=useState(false);
  const {data:coverage}=useQuery({queryKey:["production-coverage"],queryFn:async()=>{
    const {data,error}=await supabase.rpc("production_coverage");
    if(error)throw error;
    return data as Record<string,number>;
  }});
  const pending=(m:Model)=>(coverage?.[m.key]??0)<m.layers.length;
  const choices = list.filter(m=>!reviewOnly||pending(m)).filter((m) =>
    ("#" + m.id + " " + m.category).toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <div className="space-y-4 text-sm">
      <div className="flex items-center flex-wrap gap-3">
        <button disabled={busy} onClick={() => leave() && close()}>
          ← {t("產品", "Products", "产品")}
        </button>
        <h1 className="text-2xl font-semibold mr-auto">{t("結構管理", "Structure Manager", "结构管理")}</h1>
        <Button
          disabled={busy || isLoading || isError}
          onClick={() => {
            if (leave()) {
              mark(false);
              choose("");
              showBatch(!batch);
            }
          }}
        >
          {batch ? t("返回款式", "Browse artwork") : t("批量覆核", "Batch review")}
        </Button>
        {coverage && <Button variant="outline" aria-pressed={reviewOnly} className="aria-pressed:bg-teal-100" onClick={()=>review(!reviewOnly)}>
          {t("待分類","Needs classification","待分类")} · {list.filter(pending).length}
        </Button>}
        <input
          type="search"
          className={input + " w-40"}
          aria-label="Model search"
          disabled={busy}
          placeholder={t("搜尋款號", "Search artwork", "搜寻款号")}
          value={search}
          onChange={(e) => filter(e.target.value)}
        />
        <select
          aria-label="Artwork"
          className={input + " max-w-full"}
          disabled={busy || batch}
          value={key}
          onChange={(e) => {
            if (leave()) {
              mark(false);
              choose(e.target.value);
            }
          }}
        >
          <option value="">
            {t("選擇款式", "Choose artwork", "选择款式")} ({choices.length})
          </option>
          {list
            .filter((m) => m === current || choices.includes(m))
            .map((m) => (
              <option value={m.key} key={m.key}>
                #{m.id} · {en?m.category.replace(/^[^ ]+ /,""):m.category.split(" ")[0]} · {m.layers.length} {t("件", "parts")}{" "}
                {coverage && (coverage[m.key]??0)+"/"+m.layers.length} {m.private ? t("私人", "Private") : ""}
              </option>
            ))}
        </select>
      </div>
      <div hidden={!batch}>
        <StructureBatch
          list={choices}
          en={en}
          lock={lock}
          open={(id) => {
            showBatch(false);
            choose(id);
          }}
        />
      </div>
      {batch ? null : isLoading ? (
        "…"
      ) : isError ? (
        <p role="alert">{t("無法讀取，請檢查素材庫權限。", "Check artwork access and connection.", "无法读取，请检查素材库权限。")}</p>
      ) : current ? (
        <Edit key={key} m={current} {...{ en, mark, lock, dirty, busy }} />
      ) : (
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {choices.map((m) => (
            <button
              className="rounded border p-4 text-left hover:bg-teal-50"
              key={m.key}
              onClick={() => choose(m.key)}
            >
              <b>
                #{m.id} · {en?m.category.replace(/^[^ ]+ /,""):m.category.split(" ")[0]}
              </b>
              <p>
                {m.layers.length.toLocaleString()} {t("件", "parts")}{" "}
                {m.private ? t("· 私人", "· Private") : ""}
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Edit({
  m,
  en,
  mark,
  lock,
  dirty,
  busy,
}: {
  m: Model;
  en: boolean;
  mark: (v: boolean) => void;
  lock: (v: boolean) => void;
  dirty: boolean;
  busy: boolean;
}) {
  const t = useArtworkText(en);
  const canvas = useRef<HTMLCanvasElement>(null),
    scene = useRef<ReturnType<typeof viewer> | null>(null);
  // Language switches must not reload geometry or discard an edited name.
  const initialEnglish = useRef(en);
  const [shape, analyse] = useState<{ meshes: Mesh[]; profile: number[][] }>();
  const [groups, set] = useState<StructureGroup[]>([]),
    [original, base] = useState<StructureGroup[]>([]);
  const [revision, rev] = useState(0),
    [progress, report] = useState(0),
    [attempt, retry] = useState(0);
  const [active, focus] = useState(0),
    [selected, select] = useState<number[]>([]),
    [target, to] = useState(-1),
    [newName, name] = useState("");
  const [solo, isolate] = useState(false),
    [state, say] = useState("loading"),
    [auto, automatic] = useState(true);
  const [query, filter] = useState(""),
    [page, turn] = useState(0),
    [history, remember] = useState<StructureGroup[][]>([]);
  const ends = useMemo(() => {
    let end = 0;
    return m.layers.map((n) => (end += n));
  }, [m]);
  const [boxing, boxMode] = useState(false),
    [over, hover] = useState(-1);
  const dragging = useRef<number[]>([]);
  function drag(e: React.DragEvent, ids: number[]) {
    dragging.current = ids;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(ids.length));
  }
  function endDrag() {
    dragging.current = [];
    hover(-1);
  }
  const start = useRef([0, 0]);
  useEffect(() => {
    const ctrl = new AbortController(),
      signal = ctrl.signal;
    say("loading");
    set([]);
    base([]);
    analyse(undefined);
    report(0);
    async function load() {
      const record = await readStructure(m.key, m.layers.length, signal);
      const rules = await supabase
        .from("artwork_processing")
        .select("rules")
        .eq("model_key", m.key)
        .eq("stage", "live")
        .abortSignal(signal)
        .maybeSingle();
      if (rules.error) throw rules.error;
      const geometries = await loadDisplay(m, signal, (n) => report(Math.round(n * 100)));
      try {
        signal.throwIfAborted();
        const root = displayLayers(geometries, m.layers, m.points);
        const meshes = root.children as Mesh[];
        meshes.forEach((x, i) => (x.userData.sourceParent = m.parents?.[i]));
        const rows = structureSets(
          meshes,
          emptyRecipe(),
          rules.data ? rulesSchema.parse(rules.data.rules) : null,
        );
        const profile = describeParts(meshes);
        const defaults = suggestedNames(
          profile,
          rows.length ? rows : m.layers.map((_, i) => ({ indices: [i] })),
          initialEnglish.current,
        );
        analyse({ meshes, profile });
        // These CPU-only layer views share the viewer's source buffers. Keep them
        // mounted for thumbnail drawing and release references on model change.
        const mat = meshes[0].material;
        if (!Array.isArray(mat)) mat.dispose();
        scene.current = viewer(canvas.current!, geometries, true);
        scene.current.apply(finishNames[3]);
        base(defaults);
        set(record.groups ?? defaults);
        automatic(!record.groups);
        rev(record.revision);
        isolate(false);
        focus(0);
        select([]);
        turn(0);
        filter("");
        to(-1);
        remember([]);
        mark(false);
        say("ready");
      } catch (error) {
        geometries.forEach((x) => x.dispose());
        throw error;
      }
    }
    load().catch(() => {
      if (!signal.aborted) say("error");
    });
    return () => {
      ctrl.abort();
      scene.current?.dispose();
      scene.current = null;
    };
  }, [m, attempt, mark]);
  const group = groups[active];
  const highlighted = selected.length ? selected : group?.indices;
  useEffect(() => {
    scene.current?.testFinish();
    if (highlighted) scene.current?.show(ends, new Set(highlighted), new Set(), solo, false);
  }, [highlighted, ends, solo]);
  function open(i: number) {
    focus(i);
    select([]);
    to(-1);
    name("");
    filter("");
    turn(0);
  }
  function change(next: StructureGroup[], reset = false) {
    remember((prev) => [...prev.slice(-14), groups]);
    set(next);
    automatic(reset);
    mark(true);
    say("ready");
  }
  const valid = validLayout(groups, m.layers.length);
  function move(targetIndex = target, ids = selected) {
    const dest = targetIndex < 0 ? newName.trim() : groups[targetIndex]?.name;
    if (!dest || !ids.length || busy || !valid || ids.every((i) => groups[targetIndex]?.indices.includes(i)))
      return;
    const next = transfer(groups, new Set(ids), targetIndex, dest);
    if (!validLayout(next, m.layers.length)) {
      say("invalid");
      return;
    }
    change(next);
    open(next.findIndex((g) => g.name === dest));
  }
  const client=useQueryClient();
  async function save() {
    if (!valid || busy) return;
    lock(true);
    try {
      const { data, error } = await supabase.rpc("save_artwork_structure", {
        k: m.key,
        parts: m.layers.length,
        layout: auto ? null : groups.map((g) => ({ name: g.name.trim(), indices: g.indices, ...(g.partType ? {partType:g.partType} : {}),customType:g.customType,policy:g.policy })),
        expected: revision,
      });
      if (error || !data) {
        say(error?.message.includes("changed") ? "conflict" : "failed");
        return;
      }
      rev(data);
      void client.invalidateQueries({queryKey:["production-coverage"]});
      void client.invalidateQueries({queryKey:["display-structure",m.key]});
      if (!auto) set(groups.map((g) => ({ ...g, name: g.name.trim() })));
      mark(false);
      say("saved");
      remember([]);
    } catch {
      say("failed");
    } finally {
      lock(false);
    }
  }
  const items = group?.indices.filter((i) => String(i + 1).includes(query.replace(/^#/, ""))) ?? [];
  const [markedGroups,markGroups]=useState<number[]>([]);
  useEffect(()=>markGroups([]),[groups]);
  const checked = new Set(selected);
  const checkedInGroup = new Set(group?.indices);
  const toggle = (i: number) => select(checked.has(i) ? selected.filter((n) => n !== i) : [...selected, i]);
  return (
    <>
      <div className="flex gap-3 items-center flex-wrap">
        <b>#{m.id}</b>
        <span>
          {groups.length} {t("組", "groups", "组")} · {m.layers.length.toLocaleString()} {t("原件", "parts")}
        </span>
        <span className="text-teal-800 mr-auto">
          {auto ? t("自動", "Automatic", "自动") : t("自訂", "Custom", "自订")} · v{revision} {dirty ? " •" : ""}
        </span>
        {group && !busy && (
          <StructureHistory
            en={en}
            modelKey={m.key}
            revision={revision}
            parts={m.layers.length}
            restore={(rows) => {
              change(rows ?? original, rows === null);
              open(0);
            }}
          />
        )}
        {shape && group && (
          <StructureTools
            en={en}
            {...shape}
            groups={groups}
            disabled={busy || !valid}
            category={m.category}
            modelKey={m.key}
            apply={(next) => {
              change(next);
              open(0);
            }}
          />
        )}
        <Button
          variant="ghost"
          disabled={busy || !history.length}
          onClick={() => {
            set(history.at(-1)!);
            remember(history.slice(0, -1));
            automatic(history.at(-1) === original);
            open(0);
            say("ready");
          }}
        >
          {t("復原", "Undo", "复原")}
        </Button>
        <Button
          variant="outline"
          disabled={busy || !original.length || auto}
          onClick={() => {
            change(original, true);
            open(0);
          }}
        >
          {t("恢復自動", "Reset to auto", "恢复自动")}
        </Button>
        <Button disabled={busy || !dirty || !valid || state === "conflict"} onClick={save}>
          {busy ? "…" : m.private ? t("儲存私人設定", "Save privately", "储存私人设定") : t("儲存並同步", "Save & sync", "储存并同步")}
        </Button>
      </div>
      {state === "loading" && (
        <p>
          {t("載入模型", "Loading artwork", "载入模型")} {progress}%
        </p>
      )}
      {["error", "failed", "conflict"].includes(state) && (
        <p role="alert">
          {state === "conflict"
            ? t("另一位同事已更新此款。", "Another editor saved changes.")
            : t("操作失敗，請檢查網絡及權限。", "Check connection and permissions.", "操作失败，请检查网络及权限。")}{" "}
          <button
            className="underline"
            onClick={() => {
              if (!dirty || confirm(t("放棄本機修改？", "Discard local edits?", "放弃本机修改？"))) retry(attempt + 1);
            }}
          >
            {t("重新載入", "Reload", "重新载入")}
          </button>
        </p>
      )}
      {state === "saved" && (
        <p role="status" className="text-teal-800">
          {m.private
            ? t("已儲存，發布後才會顯示。", "Saved privately until release.", "已储存，发布后才会显示。")
            : t("已儲存，設計器將自動同步。", "Saved · Editor will sync automatically.", "已储存，设计器将自动同步。")}
        </p>
      )}
      {group && (!valid || state === "invalid") && (
        <p role="alert">{t("請使用不重複的組名。", "Use a unique name for each group.", "请使用不重复的组名。")}</p>
      )}
      {shape && <Production preview={(ids,finish)=>{
        scene.current?.testFinish(finish===undefined?undefined:finishNames[finish]);
        scene.current?.show(ends,new Set(ids.length?ids:highlighted),new Set(),false,false);
      }} {...{groups,change,busy,dirty}} marked={markedGroups} meshes={shape.meshes} modelKey={m.key}/>}
      <div className="grid gap-3 lg:grid-cols-[295px_1fr_290px]">
        <fieldset disabled={busy} className="border rounded p-2 max-h-[570px] overflow-auto">
          <h2 className="p-2 font-semibold">{t("結構", "Structure", "结构")}</h2>
          <label className="flex gap-2 items-center p-2">
            <input type="checkbox" checked={markedGroups.length===groups.length} onChange={e=>markGroups(e.target.checked?groups.map((_,i)=>i):[])}/>
            {t("全選","All groups","全选")} · {markedGroups.length}
          </label>
          {markedGroups.length>0 && <select aria-label={t("批量分類","Batch type","批量分类")} className={input+" w-full"} value="" onChange={e=>{
            const value=e.target.value;
            if(value && confirm(t("套用至所選組別？","Apply to selected groups?","应用至所选组别？")+" × "+markedGroups.length))
              change(groups.map((g,i)=>markedGroups.includes(i)?{...g,customType:undefined,partType:value==="none"?undefined:value as StructureGroup["partType"]}:g));
          }}>
            <option value="">{t("批量分類","Batch type","批量分类")}</option>
            <option value="gem">{t("飾石","Gemstone","饰石")}</option>
            <option value="metal">{t("金屬","Metal","金属")}</option>
            <option value="trim">{t("其他裝飾","Other trim","其他装饰")}</option>
            <option value="none">{t("未分類","Unclassified","未分类")}</option>
          </select>}
          {groups.map((g, i) => (
            <div key={i} className="flex items-center gap-1">
            <input type="checkbox" aria-label={g.name} data-testid="mark-group" checked={markedGroups.includes(i)} onChange={e=>markGroups(e.target.checked?[...markedGroups,i]:markedGroups.filter(n=>n!==i))}/>
            <button
              key={i}
              data-testid="structure-row"
              style={over === i ? { outline: "3px solid #14b8a6", outlineOffset: "-3px" } : undefined}
              onDragOver={(e) => {
                if (dragging.current.length) {
                  e.preventDefault();
                  hover(i);
                }
              }}
              onDragLeave={() => hover(-1)}
              onDrop={(e) => {
                e.preventDefault();
                move(i, dragging.current);
                endDrag();
              }}
              className="flex items-center gap-2 w-full text-left rounded px-2 py-1.5 hover:bg-stone-50 aria-pressed:bg-teal-900 aria-pressed:text-white"
              aria-pressed={active === i}
              onClick={() => open(i)}
            >
              {shape && <StructureThumbnail meshes={shape.meshes} indices={g.indices} />}
              <span className="flex-1 min-w-0 break-words">{g.name}<small className="block">{g.policy?.mode==="linked"?"🔗 "+g.policy.link+" · ":g.policy?.mode==="fixed"?"🔒 ":""}{g.customType|| (g.partType==="gem"?t("飾石","Gemstone","饰石"):g.partType==="metal"?t("金屬","Metal","金属"):g.partType==="trim"?t("其他裝飾","Other trim","其他装饰"):t("未分類","Unclassified","未分类"))}</small></span>
              <span>{g.indices.length}</span>
            </button></div>
          ))}
        </fieldset>
        <div className="min-w-0">
          <div className="relative overflow-hidden">
            <canvas
              aria-label="Structure preview"
              ref={canvas}
              className="w-full h-[490px] bg-stone-100 rounded"
              onPointerDown={(e) => (start.current = [e.clientX, e.clientY])}
              onPointerUp={(e) => {
                if (
                  busy ||
                  !group ||
                  Math.hypot(e.clientX - start.current[0], e.clientY - start.current[1]) > 4
                )
                  return;
                const box = e.currentTarget.getBoundingClientRect();
                const i =
                  scene.current?.pick(
                    ((e.clientX - box.left) * 2) / box.width - 1,
                    1 - ((e.clientY - box.top) * 2) / box.height,
                    ends,
                  ) ?? -1;
                if (i < 0) return;
                const idx = groups.findIndex((g) => g.indices.includes(i));
                if (idx < 0) return;
                if (idx !== active) {
                  open(idx);
                  select([i]);
                } else {
                  filter("");
                  toggle(i);
                }
                turn(Math.floor(groups[idx].indices.indexOf(i) / 40));
              }}
            />
            {boxing && shape && !busy && (
              <StructureBox
                pick={(from, to, add) => {
                  const centres = scene.current?.projectCentres(shape.profile);
                  if (!centres) return;
                  const ids = inStructureBox(centres, from, to, solo ? new Set(highlighted) : undefined);
                  const next = add ? [...new Set([...selected, ...ids])] : ids;
                  if (next.length) {
                    open(groups.findIndex((g) => g.indices.includes(next[0])));
                  }
                  select(next);
                }}
              />
            )}
          </div>
          <div className="flex flex-wrap gap-2 items-center mt-2">
            <Button
              size="sm"
              disabled={busy}
              aria-pressed={boxing}
              variant={boxing ? "default" : "outline"}
              onClick={() => boxMode(!boxing)}
            >
              {boxing ? t("返回旋轉", "Rotate", "返回旋转") : t("框選", "Box select", "框选")}
            </Button>
            <Button size="sm" variant="outline" onClick={() => isolate(!solo)}>
              {solo ? t("全部顯示", "Show all", "全部显示") : t("單獨查看", "Isolate", "单独查看")}
            </Button>
            <button onClick={() => scene.current?.reset()}>{t("重設視角", "Reset view", "重设视角")}</button>
            {!m.private && (
              <a
                target="_blank"
                rel="noreferrer"
                className="ml-auto underline"
                href={"/designer-studio/editor/new?artwork=" + m.id}
              >
                3D Editor ↗
              </a>
            )}
          </div>
          <p className="mt-2 text-xs text-stone-500">
            {boxing
              ? t(
                  "框選中心點，包括後方部件。Shift 加選，拖動已選件到左側組別。",
                  "Includes centres at all depths. Shift adds. Drag the selection to a group.",
                )
              : t(
                  "拖動旋轉，點選原件。青色為選取範圍。",
                  "Drag to rotate · click a part · teal shows the selection.",
                )}
          </p>
        </div>
        {group && (
          <fieldset disabled={busy} className="p-3 border rounded space-y-3 min-w-0">
            <label className="block font-semibold">
              {t("部件類型","Part type","部件类型")}
              <select className={input+" w-full mt-1"} value={group.partType??""}
                onChange={e=>change(groups.map((g,i)=>i===active ? {...g,customType:undefined,partType:(e.target.value||undefined) as StructureGroup["partType"]}:g))}>
                <option value="">{t("未分類","Unclassified","未分类")}</option>
                <option value="gem">{t("飾石","Gemstone","饰石")}</option>
                <option value="metal">{t("金屬","Metal","金属")}</option>
                <option value="trim">{t("其他裝飾","Other trim","其他装饰")}</option>
              </select>
            </label>
            <label className="block font-semibold">
              {t("組名", "Group name", "组名")}
              <input
                className={input + " w-full mt-1"}
                maxLength={60}
                value={group.name}
                onChange={(e) =>
                  change(groups.map((g, i) => (i === active ? { ...g, name: e.target.value } : g)))
                }
              />
            </label>
            <p className="text-xs text-stone-500">
              {t(
                "組名將公開，請勿填寫工廠或私人資料。",
                "Public labels only. Omit factory and private details.",
              )}
            </p>
            <div className="flex justify-between">
              <button className="underline" onClick={() => select(group.indices)}>
                {t("全組", "Select group", "全组")}
              </button>
              <button onClick={() => select([])}>{t("取消選取", "Clear", "取消选取")}</button>
              <span>
                {selected.length} {t("件", "selected")}
              </span>
            </div>
            <input
              type="search"
              aria-label="Part number"
              className={input + " w-full"}
              placeholder={t("搜尋組內編號", "Find part in group", "搜寻组内编号")}
              value={query}
              onChange={(e) => {
                filter(e.target.value);
                turn(0);
              }}
            />
            <div className="grid grid-cols-3 gap-1 max-h-44 overflow-auto">
              {items.slice(page * 40, page * 40 + 40).map((i) => (
                <button
                  className="border rounded py-1 aria-pressed:bg-teal-800 aria-pressed:text-white"
                  key={i}
                  draggable={!busy && valid}
                  onDragStart={(e) => drag(e, checked.has(i) ? selected : [i])}
                  onDragEnd={endDrag}
                  aria-pressed={checked.has(i)}
                  onClick={() => toggle(i)}
                >
                  #{i + 1}
                </button>
              ))}
            </div>
            {items.length > 40 && (
              <div className="flex justify-between">
                <button disabled={!page} onClick={() => turn(page - 1)}>
                  ←
                </button>
                {page + 1} / {Math.ceil(items.length / 40)}
                <button disabled={(page + 1) * 40 >= items.length} onClick={() => turn(page + 1)}>
                  →
                </button>
              </div>
            )}
            {!!selected.length && (
              <div
                draggable={!busy && valid}
                data-testid="move-selection"
                onDragStart={(e) => drag(e, selected)}
                onDragEnd={endDrag}
                className="text-center cursor-grab rounded border border-dashed border-teal-700 bg-teal-50 p-2 text-teal-900"
              >
                ⠿ {t("拖到左側組別", "Drag to a group", "拖到左侧组别")} · {selected.length}
              </div>
            )}
            <select
              aria-label="Destination"
              className={input + " w-full"}
              value={target}
              onChange={(e) => to(Number(e.target.value))}
            >
              <option value={-1}>{t("＋ 新組別", "+ New group", "＋ 新组别")}</option>
              {groups.map(
                (g, i) =>
                  (i !== active || selected.some((n) => !checkedInGroup.has(n))) && (
                    <option key={i} value={i}>
                      {g.name}
                    </option>
                  ),
              )}
            </select>
            {target < 0 && (
              <input
                aria-label="New group name"
                className={input + " w-full"}
                placeholder={t("新組名", "New group name", "新组名")}
                maxLength={60}
                value={newName}
                onChange={(e) => name(e.target.value)}
              />
            )}
            <Button
              className="w-full"
              disabled={!selected.length || !valid || (target < 0 && !newName.trim())}
              onClick={() => move()}
            >
              {target < 0
                ? t("建立組別", "Create group", "建立组别")
                : group.indices.every((i) => checked.has(i))
                  ? t("合併組別", "Merge groups", "合并组别")
                  : t("移動原件", "Move parts", "移动原件")}
            </Button>
          </fieldset>
        )}
      </div>
    </>
  );
}
