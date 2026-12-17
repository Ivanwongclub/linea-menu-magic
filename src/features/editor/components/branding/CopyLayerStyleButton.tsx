import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { useLogoSources } from "../../hooks/useLogoAssets";
import { resolveBulkLayerStyleTargets } from "../../lib/bulkAppearance";
import { useEditorStore } from "../../store/useEditorStore";

/** Preview a source layer's appearance on selected compatible destination layers. */
export function CopyLayerStyleButton({ layerId }: { layerId: string }) {
  const { t } = useI18n();
  const layers = useEditorStore((s) => s.recipe.layers);
  const recipe = useEditorStore((s) => s.recipe);
  const selection = useEditorStore((s) => s.selection);
  const multiSelection = useEditorStore((s) => s.multiSelection);
  const sources = useLogoSources(layers);
  const apply = useEditorStore((s) => s.applyLayerStyleToSelection);
  const [reviewing, setReviewing] = useState(false);
  const selected = multiSelection.length ? multiSelection : selection ? [selection] : [];
  const selectionKey = selected.map((target) => `${target.kind}:${target.id}`).join("|");
  const resolution = resolveBulkLayerStyleTargets(layerId, selected, recipe);
  const hasDestinationSelection = selected.some((target) => target.kind !== "layer" || target.id !== layerId);
  const rasterLayerIds = layers.filter((layer) => sources[layer.id]?.kind === "raster").map((layer) => layer.id);

  useEffect(() => setReviewing(false), [layerId, selectionKey, recipe.layers, recipe.colour_locks]);

  return (
    <div className="space-y-1.5" data-testid="copy-layer-style" data-ready={resolution.eligibleLayerIds.length > 0}>
      <button
        type="button"
        data-testid="copy-layer-style-button"
        disabled={!hasDestinationSelection}
        onClick={() => setReviewing(true)}
        className="flex w-full items-center justify-center gap-1.5 border border-foreground bg-foreground px-3 py-2 text-sm text-background disabled:border-border disabled:bg-secondary disabled:text-muted-foreground"
      >
        <Copy className="h-4 w-4" strokeWidth={1.5} />
        {t("editor.branding.copyStyleToSelection")}
      </button>
      <p className="text-[11px] leading-relaxed text-muted-foreground">{t("editor.branding.copyStyleHint")}</p>
      {reviewing && <div className="space-y-2 border border-border p-2 text-xs" data-testid="copy-layer-style-review" data-eligible={resolution.eligibleLayerIds.length} data-excluded={resolution.excluded.length}>
        <p className="font-medium">{t("editor.bulk.eligible")}: {resolution.eligibleLayerIds.length}</p>
        {resolution.eligibleLayerIds.map((id) => {
          const layer = layers.find(item => item.id === id);
          return <p key={id}>{layer?.kind === "text" ? layer.content.value || id : id}</p>;
        })}
        {resolution.excluded.length > 0 && <>
          <p className="border-t border-border pt-2 font-medium">{t("editor.bulk.excluded")}: {resolution.excluded.length}</p>
          {resolution.excluded.map((item, index) => <p key={`${item.target.kind}:${item.target.id}:${index}`}>{item.target.kind} {item.target.id} — {t(`editor.branding.copyStyleReason.${item.reason}`)}</p>)}
        </>}
        <div className="flex gap-2">
          <button type="button" data-testid="cancel-copy-layer-style" onClick={() => setReviewing(false)} className="flex-1 border border-border px-2 py-2">{t("editor.bulk.cancel")}</button>
          <button type="button" data-testid="apply-copy-layer-style" disabled={!resolution.eligibleLayerIds.length} onClick={() => { apply(layerId, rasterLayerIds); setReviewing(false); }} className="flex-1 border border-foreground bg-foreground px-2 py-2 text-background disabled:opacity-40">{t("editor.branding.applyStyleToSelection", { count: resolution.eligibleLayerIds.length })}</button>
        </div>
      </div>}
    </div>
  );
}
