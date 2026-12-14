import { useI18n } from "@/features/i18n/I18nProvider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useEditorStore } from "../../store/useEditorStore";
import { BUNDLED_FONTS } from "../../lib/fonts";
import { isLogoLayer, layerAppearance, layerOpacity, type Layer, type TextLayout } from "../../lib/recipe";
import { usePublicFinishes } from "../../hooks/usePublicFinishes";
import { ValueSlider } from "../controls/ValueSlider";
import { cn } from "@/lib/utils";
import { PositionAndCurve } from "./PositionAndCurve";
import { LayerTextInput } from "./LayerTextInput";

/**
 * Everything about the *selected* layer (E2 U2): its words, its font, its
 * layout and its placement. Split out of `BrandingGroup` so the Properties
 * panel of U6 can mount it on its own, without the list coming with it.
 */
const FIELD_LABEL = "text-[11px] uppercase tracking-[0.12em] text-muted-foreground";

const LAYOUTS: { value: TextLayout; label: string }[] = [
  { value: "straight", label: "editor.branding.layoutStraight" },
  { value: "circle", label: "editor.branding.layoutCircular" },
];

function LayerLook({ layer }: { layer: Layer }) {
  const { t } = useI18n();
  const updateLayer = useEditorStore((s) => s.updateLayer);
  const mirrorLayer = useEditorStore((s) => s.mirrorLayer);
  const commit = useEditorStore((s) => s.commit);
  const beginDrag = useEditorStore((s) => s.beginDrag);
  const endDrag = useEditorStore((s) => s.endDrag);
  const { data: finishes = [] } = usePublicFinishes();
  const centered = layer.placement.centre_mm.x === 0;
  const appearance = layerAppearance(layer);
  const sourceFinishId = appearance.finish_id ?? (appearance.source_finish_mode === appearance.mode ? appearance.source_finish_id : undefined);
  const sourceFinish = finishes.find((finish) => finish.id === sourceFinishId);
  const hasMaterial = appearance.mode !== "part" && (!!appearance.custom || !!sourceFinish);
  const sourceRoughness = sourceFinish?.roughness ?? 0.6;
  const sourceMetalness = sourceFinish?.metalness ?? 0;
  const effectiveMetalness = appearance.metalness_override ?? sourceMetalness;
  const sourceClearcoat = sourceFinish?.clearcoat ?? 0;
  const effectiveClearcoat = appearance.clearcoat_override ?? sourceClearcoat;
  const sourceClearcoatRoughness = sourceFinish?.clearcoat_roughness ?? 0;

  return (
    <div className="space-y-3">
      <ValueSlider
        id={`opacity-${layer.id}`}
        testId="layer-opacity"
        label={t("editor.branding.opacity")}
        unit="pct"
        value={Math.round(layerOpacity(layer) * 100)}
        min={0}
        max={100}
        hardMin={0}
        hardMax={100}
        step={1}
        onChange={(percent) => updateLayer(layer.id, { opacity: percent / 100 })}
        onCommit={commit}
        onDragStart={beginDrag}
        onDragEnd={endDrag}
      />
      {hasMaterial && <ValueSlider
        id={`roughness-${layer.id}`}
        testId="layer-roughness"
        label={t("editor.branding.roughness")}
        unit="pct"
        value={Math.round((appearance.roughness_override ?? sourceRoughness) * 100)}
        min={0}
        max={100}
        hardMin={0}
        hardMax={100}
        step={1}
        onChange={(percent) => {
          const provenanceId = appearance.finish_id ?? appearance.source_finish_id;
          const provenanceMode = appearance.finish_id ? appearance.mode : appearance.source_finish_mode ?? (appearance.mode !== "part" ? appearance.mode : undefined);
          updateLayer(layer.id, {
            appearance: {
              ...appearance,
              finish_id: null,
              ...(provenanceId && provenanceMode ? { source_finish_id: provenanceId, source_finish_mode: provenanceMode } : {}),
              roughness_override: percent / 100,
            },
          });
        }}
        onCommit={commit}
        onDragStart={beginDrag}
        onDragEnd={endDrag}
      />}
      {hasMaterial && <ValueSlider
        id={`clearcoat-${layer.id}`}
        testId="layer-clearcoat"
        label={t("editor.branding.clearcoat")}
        unit="pct"
        value={Math.round(effectiveClearcoat * 100)}
        min={0}
        max={100}
        hardMin={0}
        hardMax={100}
        step={1}
        onChange={(percent) => {
          const provenanceId = appearance.finish_id ?? appearance.source_finish_id;
          const provenanceMode = appearance.finish_id ? appearance.mode : appearance.source_finish_mode ?? (appearance.mode !== "part" ? appearance.mode : undefined);
          updateLayer(layer.id, {
            appearance: {
              ...appearance,
              finish_id: null,
              ...(provenanceId && provenanceMode ? { source_finish_id: provenanceId, source_finish_mode: provenanceMode } : {}),
              clearcoat_override: percent / 100,
            },
          });
        }}
        onCommit={commit}
        onDragStart={beginDrag}
        onDragEnd={endDrag}
      />}
      {hasMaterial && effectiveClearcoat > 0 && <ValueSlider
        id={`clearcoat-roughness-${layer.id}`}
        testId="layer-clearcoat-roughness"
        label={t("editor.branding.clearcoatRoughness")}
        unit="pct"
        value={Math.round((appearance.clearcoat_roughness_override ?? sourceClearcoatRoughness) * 100)}
        min={0}
        max={100}
        hardMin={0}
        hardMax={100}
        step={1}
        onChange={(percent) => {
          const provenanceId = appearance.finish_id ?? appearance.source_finish_id;
          const provenanceMode = appearance.finish_id ? appearance.mode : appearance.source_finish_mode ?? (appearance.mode !== "part" ? appearance.mode : undefined);
          updateLayer(layer.id, {
            appearance: {
              ...appearance,
              finish_id: null,
              ...(provenanceId && provenanceMode ? { source_finish_id: provenanceId, source_finish_mode: provenanceMode } : {}),
              clearcoat_roughness_override: percent / 100,
            },
          });
        }}
        onCommit={commit}
        onDragStart={beginDrag}
        onDragEnd={endDrag}
      />}
      {hasMaterial && effectiveMetalness < 1 && <ValueSlider
        id={`ior-${layer.id}`}
        testId="layer-ior"
        label={t("editor.branding.ior")}
        unit="ratio"
        value={appearance.ior_override ?? 1.5}
        min={1}
        max={2.333}
        hardMin={1}
        hardMax={2.333}
        step={0.01}
        onChange={(ior) => {
          const provenanceId = appearance.finish_id ?? appearance.source_finish_id;
          const provenanceMode = appearance.finish_id ? appearance.mode : appearance.source_finish_mode ?? (appearance.mode !== "part" ? appearance.mode : undefined);
          updateLayer(layer.id, {
            appearance: {
              ...appearance,
              finish_id: null,
              ...(provenanceId && provenanceMode ? { source_finish_id: provenanceId, source_finish_mode: provenanceMode } : {}),
              ior_override: ior,
            },
          });
        }}
        onCommit={commit}
        onDragStart={beginDrag}
        onDragEnd={endDrag}
      />}
      {hasMaterial && <ValueSlider
        id={`metalness-${layer.id}`}
        testId="layer-metalness"
        label={t("editor.branding.metalness")}
        unit="pct"
        value={Math.round((appearance.metalness_override ?? sourceMetalness) * 100)}
        min={0}
        max={100}
        hardMin={0}
        hardMax={100}
        step={1}
        onChange={(percent) => {
          const provenanceId = appearance.finish_id ?? appearance.source_finish_id;
          const provenanceMode = appearance.finish_id ? appearance.mode : appearance.source_finish_mode ?? (appearance.mode !== "part" ? appearance.mode : undefined);
          updateLayer(layer.id, {
            appearance: {
              ...appearance,
              finish_id: null,
              ...(provenanceId && provenanceMode ? { source_finish_id: provenanceId, source_finish_mode: provenanceMode } : {}),
              metalness_override: percent / 100,
            },
          });
        }}
        onCommit={commit}
        onDragStart={beginDrag}
        onDragEnd={endDrag}
      />}
      <button
        type="button"
        data-testid="align-center-line"
        disabled={centered}
        onClick={() => {
          updateLayer(layer.id, { placement: { centre_mm: { x: 0, y: layer.placement.centre_mm.y } } });
          commit();
        }}
        className="w-full border border-foreground py-1.5 text-xs tracking-[0.05em] text-foreground hover:bg-secondary disabled:opacity-40"
      >
        {t("editor.branding.alignCenter")}
      </button>
      <button
        type="button"
        data-testid="mirror-layer"
        onClick={() => mirrorLayer(layer.id)}
        className="w-full border border-foreground py-1.5 text-xs tracking-[0.05em] text-foreground hover:bg-secondary"
      >
        {t("editor.branding.mirrorOtherSide")}
      </button>
    </div>
  );
}

