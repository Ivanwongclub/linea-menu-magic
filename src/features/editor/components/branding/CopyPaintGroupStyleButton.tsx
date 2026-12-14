import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { resolveBulkPaintGroupStyleTargets } from "../../lib/bulkAppearance";
import { useEditorStore } from "../../store/useEditorStore";

const EMPTY_PARTS: never[] = [];

/** Copy a group's own tint/gradient while preserving target names and members. */
export function CopyPaintGroupStyleButton({ groupId, rasterLayerIds }: { groupId: string; rasterLayerIds: string[] }) {
  const { t } = useI18n();
  const recipe = useEditorStore(state => state.recipe);
  const parts = useEditorStore(state => state.partsReport?.groups ?? EMPTY_PARTS);
  const selection = useEditorStore(state => state.selection);
  const multiSelection = useEditorStore(state => state.multiSelection);
  const apply = useEditorStore(state => state.applyPaintGroupStyleToSelection);
  const [reviewing, setReviewing] = useState(false);
  const selected = multiSelection.length ? multiSelection : selection ? [selection] : [];
  const selectionKey = selected.map(target => `${target.kind}:${target.id}`).join("|");
  const rasterLayerKey = rasterLayerIds.join("|");
  const resolution = resolveBulkPaintGroupStyleTargets(groupId, selected, recipe, parts, recipe.hidden_groups ?? [], new Set(rasterLayerIds));

  useEffect(() => setReviewing(false), [groupId, selectionKey, recipe.paint_groups, recipe.colour_locks, recipe.hidden_groups, recipe.layers, parts, rasterLayerKey]);

  return <div className="space-y-1.5" data-testid="copy-paint-group-style" data-ready={resolution.eligibleGroupIds.length > 0}>
    <button type="button" data-testid="copy-paint-group-style-button" disabled={selected.length < 2} onClick={() => setReviewing(true)} className="flex w-full items-center justify-center gap-1.5 border border-foreground bg-foreground px-3 py-2 text-sm text-background disabled:border-border disabled:bg-secondary disabled:text-muted-foreground">
      <Copy className="h-4 w-4" strokeWidth={1.5} />{t("editor.groups.copyStyleToSelection")}
    </button>
    <p className="text-[11px] leading-relaxed text-muted-foreground">{t("editor.groups.copyStyleHint")}</p>
    {reviewing && <div className="space-y-2 border border-border p-2 text-xs" data-testid="copy-paint-group-style-review" data-eligible={resolution.eligibleGroupIds.length} data-excluded={resolution.excluded.length}>
      <p className="font-medium">{t("editor.bulk.eligible")}: {resolution.eligibleGroupIds.length}</p>
      {resolution.eligibleGroupIds.map(id => <p key={id}>{recipe.paint_groups?.find(group => group.id === id)?.name ?? id}</p>)}
      {resolution.excluded.length > 0 && <>
        <p className="border-t border-border pt-2 font-medium">{t("editor.bulk.excluded")}: {resolution.excluded.length}</p>
        {resolution.excluded.map((item, index) => <p key={`${item.target.kind}:${item.target.id}:${index}`}>{item.target.kind} {item.target.id} — {t(`editor.groups.copyStyleReason.${item.reason}`)}</p>)}
      </>}
      <p>{t("editor.groups.copyStyleEffectHint")}</p>
      <div className="flex gap-2">
        <button type="button" data-testid="cancel-copy-paint-group-style" onClick={() => setReviewing(false)} className="flex-1 border border-border px-2 py-2">{t("editor.bulk.cancel")}</button>
        <button type="button" data-testid="apply-copy-paint-group-style" disabled={!resolution.eligibleGroupIds.length} onClick={() => { apply(groupId, rasterLayerIds); setReviewing(false); }} className="flex-1 border border-foreground bg-foreground px-2 py-2 text-background disabled:opacity-40">{t("editor.groups.applyStyleToSelection", { count: resolution.eligibleGroupIds.length })}</button>
      </div>
    </div>}
  </div>;
}
