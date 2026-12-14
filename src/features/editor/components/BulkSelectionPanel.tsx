import { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { FinishSelectionPicker } from "@/features/finishes/FinishSelectionPicker";
import { finishMarketingName } from "@/features/finishes/finishAxisLine";
import { useI18n } from "@/features/i18n/I18nProvider";
import { usePublicFinishes, finishesForGroup } from "../hooks/usePublicFinishes";
import { useLogoSources } from "../hooks/useLogoAssets";
import type { PickerFinish } from "../hooks/useFinishOptions";
import { planLayerClearcoatGradient, planLayerClearcoatRoughnessGradient, planLayerColourGradient, planLayerIorGradient, planLayerMetalnessGradient, planLayerOpacityGradient, planLayerRoughnessGradient, planLayerToneSaturationGradient, planScopedMaterialScalarGradient, resolveBulkFinishTargets, resolveBulkLayerIorTargets, resolveBulkLayerMetalnessTargets, resolveBulkLayerOpacityTargets, resolveBulkLayerRoughnessTargets, resolveBulkPartStyleTargets, resolveBulkScopedMaterialTargets } from "../lib/bulkAppearance";
import { CustomColourPanel } from "./branding/CustomColourPanel";
import { CopyLayerStyleButton } from "./branding/CopyLayerStyleButton";
import { CopyZoneStyleButton } from "./branding/CopyZoneStyleButton";
import { CopyPaintGroupStyleButton } from "./branding/CopyPaintGroupStyleButton";
import { partDisplayName } from "../lib/partNames";
import { colourOverride, gradientOverride } from "../lib/scopedColour";
import { isLogoLayer, type CustomColour } from "../lib/recipe";
import { normalizeHex } from "../lib/pantone";
import { useEditorStore } from "../store/useEditorStore";
import { BulkScopedMaterialGradient } from "./BulkScopedMaterialGradient";

const EMPTY_PARTS: never[] = [];

export function BulkSelectionPanel() {
  const { t, language } = useI18n();
  const [reviewingCopy, setReviewingCopy] = useState(false);
  const [reviewingFinish, setReviewingFinish] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [bulkFinish, setBulkFinish] = useState<PickerFinish | null>(null);
  const [customColour, setCustomColour] = useState<CustomColour | null>(null);
  const [customColourOpen, setCustomColourOpen] = useState(false);
  const [reviewingCustom, setReviewingCustom] = useState(false);
  const [appliedCount, setAppliedCount] = useState<number | null>(null);
  const [appliedType, setAppliedType] = useState<"custom" | "official" | "opacity" | "gradient-colour" | "gradient-appearance" | "scoped-gradient">("official");
  const [opacityMode, setOpacityMode] = useState<"uniform" | "gradient">("uniform");
  const [opacity, setOpacity] = useState(100);
  const [opacityFrom, setOpacityFrom] = useState(100);
  const [opacityTo, setOpacityTo] = useState(0);
  const [reverseOpacity, setReverseOpacity] = useState(false);
  const [reviewingOpacity, setReviewingOpacity] = useState(false);
  const [layerColourFrom, setLayerColourFrom] = useState("#1F2937");
  const [layerColourTo, setLayerColourTo] = useState("#E11D48");
  const [layerColourMode, setLayerColourMode] = useState<"endpoints" | "tone-saturation">("endpoints");
  const [lightnessFrom, setLightnessFrom] = useState(30);
  const [lightnessTo, setLightnessTo] = useState(75);
  const [saturationFrom, setSaturationFrom] = useState(100);
  const [saturationTo, setSaturationTo] = useState(100);
  const [reverseLightness, setReverseLightness] = useState(false);
  const [reverseSaturation, setReverseSaturation] = useState(false);
  const [reverseLayerColour, setReverseLayerColour] = useState(false);
  const [reviewingLayerColour, setReviewingLayerColour] = useState(false);
  const [includeOpacityGradient, setIncludeOpacityGradient] = useState(false);
  const [includeRoughnessGradient, setIncludeRoughnessGradient] = useState(false);
  const [roughnessFrom, setRoughnessFrom] = useState(60);
  const [roughnessTo, setRoughnessTo] = useState(20);
  const [reverseRoughness, setReverseRoughness] = useState(false);
  const [includeMetalnessGradient, setIncludeMetalnessGradient] = useState(false);
  const [metalnessFrom, setMetalnessFrom] = useState(0);
  const [metalnessTo, setMetalnessTo] = useState(100);
  const [reverseMetalness, setReverseMetalness] = useState(false);
  const [includeIorGradient, setIncludeIorGradient] = useState(false);
  const [iorFrom, setIorFrom] = useState(1.3);
  const [iorTo, setIorTo] = useState(1.7);
  const [reverseIor, setReverseIor] = useState(false);
  const [includeClearcoatGradient, setIncludeClearcoatGradient] = useState(false);
  const [clearcoatFrom, setClearcoatFrom] = useState(0);
  const [clearcoatTo, setClearcoatTo] = useState(100);
  const [reverseClearcoat, setReverseClearcoat] = useState(false);
  const [includeClearcoatRoughnessGradient, setIncludeClearcoatRoughnessGradient] = useState(false);
  const [clearcoatRoughnessFrom, setClearcoatRoughnessFrom] = useState(20);
  const [clearcoatRoughnessTo, setClearcoatRoughnessTo] = useState(70);
  const [reverseClearcoatRoughness, setReverseClearcoatRoughness] = useState(false);
  const [scopedRoughnessFrom, setScopedRoughnessFrom] = useState(20);
  const [scopedRoughnessTo, setScopedRoughnessTo] = useState(80);
  const [reverseScopedRoughness, setReverseScopedRoughness] = useState(false);
  const [includeScopedRoughness, setIncludeScopedRoughness] = useState(true);
  const [scopedMetalnessFrom, setScopedMetalnessFrom] = useState(0);
  const [scopedMetalnessTo, setScopedMetalnessTo] = useState(100);
  const [reverseScopedMetalness, setReverseScopedMetalness] = useState(false);
  const [includeScopedMetalness, setIncludeScopedMetalness] = useState(false);
  const [reviewingScopedGradient, setReviewingScopedGradient] = useState(false);
  const selection = useEditorStore(s => s.selection);
  const multiSelection = useEditorStore(s => s.multiSelection);
  const recipe = useEditorStore(s => s.recipe);
  const parts = useEditorStore(s => s.partsReport?.groups ?? EMPTY_PARTS);
  const clip = useEditorStore(s => s.copiedPartStyle);
  const copy = useEditorStore(s => s.copyPartStyle);
  const apply = useEditorStore(s => s.applyCopiedPartStyleToSelection);
  const applyFinish = useEditorStore(s => s.applyOfficialFinishToSelection);
  const applyCustom = useEditorStore(s => s.applyCustomColourToSelection);
  const applyOpacity = useEditorStore(s => s.applyLayerOpacityToSelection);
  const applyOpacityGradient = useEditorStore(s => s.applyLayerOpacityGradientToSelection);
  const applyLayerAppearanceAssignments = useEditorStore(s => s.applyLayerAppearanceAssignmentsToSelection);
  const applyScopedMaterialGradient = useEditorStore(s => s.applyScopedMaterialGradientToSelection);
  const clear = useEditorStore(s => s.clearSelection);
  const select = useEditorStore(s => s.select);
  const layers = recipe.layers;
  const zones = recipe.zones ?? [];
  const groups = recipe.paint_groups ?? [];
  const { data: catalogueFinishes = [] } = usePublicFinishes();
  const logoSources = useLogoSources(recipe.layers);
  const rasterLayerIds = Object.entries(logoSources).filter(([, source]) => source.kind === "raster").map(([id]) => id);
  const publicFinishOptions = [...finishesForGroup(catalogueFinishes, "plated"), ...finishesForGroup(catalogueFinishes, "paint")];
  const selected = multiSelection.length ? multiSelection : selection ? [selection] : [];
  const selectionKey = selected.map(item => `${item.kind}:${item.id}`).join("|");
  const resolution = clip
    ? resolveBulkPartStyleTargets(selected, clip, parts, recipe.hidden_groups ?? [], recipe)
    : { eligibleIndices: [], excluded: [] };
  const finishResolution = bulkFinish ? resolveBulkFinishTargets(
    selected,
    { id: bulkFinish.id, processCode: bulkFinish.process?.code ?? "" },
    parts,
    recipe.hidden_groups ?? [],
    recipe,
    new Set(rasterLayerIds),
  ) : { eligible: [], excluded: [] };
  const customResolution = customColour ? resolveBulkFinishTargets(
    selected,
    { id: "", processCode: "PAINT" },
    parts,
    recipe.hidden_groups ?? [],
    recipe,
    new Set(rasterLayerIds),
    true,
  ) : { eligible: [], excluded: [] };
  const opacityResolution = resolveBulkLayerOpacityTargets(selected, recipe);
  const roughnessResolution = resolveBulkLayerRoughnessTargets(selected, recipe, new Set(catalogueFinishes.map((finish) => finish.id)));
  const metalnessResolution = resolveBulkLayerMetalnessTargets(selected, recipe, new Set(catalogueFinishes.map((finish) => finish.id)));
  const iorResolution = resolveBulkLayerIorTargets(selected, recipe, new Map(catalogueFinishes.map((finish) => [finish.id, finish.metalness])), new Set(catalogueFinishes.map((finish) => finish.id)));
  const scopedResolution = resolveBulkScopedMaterialTargets(selected, recipe, parts, recipe.hidden_groups ?? [], new Set(catalogueFinishes.map(finish => finish.id)), new Set(rasterLayerIds));
  const scopedRoughnessAssignments = planScopedMaterialScalarGradient(scopedResolution.eligible, "roughness", scopedRoughnessFrom / 100, scopedRoughnessTo / 100, reverseScopedRoughness);
  const scopedMetalnessAssignments = planScopedMaterialScalarGradient(scopedResolution.eligible, "metalness", scopedMetalnessFrom / 100, scopedMetalnessTo / 100, reverseScopedMetalness);
  const scopedAssignments = scopedResolution.eligible.map((target, index) => ({
    target,
    ...(includeScopedRoughness ? { roughness: scopedRoughnessAssignments[index]?.roughness } : {}),
    ...(includeScopedMetalness ? { metalness: scopedMetalnessAssignments[index]?.metalness } : {}),
  }));
  const opacityAssignments = opacityMode === "gradient"
    ? planLayerOpacityGradient(opacityResolution.eligibleLayerIds, opacityFrom / 100, opacityTo / 100, reverseOpacity)
    : planLayerOpacityGradient(opacityResolution.eligibleLayerIds, opacity / 100, opacity / 100);
  const layerColourAssignments = layerColourMode === "endpoints"
    ? planLayerColourGradient(opacityResolution.eligibleLayerIds, layerColourFrom, layerColourTo, reverseLayerColour)
    : planLayerToneSaturationGradient(opacityResolution.eligibleLayerIds, layerColourFrom, lightnessFrom, lightnessTo, saturationFrom, saturationTo, reverseLightness, reverseSaturation);
  const appearanceOpacityAssignments = includeOpacityGradient
    ? planLayerOpacityGradient(opacityResolution.eligibleLayerIds, opacityFrom / 100, opacityTo / 100, reverseOpacity)
    : [];
  const roughnessAssignments = includeRoughnessGradient
    ? planLayerRoughnessGradient(roughnessResolution.eligibleLayerIds, roughnessFrom / 100, roughnessTo / 100, reverseRoughness)
    : [];
  const metalnessAssignments = includeMetalnessGradient
    ? planLayerMetalnessGradient(metalnessResolution.eligibleLayerIds, metalnessFrom / 100, metalnessTo / 100, reverseMetalness)
    : [];
  const iorAssignments = includeIorGradient
    ? planLayerIorGradient(iorResolution.eligibleLayerIds, iorFrom, iorTo, reverseIor)
    : [];
  const clearcoatAssignments = includeClearcoatGradient
    ? planLayerClearcoatGradient(roughnessResolution.eligibleLayerIds, clearcoatFrom / 100, clearcoatTo / 100, reverseClearcoat)
    : [];
  const clearcoatRoughnessAssignments = includeClearcoatRoughnessGradient
    ? planLayerClearcoatRoughnessGradient(roughnessResolution.eligibleLayerIds, clearcoatRoughnessFrom / 100, clearcoatRoughnessTo / 100, reverseClearcoatRoughness)
    : [];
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
  for (const group of groups.filter(item => selected.some(target => target.kind === "group" && target.id === item.id))) {
    for (const member of group.members) {
      const key = `${member.kind}:${member.id}`;
      if (names.has(key)) continue;
      const name = member.kind === "part"
        ? (() => { const part = parts.find(row => String(row.index) === member.id); return part ? partDisplayName(part.index, part.name, recipe.part_names) : member.id; })()
        : (() => { const layer = layers.find(row => row.id === member.id); return layer ? isLogoLayer(layer) ? t("editor.branding.logoLayer") : layer.content.value || t("editor.branding.emptyLayer") : member.id; })();
      names.set(key, name);
    }
  }
  const primaryPartIndex = selection?.kind === "part" ? Number(selection.id) : null;
  const primaryPart = primaryPartIndex == null ? undefined : parts.find(part => part.index === primaryPartIndex);

  useEffect(() => { setReviewingCopy(false); setReviewingFinish(false); setReviewingCustom(false); setReviewingOpacity(false); setReviewingLayerColour(false); setReviewingScopedGradient(false); }, [selectionKey, clip?.sourceIndex, bulkFinish?.id, recipe.hidden_groups, recipe.colour_locks, recipe.zones, recipe.layers, parts]);
  useEffect(() => setAppliedCount(null), [selectionKey, clip?.sourceIndex, bulkFinish?.id, customColour]);

  return (
    <section className="space-y-3" data-testid="bulk-selection-panel" data-count={selected.length}>
      <header className="flex items-center justify-between gap-3">
        <h4 className="text-sm font-medium">{t("editor.bulk.selectionCount", { count: selected.length })}</h4>
        <button type="button" data-testid="clear-multi-selection" onClick={clear} className="text-xs underline underline-offset-2">{t("editor.bulk.clear")}</button>
      </header>
      <ul className="max-h-40 space-y-1 overflow-auto border border-border p-2 text-xs" data-testid="bulk-selected-items">
        {selected.map(item => <li key={`${item.kind}:${item.id}`} className="flex items-center gap-2" data-testid="bulk-selected-item">
          <span className="min-w-0 flex-1 truncate">{names.get(`${item.kind}:${item.id}`)} <span className="text-muted-foreground">· {t(`editor.bulk.kind.${item.kind}`)} · {appearances.get(`${item.kind}:${item.id}`)}</span></span>
          <button type="button" data-testid="bulk-remove-selected-item" aria-label={t("editor.bulk.removeItem", { name: names.get(`${item.kind}:${item.id}`) ?? item.id })} onClick={() => select(item, true)} className="shrink-0 px-1 text-muted-foreground hover:text-foreground">×</button>
        </li>)}
      </ul>
      {new Set(appearances.values()).size > 1 && <p className="text-xs text-muted-foreground" data-testid="bulk-mixed-values">{t("editor.bulk.mixedValues")}</p>}

      {selected.length > 1 && selection?.kind === "layer" && selected.some(item => item.kind === "layer" && item.id === selection.id) && (
        <CopyLayerStyleButton layerId={selection.id} />
      )}
      {selected.length > 1 && selection?.kind === "zone" && selected.some(item => item.kind === "zone" && item.id === selection.id) && (
        <CopyZoneStyleButton zoneId={selection.id} />
      )}
      {selected.length > 1 && selection?.kind === "group" && selected.some(item => item.kind === "group" && item.id === selection.id) && (
        <CopyPaintGroupStyleButton groupId={selection.id} rasterLayerIds={rasterLayerIds} />
      )}

      {!clip && primaryPart && <div className="space-y-2">
        <button type="button" data-testid="bulk-copy-source-style" onClick={() => copy(primaryPart.index)} className="w-full border border-foreground px-3 py-2 text-sm">{t("editor.bulk.copySource")}</button>
        <p className="text-xs text-muted-foreground">{t("editor.bulk.copyHint")}</p>
      </div>}

      <div className="space-y-2 border-t border-border pt-3" data-testid="bulk-custom-colour">
        <p className="text-xs font-medium">{t("editor.bulk.customColourTitle")}</p>
        {!customColourOpen && <button type="button" data-testid="bulk-custom-colour-open" onClick={() => setCustomColourOpen(true)} className="w-full border border-border px-3 py-2 text-left text-xs">
          {customColour ? `${customColour.pantone ? `${customColour.pantone} · ` : ""}${customColour.hex}` : t("editor.bulk.chooseCustomColour")}
        </button>}
        {customColourOpen && <CustomColourPanel
          ownerId="bulk-selection"
          appearance={{ mode: "paint", finish_id: null, custom: customColour }}
          onChange={patch => { if (patch.custom) { setCustomColour(patch.custom); setReviewingCustom(false); } }}
          onDone={() => setCustomColourOpen(false)}
        />}
        {customColour && <>
          {!reviewingCustom ? <button type="button" data-testid="bulk-preview-custom-colour" disabled={!customResolution.eligible.length} onClick={() => setReviewingCustom(true)} className="w-full border border-border px-3 py-2 text-xs disabled:opacity-50">{t("editor.bulk.previewCustomColour")}</button> : <div className="space-y-2" data-testid="bulk-custom-colour-review" data-eligible={customResolution.eligible.length} data-excluded={customResolution.excluded.length}>
            <div className="max-h-40 space-y-1 overflow-auto border border-border p-2 text-xs">
              <p className="font-medium">{t("editor.bulk.eligible")}: {customResolution.eligible.length}</p>
              {customResolution.eligible.map(item => <p key={`${item.kind}:${item.id}`}>{names.get(`${item.kind}:${item.id}`) ?? item.id}</p>)}
              {customResolution.eligible.some(item => item.kind === "group") && <p data-testid="bulk-group-colour-hint">{t("editor.bulk.groupColourHint")}</p>}
              {customResolution.excluded.length > 0 && <>
                <p className="border-t border-border pt-2 font-medium">{t("editor.bulk.excluded")}: {customResolution.excluded.length}</p>
                {customResolution.excluded.map((item, index) => <p key={`${item.target.kind}:${item.target.id}:${index}`}>{names.get(`${item.target.kind}:${item.target.id}`) ?? item.target.id} — {t(`editor.bulk.finishReason.${item.reason}`)}</p>)}
              </>}
            </div>
            <div className="flex gap-2">
              <button type="button" data-testid="bulk-cancel-custom-colour" onClick={() => setReviewingCustom(false)} className="flex-1 border border-border px-2 py-2 text-xs">{t("editor.bulk.cancel")}</button>
              <button type="button" data-testid="bulk-apply-custom-colour" disabled={!customResolution.eligible.length} onClick={() => { applyCustom(customColour, rasterLayerIds); setAppliedType("custom"); setAppliedCount(customResolution.eligible.length); setReviewingCustom(false); }} className="flex-1 border border-foreground bg-foreground px-2 py-2 text-xs text-background disabled:opacity-40">{t("editor.bulk.applyCustomColour", { count: customResolution.eligible.length })}</button>
            </div>
          </div>}
        </>}
      </div>

      <BulkScopedMaterialGradient selected={selected} names={names} rasterLayerIds={rasterLayerIds} />

        {appliedCount !== null && <p role="status" data-testid="bulk-appearance-applied" className="text-xs text-muted-foreground">{t(appliedType === "custom" ? "editor.bulk.customColourApplied" : appliedType === "opacity" ? "editor.bulk.opacityApplied" : appliedType === "gradient-appearance" ? "editor.bulk.layerAppearanceGradientApplied" : appliedType === "gradient-colour" ? "editor.bulk.layerColourGradientApplied" : "editor.bulk.finishApplied", { count: appliedCount })}</p>}

      <div className="space-y-2 border-t border-border pt-3" data-testid="bulk-opacity">
        <p className="text-xs font-medium">{t("editor.bulk.opacityTitle")}</p>
        <div role="group" aria-label={t("editor.bulk.opacityMode")} className="flex border border-border">
          <button type="button" data-testid="bulk-opacity-mode-uniform" aria-pressed={opacityMode === "uniform"} onClick={() => { setOpacityMode("uniform"); setReviewingOpacity(false); }} className={`flex-1 px-2 py-1.5 text-xs ${opacityMode === "uniform" ? "bg-foreground text-background" : "text-muted-foreground"}`}>{t("editor.bulk.opacityUniform")}</button>
          <button type="button" data-testid="bulk-opacity-mode-gradient" aria-pressed={opacityMode === "gradient"} disabled={opacityResolution.eligibleLayerIds.length < 2} onClick={() => { setOpacityMode("gradient"); setReviewingOpacity(false); }} className={`flex-1 px-2 py-1.5 text-xs disabled:opacity-40 ${opacityMode === "gradient" ? "bg-foreground text-background" : "text-muted-foreground"}`}>{t("editor.bulk.opacityGradient")}</button>
        </div>
        {opacityMode === "uniform" ? <div className="flex items-center gap-2">
          <input data-testid="bulk-opacity-slider" aria-label={t("editor.bulk.opacityTitle")} type="range" min="0" max="100" step="1" value={opacity} onChange={event => { setOpacity(Number(event.currentTarget.value)); setReviewingOpacity(false); }} className="min-w-0 flex-1 accent-foreground" />
          <label className="flex items-center gap-1 text-xs"><input data-testid="bulk-opacity-value" type="number" min="0" max="100" step="1" value={opacity} onChange={event => { const value = Number(event.currentTarget.value); if (Number.isFinite(value)) { setOpacity(Math.max(0, Math.min(100, value))); setReviewingOpacity(false); } }} className="w-14 border border-border bg-background px-1 py-1 text-right" />%</label>
        </div> : <div className="space-y-2">
          {([ ["from", opacityFrom, setOpacityFrom], ["to", opacityTo, setOpacityTo] ] as const).map(([endpoint, value, setValue]) => <label key={endpoint} className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="w-10 shrink-0">{t(`editor.gradient.${endpoint}`)}</span>
            <input data-testid={`bulk-opacity-${endpoint}-slider`} aria-label={t(`editor.gradient.${endpoint}`)} type="range" min="0" max="100" step="1" value={value} onChange={event => { setValue(Number(event.currentTarget.value)); setReviewingOpacity(false); }} className="min-w-0 flex-1 accent-foreground" />
            <input data-testid={`bulk-opacity-${endpoint}-value`} aria-label={`${t(`editor.gradient.${endpoint}`)} ${t("editor.bulk.opacityTitle")}`} type="number" min="0" max="100" step="1" value={value} onChange={event => { const next = Number(event.currentTarget.value); if (Number.isFinite(next)) { setValue(Math.max(0, Math.min(100, next))); setReviewingOpacity(false); } }} className="w-14 border border-border bg-background px-1 py-1 text-right text-foreground" />%
          </label>)}
          <label className="flex items-center gap-2 text-xs text-muted-foreground"><input data-testid="bulk-opacity-reverse" type="checkbox" checked={reverseOpacity} onChange={event => { setReverseOpacity(event.currentTarget.checked); setReviewingOpacity(false); }} />{t("editor.bulk.reverseLayerOrder")}</label>
        </div>}
        {!reviewingOpacity ? <button type="button" data-testid="bulk-preview-opacity" onClick={() => setReviewingOpacity(true)} className="w-full border border-border px-3 py-2 text-xs">{t("editor.bulk.previewOpacity")}</button> : <div className="space-y-2" data-testid="bulk-opacity-review" data-eligible={opacityResolution.eligibleLayerIds.length} data-excluded={opacityResolution.excluded.length}>
          <div className="max-h-36 space-y-1 overflow-auto border border-border p-2 text-xs">
            <p className="font-medium">{t("editor.bulk.eligible")}: {opacityResolution.eligibleLayerIds.length}</p>
            {opacityAssignments.map(item => <p key={item.id}>{names.get(`layer:${item.id}`) ?? item.id} — {Math.round(item.opacity * 100)}%</p>)}
            {opacityResolution.excluded.length > 0 && <><p className="border-t border-border pt-2 font-medium">{t("editor.bulk.excluded")}: {opacityResolution.excluded.length}</p>{opacityResolution.excluded.map((item, index) => <p key={`${item.target.kind}:${item.target.id}:${index}`}>{names.get(`${item.target.kind}:${item.target.id}`) ?? item.target.id} — {t(`editor.bulk.opacityReason.${item.reason}`)}</p>)}</>}
          </div>
          <div className="flex gap-2">
            <button type="button" data-testid="bulk-cancel-opacity" onClick={() => setReviewingOpacity(false)} className="flex-1 border border-border px-2 py-2 text-xs">{t("editor.bulk.cancel")}</button>
            <button type="button" data-testid="bulk-apply-opacity" disabled={!opacityResolution.eligibleLayerIds.length || (opacityMode === "gradient" && opacityResolution.eligibleLayerIds.length < 2)} onClick={() => { if (opacityMode === "gradient") applyOpacityGradient(opacityFrom / 100, opacityTo / 100, reverseOpacity); else applyOpacity(opacity / 100); setAppliedType("opacity"); setAppliedCount(opacityResolution.eligibleLayerIds.length); setReviewingOpacity(false); }} className="flex-1 border border-foreground bg-foreground px-2 py-2 text-xs text-background disabled:opacity-40">{t("editor.bulk.applyOpacity", { count: opacityResolution.eligibleLayerIds.length })}</button>
          </div>
        </div>}
      </div>

      <div className="space-y-2 border-t border-border pt-3" data-testid="bulk-layer-colour-gradient">
        <p className="text-xs font-medium">{t("editor.bulk.layerColourGradientTitle")}</p>
        <div role="group" aria-label={t("editor.bulk.layerColourMode")} className="flex border border-border">
          <button type="button" data-testid="bulk-colour-mode-endpoints" aria-pressed={layerColourMode === "endpoints"} onClick={() => { setLayerColourMode("endpoints"); setReviewingLayerColour(false); }} className={`flex-1 px-2 py-1.5 text-xs ${layerColourMode === "endpoints" ? "bg-foreground text-background" : "text-muted-foreground"}`}>{t("editor.bulk.layerColourModeEndpoints")}</button>
          <button type="button" data-testid="bulk-colour-mode-tone-saturation" aria-pressed={layerColourMode === "tone-saturation"} onClick={() => { setLayerColourMode("tone-saturation"); setReviewingLayerColour(false); }} className={`flex-1 px-2 py-1.5 text-xs ${layerColourMode === "tone-saturation" ? "bg-foreground text-background" : "text-muted-foreground"}`}>{t("editor.bulk.layerColourModeToneSaturation")}</button>
        </div>
        {layerColourMode === "endpoints" ? <>
          {([ ["from", layerColourFrom, setLayerColourFrom], ["to", layerColourTo, setLayerColourTo] ] as const).map(([endpoint, value, setValue]) => <div key={endpoint} className="space-y-1">
            <label className="block text-[11px] text-muted-foreground">{t(`editor.bulk.layerColour.${endpoint}`)}</label>
            <div className="flex items-center gap-2">
              <input data-testid={`bulk-layer-colour-${endpoint}-picker`} aria-label={t(`editor.bulk.layerColour.${endpoint}`)} type="color" value={normalizeHex(value) ?? (endpoint === "from" ? "#1F2937" : "#E11D48")} onChange={event => { setValue(event.currentTarget.value.toUpperCase()); setReviewingLayerColour(false); }} className="h-8 w-10 shrink-0 cursor-pointer border border-border bg-transparent p-0.5" />
              <input data-testid={`bulk-layer-colour-${endpoint}-hex`} aria-label={t(`editor.bulk.layerColour.${endpoint}Hex`)} type="text" value={value} maxLength={7} autoComplete="off" spellCheck={false} onChange={event => { setValue(event.currentTarget.value); setReviewingLayerColour(false); }} className="min-w-0 flex-1 border border-border bg-background px-2 py-1.5 font-mono text-xs uppercase text-foreground outline-none focus:border-foreground" />
            </div>
          </div>)}
          <label className="flex items-center gap-2 text-xs text-muted-foreground"><input data-testid="bulk-layer-colour-reverse" type="checkbox" checked={reverseLayerColour} onChange={event => { setReverseLayerColour(event.currentTarget.checked); setReviewingLayerColour(false); }} />{t("editor.bulk.reverseLayerOrder")}</label>
        </> : <>
          <div className="space-y-1">
            <label className="block text-[11px] text-muted-foreground">{t("editor.bulk.layerColour.base")}</label>
            <div className="flex items-center gap-2">
              <input data-testid="bulk-layer-tone-base-picker" aria-label={t("editor.bulk.layerColour.base")} type="color" value={normalizeHex(layerColourFrom) ?? "#1F2937"} onChange={event => { setLayerColourFrom(event.currentTarget.value.toUpperCase()); setReviewingLayerColour(false); }} className="h-8 w-10 shrink-0 cursor-pointer border border-border bg-transparent p-0.5" />
              <input data-testid="bulk-layer-tone-base-hex" aria-label={t("editor.bulk.layerColour.baseHex")} type="text" value={layerColourFrom} maxLength={7} autoComplete="off" spellCheck={false} onChange={event => { setLayerColourFrom(event.currentTarget.value); setReviewingLayerColour(false); }} className="min-w-0 flex-1 border border-border bg-background px-2 py-1.5 font-mono text-xs uppercase text-foreground outline-none focus:border-foreground" />
            </div>
          </div>
          {([ ["lightness", lightnessFrom, setLightnessFrom, lightnessTo, setLightnessTo, reverseLightness, setReverseLightness, 0, 100], ["saturation", saturationFrom, setSaturationFrom, saturationTo, setSaturationTo, reverseSaturation, setReverseSaturation, 0, 200] ] as const).map(([parameter, from, setFrom, to, setTo, reverse, setReverse, min, max]) => <div key={parameter} className="space-y-1 border-l-2 border-border pl-2">
            <p className="text-[11px] text-muted-foreground">{t(`editor.bulk.layerColour.${parameter}`)}</p>
            <div className="grid grid-cols-2 gap-2">
              {([ ["from", from, setFrom], ["to", to, setTo] ] as const).map(([endpoint, value, setValue]) => <label key={endpoint} className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <span>{t(`editor.gradient.${endpoint}`)}</span>
                <input data-testid={`bulk-tone-${parameter}-${endpoint}`} aria-label={`${t(`editor.bulk.layerColour.${parameter}`)} ${t(`editor.gradient.${endpoint}`)}`} type="number" min={min} max={max} step="1" value={value} onChange={event => { const next = Number(event.currentTarget.value); if (Number.isFinite(next)) { setValue(Math.max(min, Math.min(max, next))); setReviewingLayerColour(false); } }} className="w-14 min-w-0 border border-border bg-background px-1 py-1 text-right text-foreground" />%
              </label>)}
            </div>
            <label className="flex items-center gap-2 text-[11px] text-muted-foreground"><input data-testid={`bulk-tone-${parameter}-reverse`} type="checkbox" checked={reverse} onChange={event => { setReverse(event.currentTarget.checked); setReviewingLayerColour(false); }} />{t(`editor.bulk.reverse${parameter === "lightness" ? "Lightness" : "Saturation"}`)}</label>
          </div>)}
        </>}
        <label className="flex items-center gap-2 text-xs text-muted-foreground"><input data-testid="bulk-layer-gradient-include-opacity" type="checkbox" checked={includeOpacityGradient} onChange={event => { setIncludeOpacityGradient(event.currentTarget.checked); setReviewingLayerColour(false); }} />{t("editor.bulk.includeOpacityGradient")}</label>
        {includeOpacityGradient && <div className="space-y-2 border-l-2 border-border pl-2">
          {([ ["from", opacityFrom, setOpacityFrom], ["to", opacityTo, setOpacityTo] ] as const).map(([endpoint, value, setValue]) => <label key={endpoint} className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="w-10 shrink-0">{t(`editor.gradient.${endpoint}`)}</span>
            <input data-testid={`bulk-layer-gradient-opacity-${endpoint}`} aria-label={`${t(`editor.gradient.${endpoint}`)} ${t("editor.bulk.opacityTitle")}`} type="number" min="0" max="100" step="1" value={value} onChange={event => { const next = Number(event.currentTarget.value); if (Number.isFinite(next)) { setValue(Math.max(0, Math.min(100, next))); setReviewingLayerColour(false); } }} className="w-16 border border-border bg-background px-1 py-1 text-right text-foreground" />%
          </label>)}
          <label className="flex items-center gap-2 text-xs text-muted-foreground"><input data-testid="bulk-layer-gradient-opacity-reverse" type="checkbox" checked={reverseOpacity} onChange={event => { setReverseOpacity(event.currentTarget.checked); setReviewingLayerColour(false); }} />{t("editor.bulk.reverseOpacityGradient")}</label>
        </div>}
        <label className="flex items-center gap-2 text-xs text-muted-foreground"><input data-testid="bulk-layer-gradient-include-roughness" type="checkbox" checked={includeRoughnessGradient} onChange={event => { setIncludeRoughnessGradient(event.currentTarget.checked); setReviewingLayerColour(false); }} />{t("editor.bulk.includeRoughnessGradient")}</label>
        {includeRoughnessGradient && <div className="space-y-2 border-l-2 border-border pl-2" data-testid="bulk-layer-roughness-gradient">
          {([ ["from", roughnessFrom, setRoughnessFrom], ["to", roughnessTo, setRoughnessTo] ] as const).map(([endpoint, value, setValue]) => <label key={endpoint} className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="w-10 shrink-0">{t(`editor.gradient.${endpoint}`)}</span>
            <input data-testid={`bulk-layer-gradient-roughness-${endpoint}`} aria-label={`${t(`editor.gradient.${endpoint}`)} ${t("editor.bulk.roughnessTitle")}`} type="number" min="0" max="100" step="1" value={value} onChange={event => { const next = Number(event.currentTarget.value); if (Number.isFinite(next)) { setValue(Math.max(0, Math.min(100, next))); setReviewingLayerColour(false); } }} className="w-16 border border-border bg-background px-1 py-1 text-right text-foreground" />%
          </label>)}
          <label className="flex items-center gap-2 text-xs text-muted-foreground"><input data-testid="bulk-layer-gradient-roughness-reverse" type="checkbox" checked={reverseRoughness} onChange={event => { setReverseRoughness(event.currentTarget.checked); setReviewingLayerColour(false); }} />{t("editor.bulk.reverseRoughnessGradient")}</label>
        </div>}
        <label className="flex items-center gap-2 text-xs text-muted-foreground"><input data-testid="bulk-layer-gradient-include-metalness" type="checkbox" checked={includeMetalnessGradient} onChange={event => { setIncludeMetalnessGradient(event.currentTarget.checked); setReviewingLayerColour(false); }} />{t("editor.bulk.includeMetalnessGradient")}</label>
        {includeMetalnessGradient && <div className="space-y-2 border-l-2 border-border pl-2" data-testid="bulk-layer-metalness-gradient">
          {([["from", metalnessFrom, setMetalnessFrom], ["to", metalnessTo, setMetalnessTo]] as const).map(([endpoint, value, setValue]) => <label key={endpoint} className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="w-10 shrink-0">{t(`editor.gradient.${endpoint}`)}</span>
            <input data-testid={`bulk-layer-gradient-metalness-${endpoint}`} aria-label={`${t(`editor.gradient.${endpoint}`)} ${t("editor.bulk.metalnessTitle")}`} type="number" min="0" max="100" step="1" value={value} onChange={event => { const next = Number(event.currentTarget.value); if (Number.isFinite(next)) { setValue(Math.max(0, Math.min(100, next))); setReviewingLayerColour(false); } }} className="w-16 border border-border bg-background px-1 py-1 text-right text-foreground" />%
          </label>)}
          <label className="flex items-center gap-2 text-xs text-muted-foreground"><input data-testid="bulk-layer-gradient-metalness-reverse" type="checkbox" checked={reverseMetalness} onChange={event => { setReverseMetalness(event.currentTarget.checked); setReviewingLayerColour(false); }} />{t("editor.bulk.reverseMetalnessGradient")}</label>
        </div>}
        <label className="flex items-center gap-2 text-xs text-muted-foreground"><input data-testid="bulk-layer-gradient-include-ior" type="checkbox" checked={includeIorGradient} onChange={event => { setIncludeIorGradient(event.currentTarget.checked); setReviewingLayerColour(false); }} />{t("editor.bulk.includeIorGradient")}</label>
        {includeIorGradient && <div className="space-y-2 border-l-2 border-border pl-2" data-testid="bulk-layer-ior-gradient">
          {([["from", iorFrom, setIorFrom], ["to", iorTo, setIorTo]] as const).map(([endpoint, value, setValue]) => <label key={endpoint} className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="w-10 shrink-0">{t(`editor.gradient.${endpoint}`)}</span>
            <input data-testid={`bulk-layer-gradient-ior-${endpoint}`} aria-label={`${t(`editor.gradient.${endpoint}`)} ${t("editor.bulk.iorTitle")}`} type="number" min="1" max="2.333" step="0.01" value={value} onChange={event => { const next = Number(event.currentTarget.value); if (Number.isFinite(next)) { setValue(Math.max(1, Math.min(2.333, next))); setReviewingLayerColour(false); } }} className="w-16 border border-border bg-background px-1 py-1 text-right text-foreground" />
          </label>)}
          <label className="flex items-center gap-2 text-xs text-muted-foreground"><input data-testid="bulk-layer-gradient-ior-reverse" type="checkbox" checked={reverseIor} onChange={event => { setReverseIor(event.currentTarget.checked); setReviewingLayerColour(false); }} />{t("editor.bulk.reverseIorGradient")}</label>
        </div>}
        <label className="flex items-center gap-2 text-xs text-muted-foreground"><input data-testid="bulk-layer-gradient-include-clearcoat" type="checkbox" checked={includeClearcoatGradient} onChange={event => { setIncludeClearcoatGradient(event.currentTarget.checked); setReviewingLayerColour(false); }} />{t("editor.bulk.includeClearcoatGradient")}</label>
        {includeClearcoatGradient && <div className="space-y-2 border-l-2 border-border pl-2" data-testid="bulk-layer-clearcoat-gradient">
          {([ ["from", clearcoatFrom, setClearcoatFrom], ["to", clearcoatTo, setClearcoatTo] ] as const).map(([endpoint, value, setValue]) => <label key={endpoint} className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="w-10 shrink-0">{t(`editor.gradient.${endpoint}`)}</span>
            <input data-testid={`bulk-layer-gradient-clearcoat-${endpoint}`} aria-label={`${t(`editor.gradient.${endpoint}`)} ${t("editor.bulk.clearcoatTitle")}`} type="number" min="0" max="100" step="1" value={value} onChange={event => { const next = Number(event.currentTarget.value); if (Number.isFinite(next)) { setValue(Math.max(0, Math.min(100, next))); setReviewingLayerColour(false); } }} className="w-16 border border-border bg-background px-1 py-1 text-right text-foreground" />%
          </label>)}
          <label className="flex items-center gap-2 text-xs text-muted-foreground"><input data-testid="bulk-layer-gradient-clearcoat-reverse" type="checkbox" checked={reverseClearcoat} onChange={event => { setReverseClearcoat(event.currentTarget.checked); setReviewingLayerColour(false); }} />{t("editor.bulk.reverseClearcoatGradient")}</label>
        </div>}
        <label className="flex items-center gap-2 text-xs text-muted-foreground"><input data-testid="bulk-layer-gradient-include-clearcoat-roughness" type="checkbox" checked={includeClearcoatRoughnessGradient} onChange={event => { setIncludeClearcoatRoughnessGradient(event.currentTarget.checked); setReviewingLayerColour(false); }} />{t("editor.bulk.includeClearcoatRoughnessGradient")}</label>
        {includeClearcoatRoughnessGradient && <div className="space-y-2 border-l-2 border-border pl-2" data-testid="bulk-layer-clearcoat-roughness-gradient">
          {([ ["from", clearcoatRoughnessFrom, setClearcoatRoughnessFrom], ["to", clearcoatRoughnessTo, setClearcoatRoughnessTo] ] as const).map(([endpoint, value, setValue]) => <label key={endpoint} className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="w-10 shrink-0">{t(`editor.gradient.${endpoint}`)}</span>
            <input data-testid={`bulk-layer-gradient-clearcoat-roughness-${endpoint}`} aria-label={`${t(`editor.gradient.${endpoint}`)} ${t("editor.bulk.clearcoatRoughnessTitle")}`} type="number" min="0" max="100" step="1" value={value} onChange={event => { const next = Number(event.currentTarget.value); if (Number.isFinite(next)) { setValue(Math.max(0, Math.min(100, next))); setReviewingLayerColour(false); } }} className="w-16 border border-border bg-background px-1 py-1 text-right text-foreground" />%
          </label>)}
          <label className="flex items-center gap-2 text-xs text-muted-foreground"><input data-testid="bulk-layer-gradient-clearcoat-roughness-reverse" type="checkbox" checked={reverseClearcoatRoughness} onChange={event => { setReverseClearcoatRoughness(event.currentTarget.checked); setReviewingLayerColour(false); }} />{t("editor.bulk.reverseClearcoatRoughnessGradient")}</label>
        </div>}
        {!reviewingLayerColour ? <button type="button" data-testid="bulk-preview-layer-colour-gradient" onClick={() => setReviewingLayerColour(true)} className="w-full border border-border px-3 py-2 text-xs">{t("editor.bulk.previewLayerColourGradient")}</button> : <div className="space-y-2" data-testid="bulk-layer-colour-gradient-review" data-eligible={opacityResolution.eligibleLayerIds.length} data-excluded={opacityResolution.excluded.length}>
          <div className="max-h-36 space-y-1 overflow-auto border border-border p-2 text-xs">
            <p className="font-medium">{t("editor.bulk.eligible")}: {opacityResolution.eligibleLayerIds.length}</p>
            {layerColourAssignments.map((item, index) => {
              const roughness = roughnessAssignments.find((assignment) => assignment.id === item.id)?.roughness;
              const metalness = metalnessAssignments.find((assignment) => assignment.id === item.id)?.metalness;
              const ior = iorAssignments.find((assignment) => assignment.id === item.id)?.ior;
              const clearcoat = clearcoatAssignments.find((assignment) => assignment.id === item.id)?.clearcoat;
              const clearcoatRoughness = clearcoatRoughnessAssignments.find((assignment) => assignment.id === item.id)?.clearcoatRoughness;
              return <p key={item.id}><span className="mr-1 inline-block h-3 w-3 border border-border align-middle" style={{ backgroundColor: item.hex }} />{names.get(`layer:${item.id}`) ?? item.id} — {item.hex}{includeOpacityGradient ? ` · ${Math.round((appearanceOpacityAssignments[index]?.opacity ?? 1) * 100)}%` : ""}{roughness !== undefined ? ` · ${Math.round(roughness * 100)}% ${t("editor.bulk.roughnessTitle")}` : ""}{metalness !== undefined ? ` · ${Math.round(metalness * 100)}% ${t("editor.bulk.metalnessTitle")}` : ""}{ior !== undefined ? ` · ${ior.toFixed(2)} ${t("editor.bulk.iorTitle")}` : ""}{clearcoat !== undefined ? ` · ${Math.round(clearcoat * 100)}% ${t("editor.bulk.clearcoatTitle")}` : ""}{clearcoatRoughness !== undefined ? ` · ${Math.round(clearcoatRoughness * 100)}% ${t("editor.bulk.clearcoatRoughnessTitle")}` : ""}</p>;
            })}
            {layerColourAssignments.length !== opacityResolution.eligibleLayerIds.length && <p className="text-destructive">{t("editor.bulk.invalidGradientColour")}</p>}
            {opacityResolution.excluded.length > 0 && <><p className="border-t border-border pt-2 font-medium">{t("editor.bulk.excluded")}: {opacityResolution.excluded.length}</p>{opacityResolution.excluded.map((item, index) => <p key={`${item.target.kind}:${item.target.id}:${index}`}>{names.get(`${item.target.kind}:${item.target.id}`) ?? item.target.id} — {t(`editor.bulk.opacityReason.${item.reason}`)}</p>)}</>}
            {includeRoughnessGradient && roughnessResolution.excluded.length > 0 && <><p className="border-t border-border pt-2 font-medium">{t("editor.bulk.roughnessTitle")} — {t("editor.bulk.excluded")}:</p>{roughnessResolution.excluded.map((item, index) => <p key={`roughness:${item.target.kind}:${item.target.id}:${index}`}>{names.get(`${item.target.kind}:${item.target.id}`) ?? item.target.id} — {item.reason === "material_unassigned" ? t("editor.bulk.roughnessReason.material_unassigned") : t(`editor.bulk.opacityReason.${item.reason}`)}</p>)}</>}
            {includeMetalnessGradient && metalnessResolution.excluded.length > 0 && <><p className="border-t border-border pt-2 font-medium">{t("editor.bulk.metalnessTitle")} — {t("editor.bulk.excluded")}:</p>{metalnessResolution.excluded.map((item, index) => <p key={`metalness:${item.target.kind}:${item.target.id}:${index}`}>{names.get(`${item.target.kind}:${item.target.id}`) ?? item.target.id} — {item.reason === "material_unassigned" ? t("editor.bulk.roughnessReason.material_unassigned") : t(`editor.bulk.opacityReason.${item.reason}`)}</p>)}</>}
            {includeIorGradient && iorResolution.excluded.length > 0 && <><p className="border-t border-border pt-2 font-medium">{t("editor.bulk.iorTitle")} — {t("editor.bulk.excluded")}:</p>{iorResolution.excluded.map((item, index) => <p key={`ior:${item.target.kind}:${item.target.id}:${index}`}>{names.get(`${item.target.kind}:${item.target.id}`) ?? item.target.id} — {item.reason === "not_dielectric" ? t("editor.bulk.iorReason.not_dielectric") : item.reason === "material_unassigned" ? t("editor.bulk.roughnessReason.material_unassigned") : t(`editor.bulk.opacityReason.${item.reason}`)}</p>)}</>}
            {(includeClearcoatGradient || includeClearcoatRoughnessGradient) && roughnessResolution.excluded.length > 0 && <><p className="border-t border-border pt-2 font-medium">{t("editor.bulk.clearcoatTitle")} — {t("editor.bulk.excluded")}:</p>{roughnessResolution.excluded.map((item, index) => <p key={`clearcoat:${item.target.kind}:${item.target.id}:${index}`}>{names.get(`${item.target.kind}:${item.target.id}`) ?? item.target.id} — {item.reason === "material_unassigned" ? t("editor.bulk.roughnessReason.material_unassigned") : t(`editor.bulk.opacityReason.${item.reason}`)}</p>)}</>}
          </div>
          <div className="flex gap-2">
            <button type="button" data-testid="bulk-cancel-layer-colour-gradient" onClick={() => setReviewingLayerColour(false)} className="flex-1 border border-border px-2 py-2 text-xs">{t("editor.bulk.cancel")}</button>
            <button type="button" data-testid="bulk-apply-layer-colour-gradient" disabled={opacityResolution.eligibleLayerIds.length < 2 || layerColourAssignments.length !== opacityResolution.eligibleLayerIds.length || includeOpacityGradient && appearanceOpacityAssignments.length !== opacityResolution.eligibleLayerIds.length || includeRoughnessGradient && (roughnessResolution.eligibleLayerIds.length < 2 || roughnessAssignments.length !== roughnessResolution.eligibleLayerIds.length) || includeMetalnessGradient && (metalnessResolution.eligibleLayerIds.length < 2 || metalnessAssignments.length !== metalnessResolution.eligibleLayerIds.length) || includeIorGradient && (iorResolution.eligibleLayerIds.length < 2 || iorAssignments.length !== iorResolution.eligibleLayerIds.length) || includeClearcoatGradient && (roughnessResolution.eligibleLayerIds.length < 2 || clearcoatAssignments.length !== roughnessResolution.eligibleLayerIds.length) || includeClearcoatRoughnessGradient && (roughnessResolution.eligibleLayerIds.length < 2 || clearcoatRoughnessAssignments.length !== roughnessResolution.eligibleLayerIds.length)} onClick={() => { applyLayerAppearanceAssignments(layerColourAssignments, includeOpacityGradient ? opacityFrom / 100 : undefined, includeOpacityGradient ? opacityTo / 100 : undefined, reverseOpacity, roughnessAssignments, metalnessAssignments, iorAssignments, clearcoatAssignments, clearcoatRoughnessAssignments); setAppliedType(includeRoughnessGradient || includeMetalnessGradient || includeIorGradient || includeClearcoatGradient || includeClearcoatRoughnessGradient ? "gradient-appearance" : "gradient-colour"); setAppliedCount(layerColourAssignments.length); setReviewingLayerColour(false); }} className="flex-1 border border-foreground bg-foreground px-2 py-2 text-xs text-background disabled:opacity-40">{t("editor.bulk.applyLayerColourGradient", { count: layerColourAssignments.length })}</button>
          </div>
        </div>}
      </div>

      <div className="space-y-2 border-t border-border pt-3" data-testid="bulk-official-finish">
        <p className="text-xs font-medium">{t("editor.bulk.finishTitle")}</p>
        <button type="button" data-testid="bulk-pick-finish" onClick={() => setPickerOpen(true)} className="w-full border border-foreground px-3 py-2 text-sm">
          {bulkFinish ? finishMarketingName(bulkFinish, language) : t("editor.bulk.chooseFinish")}
        </button>
        {bulkFinish && <>
          {!reviewingFinish ? <button type="button" data-testid="bulk-preview-finish" disabled={!finishResolution.eligible.length} onClick={() => setReviewingFinish(true)} className="w-full border border-border px-3 py-2 text-xs disabled:opacity-50">{t("editor.bulk.previewFinish")}</button> : <div className="space-y-2" data-testid="bulk-finish-review" data-eligible={finishResolution.eligible.length} data-excluded={finishResolution.excluded.length}>
            <div className="max-h-40 space-y-1 overflow-auto border border-border p-2 text-xs">
              {finishResolution.eligible.some(item => item.kind === "group") && <p className="border-b border-border pb-2" data-testid="bulk-group-official-finish-hint">{t("editor.bulk.groupOfficialFinishHint")}</p>}
              <p className="font-medium">{t("editor.bulk.eligible")}: {finishResolution.eligible.length}</p>
              {finishResolution.eligible.map(item => <p key={`${item.kind}:${item.id}`} data-testid="bulk-finish-eligible">{names.get(`${item.kind}:${item.id}`) ?? item.id}</p>)}
              {finishResolution.excluded.length > 0 && <>
                <p className="border-t border-border pt-2 font-medium">{t("editor.bulk.excluded")}: {finishResolution.excluded.length}</p>
                {finishResolution.excluded.map((item, index) => <p key={`${item.target.kind}:${item.target.id}:${index}`} data-testid="bulk-finish-excluded">{names.get(`${item.target.kind}:${item.target.id}`) ?? item.target.id} — {t(`editor.bulk.finishReason.${item.reason}`)}</p>)}
              </>}
            </div>
            <div className="flex gap-2">
              <button type="button" data-testid="bulk-cancel-finish" onClick={() => setReviewingFinish(false)} className="flex-1 border border-border px-2 py-2 text-xs">{t("editor.bulk.cancel")}</button>
              <button type="button" data-testid="bulk-apply-finish" onClick={() => { applyFinish({ id: bulkFinish.id, processCode: bulkFinish.process?.code ?? "" }, rasterLayerIds); setAppliedType("official"); setAppliedCount(finishResolution.eligible.length); setReviewingFinish(false); }} className="flex-1 border border-foreground bg-foreground px-2 py-2 text-xs text-background">{t("editor.bulk.applyFinish", { count: finishResolution.eligible.length })}</button>
            </div>
          </div>}
        </>}
      </div>

      <Sheet open={pickerOpen} onOpenChange={setPickerOpen} modal={false}>
        <SheetContent side="bottom" overlay={false} className="flex h-[58dvh] max-h-[58dvh] w-full flex-col overflow-y-auto md:inset-y-0 md:bottom-auto md:left-auto md:right-0 md:h-full md:max-h-full md:max-w-xl md:border-l md:border-t-0">
          <SheetHeader><SheetTitle>{t("editor.bulk.finishTitle")}</SheetTitle></SheetHeader>
          <div className="mt-4 min-h-0 flex-1" data-testid="bulk-finish-picker">
            <FinishSelectionPicker finishes={publicFinishOptions} selectedId={bulkFinish?.id ?? null} onSelect={finish => { setBulkFinish(finish); setPickerOpen(false); }} />
          </div>
        </SheetContent>
      </Sheet>

      {clip && <div className="space-y-2" data-testid="bulk-style-review" data-eligible={resolution.eligibleIndices.length} data-excluded={resolution.excluded.length}>
        {!reviewingCopy ? <button type="button" data-testid="bulk-preview-style" disabled={!resolution.eligibleIndices.length} onClick={() => setReviewingCopy(true)} className="w-full border border-foreground px-3 py-2 text-sm disabled:opacity-50">{t("editor.bulk.preview")}</button> : <>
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
            <button type="button" data-testid="bulk-cancel-review" onClick={() => setReviewingCopy(false)} className="flex-1 border border-border px-2 py-2 text-xs">{t("editor.bulk.cancel")}</button>
            <button type="button" data-testid="bulk-apply-style" onClick={() => { apply(); setReviewingCopy(false); }} className="flex-1 border border-foreground bg-foreground px-2 py-2 text-xs text-background">{t("editor.bulk.apply", { count: resolution.eligibleIndices.length })}</button>
          </div>
        </>}
      </div>}
    </section>
  );
}
