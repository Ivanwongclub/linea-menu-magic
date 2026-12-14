import { useMemo, useState } from "react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { usePublicFinishes } from "../hooks/usePublicFinishes";
import { planScopedMaterialScalarGradient, resolveBulkScopedClearcoatRoughnessTargets, resolveBulkScopedIorTargets, resolveBulkScopedMaterialTargets, scopedGradientParameterSkips, type BulkPartTarget } from "../lib/bulkAppearance";
import { useEditorStore } from "../store/useEditorStore";

interface Props {
  selected: readonly BulkPartTarget[];
  names: ReadonlyMap<string, string>;
  rasterLayerIds?: readonly string[];
}

const EMPTY_PARTS: never[] = [];

export function BulkScopedMaterialGradient({ selected, names, rasterLayerIds = [] }: Props) {
  const { t } = useI18n();
  const [includeOpacity, setIncludeOpacity] = useState(false);
  const [opacityFrom, setOpacityFrom] = useState(100);
  const [opacityTo, setOpacityTo] = useState(40);
  const [reverseOpacity, setReverseOpacity] = useState(false);
  const [includeRoughness, setIncludeRoughness] = useState(true);
  const [roughnessFrom, setRoughnessFrom] = useState(20);
  const [roughnessTo, setRoughnessTo] = useState(80);
  const [reverseRoughness, setReverseRoughness] = useState(false);
  const [includeMetalness, setIncludeMetalness] = useState(false);
  const [metalnessFrom, setMetalnessFrom] = useState(0);
  const [metalnessTo, setMetalnessTo] = useState(100);
  const [reverseMetalness, setReverseMetalness] = useState(false);
  const [includeIor, setIncludeIor] = useState(false);
  const [iorFrom, setIorFrom] = useState(1.3);
  const [iorTo, setIorTo] = useState(1.7);
  const [reverseIor, setReverseIor] = useState(false);
  const [includeClearcoat, setIncludeClearcoat] = useState(false);
  const [clearcoatFrom, setClearcoatFrom] = useState(0);
  const [clearcoatTo, setClearcoatTo] = useState(1);
  const [reverseClearcoat, setReverseClearcoat] = useState(false);
  const [includeClearcoatRoughness, setIncludeClearcoatRoughness] = useState(false);
  const [clearcoatRoughnessFrom, setClearcoatRoughnessFrom] = useState(0.2);
  const [clearcoatRoughnessTo, setClearcoatRoughnessTo] = useState(0.7);
  const [reverseClearcoatRoughness, setReverseClearcoatRoughness] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [appliedCount, setAppliedCount] = useState<number | null>(null);
  const { data: finishes = [] } = usePublicFinishes();
  const recipe = useEditorStore(state => state.recipe);
  const parts = useEditorStore(state => state.partsReport?.groups ?? EMPTY_PARTS);
  const apply = useEditorStore(state => state.applyScopedMaterialGradientToSelection);
  const resolution = useMemo(() => resolveBulkScopedMaterialTargets(
    selected,
    recipe,
    parts,
    recipe.hidden_groups ?? [],
    new Set(finishes.map(finish => finish.id)),
    new Set(rasterLayerIds),
  ), [selected, recipe, parts, finishes, rasterLayerIds]);
  const roughness = planScopedMaterialScalarGradient(resolution.eligible, "roughness", roughnessFrom / 100, roughnessTo / 100, reverseRoughness);
  const metalness = planScopedMaterialScalarGradient(resolution.eligible, "metalness", metalnessFrom / 100, metalnessTo / 100, reverseMetalness);
  const opacity = planScopedMaterialScalarGradient(resolution.eligible, "opacity", opacityFrom / 100, opacityTo / 100, reverseOpacity);
  const plannedMetalness = new Map(metalness.map(item => [`${item.target.kind}:${item.target.id}`, item.metalness] as const));
  const iorTargets = resolveBulkScopedIorTargets(
    resolution.eligible,
    recipe,
    new Map(finishes.map(finish => [finish.id, finish.metalness])),
    includeMetalness ? plannedMetalness : undefined,
  );
  const canGradientIor = iorTargets.length >= 2;
  const ior = planScopedMaterialScalarGradient(iorTargets, "ior", iorFrom, iorTo, reverseIor);
  const iorByTarget = new Map(ior.map(item => [`${item.target.kind}:${item.target.id}`, item.ior] as const));
  const clearcoat = planScopedMaterialScalarGradient(resolution.eligible, "clearcoat", clearcoatFrom, clearcoatTo, reverseClearcoat);
  const plannedClearcoat = new Map(clearcoat.map(item => [`${item.target.kind}:${item.target.id}`, item.clearcoat] as const));
  const clearcoatRoughnessTargets = resolveBulkScopedClearcoatRoughnessTargets(
    resolution.eligible,
    recipe,
    new Map(finishes.map(finish => [finish.id, finish.clearcoat ?? 0])),
    includeClearcoat ? plannedClearcoat : undefined,
  );
  const canGradientCoatRoughness = clearcoatRoughnessTargets.length >= 2;
  const clearcoatRoughness = planScopedMaterialScalarGradient(clearcoatRoughnessTargets, "clearcoatRoughness", clearcoatRoughnessFrom, clearcoatRoughnessTo, reverseClearcoatRoughness);
  const clearcoatRoughnessByTarget = new Map(clearcoatRoughness.map(item => [`${item.target.kind}:${item.target.id}`, item.clearcoatRoughness] as const));
  const finishMetalness = new Map(finishes.map(finish => [finish.id, finish.metalness] as const));
  const finishClearcoat = new Map(finishes.map(finish => [finish.id, finish.clearcoat ?? 0] as const));
  const assignments = resolution.eligible.map((target, index) => ({
    target,
    ...(includeOpacity ? { opacity: opacity[index]?.opacity } : {}),
    ...(includeRoughness ? { roughness: roughness[index]?.roughness } : {}),
    ...(includeMetalness ? { metalness: metalness[index]?.metalness } : {}),
    ...(includeIor && iorByTarget.has(`${target.kind}:${target.id}`) ? { ior: iorByTarget.get(`${target.kind}:${target.id}`) } : {}),
    ...(includeClearcoat ? { clearcoat: clearcoat[index]?.clearcoat } : {}),
    ...(includeClearcoatRoughness && clearcoatRoughnessByTarget.has(`${target.kind}:${target.id}`)
      ? { clearcoatRoughness: clearcoatRoughnessByTarget.get(`${target.kind}:${target.id}`) }
      : {}),
  }));
  const hasActiveParameter = includeOpacity || includeRoughness || includeMetalness || (includeIor && canGradientIor) || includeClearcoat || (includeClearcoatRoughness && canGradientCoatRoughness);
  const hasTarget = selected.some(target => target.kind === "part" || target.kind === "zone" || target.kind === "group");
  if (!hasTarget) return null;
  const includesGroup = selected.some(target => target.kind === "group");
  const canReview = resolution.eligible.length >= 2 || includesGroup && resolution.excluded.length > 0;

  const endpointInputs = (
    parameter: "opacity" | "roughness" | "metalness",
    from: number,
    to: number,
    setFrom: (value: number) => void,
    setTo: (value: number) => void,
    reverse: boolean,
    setReverse: (value: boolean) => void,
  ) => <div className="space-y-2 border-l-2 border-border pl-2" data-testid={`bulk-scoped-${parameter}`}>
    {([ ["from", from, setFrom], ["to", to, setTo] ] as const).map(([endpoint, value, setValue]) => <label key={endpoint} className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className="w-10 shrink-0">{t(`editor.gradient.${endpoint}`)}</span>
      <input data-testid={`bulk-scoped-${parameter}-${endpoint}-slider`} aria-label={`${t(`editor.gradient.${endpoint}`)} ${t(`editor.branding.${parameter}`)}`} type="range" min="0" max="100" step="1" value={value} onChange={event => { setValue(Number(event.currentTarget.value)); setReviewing(false); }} className="min-w-0 flex-1 accent-foreground" />
      <input data-testid={`bulk-scoped-${parameter}-${endpoint}-value`} aria-label={`${t(`editor.gradient.${endpoint}`)} ${t(`editor.branding.${parameter}`)}`} type="number" min="0" max="100" step="1" value={value} onChange={event => { const next = Number(event.currentTarget.value); if (Number.isFinite(next)) { setValue(Math.max(0, Math.min(100, next))); setReviewing(false); } }} className="w-14 border border-border bg-background px-1 py-1 text-right" />%
    </label>)}
    <label className="flex items-center gap-2 text-xs text-muted-foreground"><input data-testid={`bulk-scoped-${parameter}-reverse`} type="checkbox" checked={reverse} onChange={event => { setReverse(event.currentTarget.checked); setReviewing(false); }} />{t(`editor.bulk.reverse${parameter === "roughness" ? "Roughness" : parameter === "opacity" ? "Opacity" : "Metalness"}Gradient`)}</label>
  </div>;

  const ratioEndpointInputs = (
    parameter: "ior" | "clearcoat" | "clearcoatRoughness", from: number, to: number,
    setFrom: (value: number) => void, setTo: (value: number) => void,
    reverse: boolean, setReverse: (value: boolean) => void,
    min: number, max: number, step: number, unit: string,
  ) => <div className="space-y-2 border-l-2 border-border pl-2" data-testid={`bulk-scoped-${parameter}`}>
    {([ ["from", from, setFrom], ["to", to, setTo] ] as const).map(([endpoint, value, setValue]) => <label key={endpoint} className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className="w-10 shrink-0">{t(`editor.gradient.${endpoint}`)}</span>
      <input data-testid={`bulk-scoped-${parameter}-${endpoint}-slider`} aria-label={`${t(`editor.gradient.${endpoint}`)} ${t(`editor.branding.${parameter === "clearcoatRoughness" ? "clearcoatRoughness" : parameter}`)}`} type="range" min={min} max={max} step={step} value={value} onChange={event => { setValue(Number(event.currentTarget.value)); setReviewing(false); }} className="min-w-0 flex-1 accent-foreground" />
      <input data-testid={`bulk-scoped-${parameter}-${endpoint}-value`} aria-label={`${t(`editor.gradient.${endpoint}`)} ${t(`editor.branding.${parameter === "clearcoatRoughness" ? "clearcoatRoughness" : parameter}`)}`} type="number" min={min} max={max} step={step} value={value} onChange={event => { const next = Number(event.currentTarget.value); if (Number.isFinite(next)) { setValue(Math.max(min, Math.min(max, next))); setReviewing(false); } }} className="w-16 border border-border bg-background px-1 py-1 text-right" />{unit}
    </label>)}
    <label className="flex items-center gap-2 text-xs text-muted-foreground"><input data-testid={`bulk-scoped-${parameter}-reverse`} type="checkbox" checked={reverse} onChange={event => { setReverse(event.currentTarget.checked); setReviewing(false); }} />{t("editor.bulk.reverseMaterialGradient")}</label>
  </div>;

  return <section className="space-y-2 border-t border-border pt-3" data-testid="bulk-scoped-material-gradient">
    <p className="text-xs font-medium">{t(includesGroup ? "editor.bulk.scopedGroupGradientTitle" : "editor.bulk.scopedGradientTitle")}</p>
      <p className="text-xs text-muted-foreground">{t(includesGroup ? "editor.bulk.scopedGroupGradientHint" : "editor.bulk.scopedGradientHint")}</p>
    <label className="flex items-center gap-2 text-xs"><input data-testid="bulk-scoped-include-opacity" type="checkbox" checked={includeOpacity} onChange={event => { setIncludeOpacity(event.currentTarget.checked); setReviewing(false); }} />{t("editor.branding.opacity")}</label>
    {includeOpacity && endpointInputs("opacity", opacityFrom, opacityTo, setOpacityFrom, setOpacityTo, reverseOpacity, setReverseOpacity)}
    <label className="flex items-center gap-2 text-xs"><input data-testid="bulk-scoped-include-roughness" type="checkbox" checked={includeRoughness} onChange={event => { setIncludeRoughness(event.currentTarget.checked); setReviewing(false); }} />{t("editor.branding.roughness")}</label>
    {includeRoughness && endpointInputs("roughness", roughnessFrom, roughnessTo, setRoughnessFrom, setRoughnessTo, reverseRoughness, setReverseRoughness)}
    <label className="flex items-center gap-2 text-xs"><input data-testid="bulk-scoped-include-metalness" type="checkbox" checked={includeMetalness} onChange={event => { setIncludeMetalness(event.currentTarget.checked); setReviewing(false); }} />{t("editor.branding.metalness")}</label>
    {includeMetalness && endpointInputs("metalness", metalnessFrom, metalnessTo, setMetalnessFrom, setMetalnessTo, reverseMetalness, setReverseMetalness)}
    {canGradientIor && <><label className="flex items-center gap-2 text-xs"><input data-testid="bulk-scoped-include-ior" type="checkbox" checked={includeIor} onChange={event => { setIncludeIor(event.currentTarget.checked); setReviewing(false); }} />{t("editor.branding.ior")}</label>{includeIor && ratioEndpointInputs("ior", iorFrom, iorTo, setIorFrom, setIorTo, reverseIor, setReverseIor, 1, 2.333, 0.01, "")}</>}
    <label className="flex items-center gap-2 text-xs"><input data-testid="bulk-scoped-include-clearcoat" type="checkbox" checked={includeClearcoat} onChange={event => { setIncludeClearcoat(event.currentTarget.checked); setReviewing(false); }} />{t("editor.branding.clearcoat")}</label>
    {includeClearcoat && ratioEndpointInputs("clearcoat", clearcoatFrom, clearcoatTo, setClearcoatFrom, setClearcoatTo, reverseClearcoat, setReverseClearcoat, 0, 1, 0.01, "")}
    {canGradientCoatRoughness && <><label className="flex items-center gap-2 text-xs"><input data-testid="bulk-scoped-include-clearcoat-roughness" type="checkbox" checked={includeClearcoatRoughness} onChange={event => { setIncludeClearcoatRoughness(event.currentTarget.checked); setReviewing(false); }} />{t("editor.branding.clearcoatRoughness")}</label>{includeClearcoatRoughness && ratioEndpointInputs("clearcoatRoughness", clearcoatRoughnessFrom, clearcoatRoughnessTo, setClearcoatRoughnessFrom, setClearcoatRoughnessTo, reverseClearcoatRoughness, setReverseClearcoatRoughness, 0, 1, 0.01, "")}</>}
    {appliedCount !== null && <p role="status" data-testid="bulk-scoped-gradient-applied" className="text-xs text-muted-foreground">{t(includesGroup ? "editor.bulk.scopedGroupGradientApplied" : "editor.bulk.scopedGradientApplied", { count: appliedCount })}</p>}
    {!reviewing ? <button type="button" data-testid="bulk-preview-scoped-gradient" disabled={!canReview || !hasActiveParameter} onClick={() => setReviewing(true)} className="w-full border border-border px-3 py-2 text-xs disabled:opacity-40">{t(includesGroup ? "editor.bulk.previewScopedGroupGradient" : "editor.bulk.previewScopedGradient")}</button> : <div className="space-y-2" data-testid="bulk-scoped-gradient-review" data-eligible={resolution.eligible.length} data-excluded={resolution.excluded.length}>
      <div className="max-h-40 space-y-1 overflow-auto border border-border p-2 text-xs">
        <p className="font-medium">{t("editor.bulk.eligible")}: {resolution.eligible.length}</p>
        {assignments.map(item => {
          const targetKey = `${item.target.kind}:${item.target.id}`;
          const skips = scopedGradientParameterSkips(item.target, recipe, finishMetalness, finishClearcoat, includeMetalness ? plannedMetalness : undefined, includeClearcoat ? plannedClearcoat : undefined);
          return <p key={targetKey} data-testid={`bulk-scoped-gradient-target-${item.target.kind}-${item.target.id}`}>{names.get(targetKey) ?? item.target.id}{item.opacity !== undefined ? ` · ${Math.round(item.opacity * 100)}% ${t("editor.branding.opacity")}` : ""}{item.roughness !== undefined ? ` · ${Math.round(item.roughness * 100)}% ${t("editor.branding.roughness")}` : ""}{item.metalness !== undefined ? ` · ${Math.round(item.metalness * 100)}% ${t("editor.branding.metalness")}` : ""}{item.ior !== undefined ? ` · ${item.ior.toFixed(2)} ${t("editor.branding.ior")}` : includeIor && skips.includes("not_dielectric") ? ` · ${t("editor.bulk.parameterSkipped.ior")}` : ""}{item.clearcoat !== undefined ? ` · ${Math.round(item.clearcoat * 100)}% ${t("editor.branding.clearcoat")}` : ""}{item.clearcoatRoughness !== undefined ? ` · ${Math.round(item.clearcoatRoughness * 100)}% ${t("editor.branding.clearcoatRoughness")}` : includeClearcoatRoughness && skips.includes("clearcoat_inactive") ? ` · ${t("editor.bulk.parameterSkipped.clearcoatRoughness")}` : ""}</p>;
        })}
        {resolution.excluded.length > 0 && <><p className="border-t border-border pt-2 font-medium">{t("editor.bulk.excluded")}: {resolution.excluded.length}</p>{resolution.excluded.map((item, index) => <p key={`${item.target.kind}:${item.target.id}:${index}`}>{names.get(`${item.target.kind}:${item.target.id}`) ?? item.target.id} — {t(`editor.bulk.scopedReason.${item.reason}`)}</p>)}</>}
      </div>
      <div className="flex gap-2">
        <button type="button" data-testid="bulk-cancel-scoped-gradient" onClick={() => setReviewing(false)} className="flex-1 border border-border px-2 py-2 text-xs">{t("editor.bulk.cancel")}</button>
        <button type="button" data-testid="bulk-apply-scoped-gradient" disabled={resolution.eligible.length < 2 || !hasActiveParameter} onClick={() => { apply(assignments, finishes.map(finish => finish.id), rasterLayerIds); setAppliedCount(resolution.eligible.length); setReviewing(false); }} className="flex-1 border border-foreground bg-foreground px-2 py-2 text-xs text-background disabled:opacity-40">{t(includesGroup ? "editor.bulk.applyScopedGroupGradient" : "editor.bulk.applyScopedGradient", { count: resolution.eligible.length })}</button>
      </div>
    </div>}
  </section>;
}
