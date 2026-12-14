import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { resolveBulkZoneStyleTargets } from "../../lib/bulkAppearance";
import { useEditorStore } from "../../store/useEditorStore";

/** Copy a zone's appearance to selected compatible zones, preserving their geometry. */
export function CopyZoneStyleButton({ zoneId }: { zoneId: string }) {
  const { t } = useI18n();
  const recipe = useEditorStore((state) => state.recipe);
  const selection = useEditorStore((state) => state.selection);
  const multiSelection = useEditorStore((state) => state.multiSelection);
  const apply = useEditorStore((state) => state.applyZoneStyleToSelection);
  const [reviewing, setReviewing] = useState(false);
  const selected = multiSelection.length ? multiSelection : selection ? [selection] : [];
  const selectionKey = selected.map((target) => `${target.kind}:${target.id}`).join("|");
  const resolution = resolveBulkZoneStyleTargets(zoneId, selected, recipe);
  const hasDestinationSelection = selected.some((target) => target.kind !== "zone" || target.id !== zoneId);

  useEffect(() => setReviewing(false), [zoneId, selectionKey, recipe.zones, recipe.colour_locks]);

  return <div className="space-y-1.5" data-testid="copy-zone-style" data-ready={resolution.eligibleZoneIds.length > 0}>
    <button type="button" data-testid="copy-zone-style-button" disabled={!hasDestinationSelection} onClick={() => setReviewing(true)} className="flex w-full items-center justify-center gap-1.5 border border-foreground bg-foreground px-3 py-2 text-sm text-background disabled:border-border disabled:bg-secondary disabled:text-muted-foreground">
      <Copy className="h-4 w-4" strokeWidth={1.5} />{t("editor.zones.copyStyleToSelection")}
    </button>
    <p className="text-[11px] leading-relaxed text-muted-foreground">{t("editor.zones.copyStyleHint")}</p>
    {reviewing && <div className="space-y-2 border border-border p-2 text-xs" data-testid="copy-zone-style-review" data-eligible={resolution.eligibleZoneIds.length} data-excluded={resolution.excluded.length}>
      <p className="font-medium">{t("editor.bulk.eligible")}: {resolution.eligibleZoneIds.length}</p>
      {resolution.eligibleZoneIds.map((id) => <p key={id}>{recipe.zones?.find((zone) => zone.id === id)?.name ?? id}</p>)}
      {resolution.excluded.length > 0 && <>
        <p className="border-t border-border pt-2 font-medium">{t("editor.bulk.excluded")}: {resolution.excluded.length}</p>
        {resolution.excluded.map((item, index) => <p key={`${item.target.kind}:${item.target.id}:${index}`}>{item.target.kind} {item.target.id} — {t(`editor.zones.copyStyleReason.${item.reason}`)}</p>)}
      </>}
      <div className="flex gap-2">
        <button type="button" data-testid="cancel-copy-zone-style" onClick={() => setReviewing(false)} className="flex-1 border border-border px-2 py-2">{t("editor.bulk.cancel")}</button>
        <button type="button" data-testid="apply-copy-zone-style" disabled={!resolution.eligibleZoneIds.length} onClick={() => { apply(zoneId); setReviewing(false); }} className="flex-1 border border-foreground bg-foreground px-2 py-2 text-background disabled:opacity-40">{t("editor.zones.applyStyleToSelection", { count: resolution.eligibleZoneIds.length })}</button>
      </div>
    </div>}
  </div>;
}
