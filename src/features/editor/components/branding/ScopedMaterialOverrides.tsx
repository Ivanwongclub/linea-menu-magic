import { useI18n } from "@/features/i18n/I18nProvider";
import { usePublicFinishes } from "../../hooks/usePublicFinishes";
import type { LayerAppearance } from "../../lib/recipe";
import { useEditorStore } from "../../store/useEditorStore";
import { ValueSlider } from "../controls/ValueSlider";

interface Props {
  id: string;
  appearance: LayerAppearance;
  onChange: (appearance: LayerAppearance) => void;
}

/** Renderer-bound conductor/coating controls shared by selected part and zone Properties. */
export function ScopedMaterialOverrides({ id, appearance, onChange }: Props) {
  const { t } = useI18n();
  const { data: finishes = [] } = usePublicFinishes();
  const commit = useEditorStore(s => s.commit);
  const beginDrag = useEditorStore(s => s.beginDrag);
  const endDrag = useEditorStore(s => s.endDrag);

  const sourceFinishId = appearance.finish_id ?? (appearance.source_finish_mode === appearance.mode ? appearance.source_finish_id : undefined);
  const sourceFinish = sourceFinishId ? finishes.find(finish => finish.id === sourceFinishId) : undefined;
  const hasMaterial = appearance.mode !== "part" && (!!sourceFinish || !!appearance.custom);
  const effectiveMetalness = appearance.metalness_override ?? sourceFinish?.metalness ?? (appearance.mode === "paint" || appearance.custom ? 0 : 1);
  const effectiveClearcoat = appearance.clearcoat_override ?? sourceFinish?.clearcoat ?? 0;

  const update = (key: "opacity_override" | "roughness_override" | "metalness_override" | "ior_override" | "clearcoat_override" | "clearcoat_roughness_override", value: number) => {
    const sourceId = appearance.finish_id ?? appearance.source_finish_id;
    const sourceMode = appearance.finish_id ? appearance.mode : appearance.source_finish_mode ?? (appearance.mode !== "part" ? appearance.mode : undefined);
    onChange({
      ...appearance,
      finish_id: null,
      ...(sourceId && sourceMode ? { source_finish_id: sourceId, source_finish_mode: sourceMode } : {}),
      [key]: key === "ior_override" ? value : value / 100,
    });
  };

  return <div className="space-y-3 border-t border-border pt-3" data-testid="scoped-material-overrides" data-owner-id={id}>
    <ValueSlider
      id={`scoped-opacity-${id}`}
      testId="scoped-opacity"
      label={t("editor.branding.opacity")}
      unit="pct"
      value={Math.round((appearance.opacity_override ?? 1) * 100)}
      min={0} max={100} hardMin={0} hardMax={100} step={1}
      onChange={value => update("opacity_override", value)}
      onCommit={commit} onDragStart={beginDrag} onDragEnd={endDrag}
    />
    {hasMaterial && <>
    <ValueSlider
      id={`scoped-roughness-${id}`}
      testId="scoped-roughness"
      label={t("editor.branding.roughness")}
      unit="pct"
      value={Math.round((appearance.roughness_override ?? sourceFinish?.roughness ?? 0.6) * 100)}
      min={0} max={100} hardMin={0} hardMax={100} step={1}
      onChange={value => update("roughness_override", value)}
      onCommit={commit} onDragStart={beginDrag} onDragEnd={endDrag}
    />
    <ValueSlider
      id={`scoped-metalness-${id}`}
      testId="scoped-metalness"
      label={t("editor.branding.metalness")}
      unit="pct"
      value={Math.round((appearance.metalness_override ?? sourceFinish?.metalness ?? 0) * 100)}
      min={0} max={100} hardMin={0} hardMax={100} step={1}
      onChange={value => update("metalness_override", value)}
      onCommit={commit} onDragStart={beginDrag} onDragEnd={endDrag}
    />
    {effectiveMetalness < 1 && <ValueSlider
      id={`scoped-ior-${id}`}
      testId="scoped-ior"
      label={t("editor.branding.ior")}
      unit="ratio"
      value={appearance.ior_override ?? 1.5}
      min={1} max={2.333} hardMin={1} hardMax={2.333} step={0.01}
      onChange={value => update("ior_override", value)}
      onCommit={commit} onDragStart={beginDrag} onDragEnd={endDrag}
    />}
    <ValueSlider
      id={`scoped-clearcoat-${id}`}
      testId="scoped-clearcoat"
      label={t("editor.branding.clearcoat")}
      unit="pct"
      value={Math.round(effectiveClearcoat * 100)}
      min={0} max={100} hardMin={0} hardMax={100} step={1}
      onChange={value => update("clearcoat_override", value)}
      onCommit={commit} onDragStart={beginDrag} onDragEnd={endDrag}
    />
    {effectiveClearcoat > 0 && <ValueSlider
      id={`scoped-clearcoat-roughness-${id}`}
      testId="scoped-clearcoat-roughness"
      label={t("editor.branding.clearcoatRoughness")}
      unit="pct"
      value={Math.round((appearance.clearcoat_roughness_override ?? sourceFinish?.clearcoat_roughness ?? 0) * 100)}
      min={0} max={100} hardMin={0} hardMax={100} step={1}
      onChange={value => update("clearcoat_roughness_override", value)}
      onCommit={commit} onDragStart={beginDrag} onDragEnd={endDrag}
    />}
    </>}
  </div>;
}
