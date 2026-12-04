import { useEffect, useState } from "react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { resolveBulkPartStyleTargets } from "../lib/bulkAppearance";
import { partDisplayName } from "../lib/partNames";
import { colourOverride, gradientOverride } from "../lib/scopedColour";
import { isLogoLayer } from "../lib/recipe";
import { useEditorStore } from "../store/useEditorStore";

const EMPTY_PARTS: never[] = [];

export function BulkSelectionPanel() {
  const { t } = useI18n();
  const [reviewing, setReviewing] = useState(false);
  const selection = useEditorStore(s => s.selection);
  const multiSelection = useEditorStore(s => s.multiSelection);
  const recipe = useEditorStore(s => s.recipe);
  const parts = useEditorStore(s => s.partsReport?.groups ?? EMPTY_PARTS);
  const clip = useEditorStore(s => s.copiedPartStyle);
  const copy = useEditorStore(s => s.copyPartStyle);
  const apply = useEditorStore(s => s.applyCopiedPartStyleToSelection);
  const clear = useEditorStore(s => s.clearSelection);
  const layers = recipe.layers;
  const zones = recipe.zones ?? [];
  const groups = recipe.paint_groups ?? [];
  const selected = multiSelection.length ? multiSelection : selection ? [selection] : [];
  const selectionKey = selected.map(item => `${item.kind}:${item.id}`).join("|");
  const resolution = clip
    ? resolveBulkPartStyleTargets(selected, clip, parts, recipe.hidden_groups ?? [], recipe)
    : { eligibleIndices: [], excluded: [] };
  const names = new Map<string, string>();
  const appearances = new Map<string, string>();
  for (const item of selected) {
    const name = item.kind === "part"
      ? (() => { const part = parts.find(row => String(row.index) === item.id); return part ? partDisplayName(part.index, part.name, recipe.part_names) : item.id; })()
      : item.kind === "layer"
        ? (() => { const layer = layers.find(row => row.id === item.id); return layer ? isLogoLayer(layer) ? t("editor.branding.logoLayer") : layer.content.value || t("editor.branding.emptyLayer") : item.id; })()
        : item.kind === "zone" ? zones.find(row => row.id === item.id)?.name ?? item.id
          : groups.find(row => row.id === item.id)?.name ?? item.id;
    names.set(`${item.kind}:${item.id}`, name);
    const target = { kind: item.kind, id: item.id };
    const gradient = gradientOverride(recipe, target);
    let appearance = gradient ? t("editor.bulk.gradient") : colourOverride(recipe, target);
    if (!appearance && item.kind === "layer") {
      const assignment = layers.find(row => row.id === item.id)?.appearance;
      appearance = assignment?.custom?.hex ?? assignment?.finish_id ?? assignment?.mode;
    } else if (!appearance && item.kind === "zone") {
      const assignment = zones.find(row => row.id === item.id)?.appearance;
      appearance = assignment?.custom?.hex ?? assignment?.finish_id ?? assignment?.mode;
    }
    appearances.set(`${item.kind}:${item.id}`, appearance ?? t("editor.bulk.inherited"));
  }
  const primaryPartIndex = selection?.kind === "part" ? Number(selection.id) : null;
  const primaryPart = primaryPartIndex == null ? undefined : parts.find(part => part.index === primaryPartIndex);

  useEffect(() => setReviewing(false), [selectionKey, clip?.sourceIndex, recipe.hidden_groups, recipe.colour_locks, parts]);

  return (
    <section className="space-y-3" data-testid="bulk-selection-panel" data-count={selected.length}>
      <header className="flex items-center justify-between gap-3">
        <h4 className="text-sm font-medium">{t("editor.bulk.selectionCount", { count: selected.length })}</h4>
        <button type="button" data-testid="clear-multi-selection" onClick={clear} className="text-xs underline underline-offset-2">{t("editor.bulk.clear")}</button>
      </header>
      <ul className="max-h-32 space-y-1 overflow-auto border border-border p-2 text-xs" data-testid="bulk-selected-items">
        {selected.map(item => <li key={`${item.kind}:${item.id}`} className="truncate">{names.get(`${item.kind}:${item.id}`)} <span className="text-muted-foreground">· {t(`editor.bulk.kind.${item.kind}`)} · {appearances.get(`${item.kind}:${item.id}`)}</span></li>)}
      </ul>
      {new Set(appearances.values()).size > 1 && <p className="text-xs text-muted-foreground" data-testid="bulk-mixed-values">{t("editor.bulk.mixedValues")}</p>}

      {!clip && primaryPart && <div className="space-y-2">
        <button type="button" data-testid="bulk-copy-source-style" onClick={() => copy(primaryPart.index)} className="w-full border border-foreground px-3 py-2 text-sm">{t("editor.bulk.copySource")}</button>
        <p className="text-xs text-muted-foreground">{t("editor.bulk.copyHint")}</p>
      </div>}

      {clip && <div className="space-y-2" data-testid="bulk-style-review" data-eligible={resolution.eligibleIndices.length} data-excluded={resolution.excluded.length}>
        {!reviewing ? <button type="button" data-testid="bulk-preview-style" disabled={!resolution.eligibleIndices.length} onClick={() => setReviewing(true)} className="w-full border border-foreground px-3 py-2 text-sm disabled:opacity-50">{t("editor.bulk.preview")}</button> : <>
          <div className="space-y-2 border border-border p-2 text-xs">
            <p className="font-medium">{t("editor.bulk.eligible")}: {resolution.eligibleIndices.length}</p>
            {resolution.eligibleIndices.map(index => {
              const part = parts.find(row => row.index === index);
              return <p key={index} data-testid="bulk-eligible-target">{part ? partDisplayName(index, part.name, recipe.part_names) : index}</p>;
            })}
            {resolution.excluded.length > 0 && <>
              <p className="border-t border-border pt-2 font-medium">{t("editor.bulk.excluded")}: {resolution.excluded.length}</p>
              {resolution.excluded.map((item, index) => <p key={`${item.target.kind}:${item.target.id}:${index}`} data-testid="bulk-excluded-target">{names.get(`${item.target.kind}:${item.target.id}`) ?? item.target.id} — {t(`editor.bulk.reason.${item.reason}`)}</p>)}
            </>}
          </div>
          <div className="flex gap-2">
            <button type="button" data-testid="bulk-cancel-review" onClick={() => setReviewing(false)} className="flex-1 border border-border px-2 py-2 text-xs">{t("editor.bulk.cancel")}</button>
            <button type="button" data-testid="bulk-apply-style" onClick={() => { apply(); setReviewing(false); }} className="flex-1 border border-foreground bg-foreground px-2 py-2 text-xs text-background">{t("editor.bulk.apply", { count: resolution.eligibleIndices.length })}</button>
          </div>
        </>}
      </div>}
    </section>
  );
}