export function LayerProperties({ layer, faceDiameterMm }: { layer: Layer; faceDiameterMm: number }) {
  const { t } = useI18n();
  const updateLayer = useEditorStore((s) => s.updateLayer);
  const commit = useEditorStore((s) => s.commit);

  if (isLogoLayer(layer)) {
    // A logo has no content to type: its placement is all there is (4k R3).
    return (
      <div className="space-y-4 pt-1" data-testid="logo-layer-editor">
        <LayerLook layer={layer} />
        <PositionAndCurve layer={layer} faceDiameterMm={faceDiameterMm} />
      </div>
    );
  }

  return (
    <div className="space-y-4 pt-1" data-testid="text-layer-editor">
      <LayerLook layer={layer} />
      <div className="space-y-1">
        <label htmlFor={`text-${layer.id}`} className={FIELD_LABEL}>
          {t("editor.branding.text")}
        </label>
        <LayerTextInput
          layer={layer}
          id={`text-${layer.id}`}
          testId="text-layer-content"
          className="w-full border-b border-border bg-transparent py-1 text-base tracking-wide text-foreground outline-none focus:border-foreground transition-colors"
        />
      </div>
      <div className="space-y-1.5">
        <span id={`layout-${layer.id}`} className={FIELD_LABEL}>
          {t("editor.branding.layout")}
        </span>
        <div role="radiogroup" aria-labelledby={`layout-${layer.id}`} className="grid grid-cols-2 border border-border" data-testid="text-layer-layout">
          {LAYOUTS.map(({ value, label }) => {
            const active = layer.placement.layout === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={active}
                data-value={value}
                onClick={() => {
                  updateLayer(layer.id, { placement: { layout: value } });
                  commit();
                }}
                className={cn(
                  "py-1.5 text-xs tracking-[0.05em] transition-colors",
                  active ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t(label)}
              </button>
            );
          })}
        </div>
      </div>
      <div className="space-y-1 min-w-0">
        <span id={`font-${layer.id}`} className={FIELD_LABEL}>
          {t("editor.branding.font")}
        </span>
        <Select
          value={layer.content.font.key}
          onValueChange={(key) => {
            updateLayer(layer.id, { content: { font: { source: "bundled", key } } });
            commit();
          }}
        >
          <SelectTrigger
            aria-labelledby={`font-${layer.id}`}
            data-testid="text-layer-font"
            className="h-8 rounded-none border-0 border-b border-border px-0 shadow-none focus:ring-0 focus:border-foreground"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="rounded-none">
            {BUNDLED_FONTS.map((f) => (
              <SelectItem key={f.key} value={f.key} className="rounded-none">
                {f.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <PositionAndCurve layer={layer} faceDiameterMm={faceDiameterMm} />
    </div>
  );
}
