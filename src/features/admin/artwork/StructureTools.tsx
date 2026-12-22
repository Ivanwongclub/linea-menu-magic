import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Mesh } from "three";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { matchPattern, suggestedNames, type Pattern } from "../../editor/lib/structureProfile";
import type { StructureGroup } from "../../editor/lib/structureLayout";
import { StructureThumbnail } from "../../editor/components/StructureThumbnail";

type Props = {
  en: boolean;
  meshes: Mesh[];
  groups: StructureGroup[];
  profile: number[][];
  modelKey: string;
  category: string;
  apply: (g: StructureGroup[]) => void;
  disabled: boolean;
};
async function templates() {
  const rows = [];
  for (let i = 0; ; i += 300) {
    const { data, error } = await supabase
      .from("structure_templates")
      .select("id,label,source_key,category,parts")
      .order("label")
      .order("id")
      .range(i, i + 299);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 300) return rows;
  }
}
export function StructureTools({ en, meshes, groups, profile, modelKey, category, apply, disabled }: Props) {
  const t = (zh: string, english: string) => (en ? english : zh);
  const [mode, setMode] = useState<"names" | "templates" | null>(null);
  const [label, rename] = useState(""),
    [id, choose] = useState(""),
    [busy, lock] = useState(false);
  const [notice, say] = useState(""),
    [proposal, preview] = useState<StructureGroup[] | null>(null);
  const {
    data: list = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["structure-templates"],
    queryFn: templates,

    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const candidates = list.filter((r) => r.category === category && r.parts === profile.length);
  const matches = useQuery({
    queryKey: ["structure-recommendations", modelKey, category, candidates.map((r) => r.id)],
    enabled: candidates.length > 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const found: string[] = [];
      // Bound memory for dense products. Fetch geometry only for candidate templates.
      for (let offset = 0; offset < candidates.length; offset += 4) {
        const { data, error } = await supabase
          .from("structure_templates")
          .select("id,source_key,layout,profile")
          .in(
            "id",
            candidates.slice(offset, offset + 4).map((r) => r.id),
          )
          .abortSignal(signal);
        if (error) throw error;
        for (const row of data) {
          if (matchPattern(row as unknown as Pattern, profile, row.source_key === modelKey))
            found.push(row.id);
        }
      }
      return found;
    },
  });
  const suggestions = candidates
    .filter((row) => matches.data?.includes(row.id))
    .sort((a, b) => Number(b.source_key === modelKey) - Number(a.source_key === modelKey));
  const current = list.find((row) => row.id === id);
  const compatible = current && current.parts === profile.length && current.category === category;
  const mismatch = t(
    "分類、原件數或幾何配對不一致。請手動核對。",
    "Category, part count or geometry mismatch. Review manually.",
  );
  function start(kind: typeof mode) {
    if (busy) return;
    say("");
    choose("");
    rename("");
    setMode(kind);
    preview(kind === "names" ? suggestedNames(profile, groups, en) : null);
  }
  async function run(task: "create" | "remove" | "preview", templateId = id) {
    if (busy) return;
    if (
      task === "remove" &&
      !confirm(
        t("刪除此共用模板？已套用的模型會保留。", "Remove shared template? Existing layouts will remain."),
      )
    )
      return;
    lock(true);
    say("");
    preview(null);
    try {
      if (task === "create") {
        const { data, error } = await supabase
          .from("structure_templates")
          .insert({
            label: label.trim(),
            source_key: modelKey,
            category,
            parts: profile.length,
            layout: groups.map((g) => ({ name: g.name.trim(), indices: g.indices })),
            profile,
          })
          .select("id")
          .single();
        if (error?.code === "23505") {
          say(t("系列名稱已使用。", "Series name already exists."));
          return;
        }
        if (error) throw error;
        await refetch();
        choose(data.id);
        rename("");
        say(t("模板已儲存。", "Template saved."));
      } else if (task === "remove") {
        const { error } = await supabase
          .from("structure_templates")
          .delete()
          .eq("id", id)
          .select("id")
          .single();
        if (error) throw error;
        choose("");
        await refetch();
        say(t("已移除。", "Template removed."));
      } else {
        const { data, error } = await supabase
          .from("structure_templates")
          .select("source_key,profile,layout,category,parts")
          .eq("id", templateId)
          .single();
        if (error) throw error;
        const next =
          data.category === category && data.parts === profile.length
            ? matchPattern(data as unknown as Pattern, profile, data.source_key === modelKey)
            : null;
        if (!next) {
          say(mismatch);
          return;
        }
        preview(next);
      }
    } catch {
      say(t("操作未完成，請核對權限及網絡。", "Unable to complete. Check access and connection."));
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <Button variant="outline" disabled={disabled} onClick={() => start("names")}>
        {t("智能命名", "Suggest names")}
      </Button>
      <Button variant="outline" disabled={disabled} onClick={() => start("templates")}>
        {t("系列模板", "Series templates")}
        {suggestions.length > 0 && <span className="ml-2 text-teal-700">★ {suggestions.length}</span>}
      </Button>
      <Dialog
        open={!!mode}
        onOpenChange={(open) => {
          if (!open) start(null);
        }}
      >
        <DialogContent className="max-w-[min(94vw,740px)] max-h-[92vh] overflow-y-auto text-sm">
          <DialogTitle>
            {mode === "names" ? t("智能命名", "Suggest names") : t("系列模板", "Series templates")}
          </DialogTitle>
          <DialogDescription>
            {mode === "names"
              ? t(
                  "按位置與形狀推算。套用會取代現有名稱，請先覆核。",
                  "Based on position and shape. Review before replacing existing names.",
                )
              : t(
                  "僅限素材庫同事。只複製組別和名稱，不會改動加工權限、材質或模型。",
                  "For artwork operators. Only groups and names transfer. Permissions, finishes and geometry stay unchanged.",
                )}
          </DialogDescription>
          {mode === "templates" && (
            <fieldset className="space-y-4 min-w-0" disabled={busy}>
              <section className="bg-teal-50 p-3 rounded-lg">
                <strong className="text-teal-900">{t("相容模板推薦", "Recommended templates")}</strong>
                <div className="flex gap-2 flex-wrap max-h-32 overflow-auto mt-2">
                  {isLoading || matches.isFetching
                    ? "…"
                    : matches.isError || isError
                      ? t("未能核對", "Check unavailable")
                      : suggestions.length
                        ? suggestions.map((r) => (
                            <Button
                              variant="outline"
                              key={r.id}
                              size="sm"
                              onClick={() => {
                                choose(r.id);
                                void run("preview", r.id);
                              }}
                            >
                              ★ {r.label} · {t("預覽", "Preview")}
                            </Button>
                          ))
                        : t("未找到相容模板", "No compatible templates")}
                </div>
              </section>
              <div className="rounded-lg bg-stone-50 p-4 space-y-2">
                <b>{t("另存目前分組", "Save current groups as a template")}</b>
                <div className="flex flex-wrap gap-2">
                  <input
                    aria-label="Series name"
                    value={label}
                    maxLength={60}
                    onChange={(e) => rename(e.target.value)}
                    className="border rounded px-2 flex-1 min-w-0"
                    placeholder={t("系列名稱", "Series name")}
                  />
                  <Button disabled={!label.trim()} onClick={() => run("create")}>
                    {t("儲存模板", "Save template")}
                  </Button>
                </div>
              </div>
              <div className="space-y-2">
                <b>{t("套用同系列分組", "Use a series template")}</b>
                <select
                  aria-label="Template"
                  disabled={isLoading || isError}
                  className="w-full p-2 border rounded"
                  value={id}
                  onChange={(e) => {
                    choose(e.target.value);
                    preview(null);
                    say("");
                  }}
                >
                  <option value="">
                    {isLoading
                      ? "…"
                      : isError
                        ? t("未能載入", "Cannot load templates")
                        : t("選擇模板", "Select template") + " (" + list.length + ")"}
                  </option>
                  {list.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.label} · {row.category} · {row.parts}
                    </option>
                  ))}
                </select>
                {current && (
                  <div className="flex gap-3 items-center">
                    <Button disabled={!compatible} onClick={() => run("preview")}>
                      {t("核對並預覽", "Check & preview")}
                    </Button>
                    <button className="ml-auto text-red-800 underline" onClick={() => run("remove")}>
                      {t("刪除模板", "Remove template")}
                    </button>
                  </div>
                )}
                {current && !compatible && <p className="text-amber-800">{mismatch}</p>}
              </div>
            </fieldset>
          )}
          {notice && (
            <p role="status" className="text-teal-900">
              {notice}
            </p>
          )}
          {proposal && (
            <>
              <div className="flex justify-between">
                <b>
                  {t("預覽", "Preview")} · {proposal.length} {t("組", "groups")}
                </b>
                <span>
                  {profile.length.toLocaleString()} {t("件", "parts")}
                </span>
              </div>
              <div className="divide-y max-h-[37vh] overflow-auto border rounded">
                {proposal.map((g, i) => (
                  <div key={i} className="p-2 flex gap-3 items-center">
                    <StructureThumbnail meshes={meshes} indices={g.indices} />
                    {mode === "names" && (
                      <span className="text-stone-500 w-1/3 truncate">{groups[i].name} →</span>
                    )}
                    <b className="break-words min-w-0">{g.name}</b>
                    <span className="ml-auto">×{g.indices.length}</span>
                  </div>
                ))}
              </div>
              <div className="flex gap-3 flex-wrap items-center justify-between">
                <span>{t("儲存模型設定後才會同步。", "Review locally, then save to sync.")}</span>
                <Button
                  onClick={() => {
                    apply(proposal);
                    start(null);
                  }}
                >
                  {t("套用至草稿", "Apply to draft")}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
