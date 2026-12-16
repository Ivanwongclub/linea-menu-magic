import { ZonePresets } from "../branding/ZonePresets";
import { useI18n } from "@/features/i18n/I18nProvider";
import { useEditorStore } from "../../store/useEditorStore";
import type { Zone } from "../../lib/recipe";
import { AppearanceControl } from "./AppearanceControl";
import { ZoneRegionControls } from "./ZoneRegionControls";
import { ScopedMaterialOverrides } from "./ScopedMaterialOverrides";

export function ZoneProperties({ zone }: { zone: Zone }) {
  const { t } = useI18n();
  return <div className="space-y-3" data-testid="zone-properties" data-zone-id={zone.id} data-method={zone.method}>
    <ZonePresets zone={zone} />
    <ZoneRegionControls zone={zone} prefix="zone" />
    <AppearanceControl ownerId={zone.id} appearance={zone.appearance} modes={["plated", "paint"]} label={t("editor.zones.appearance")} onChange={patch => { const state = useEditorStore.getState(); state.updateZone(zone.id, { appearance: { ...zone.appearance, ...patch } }); state.commit(); }} />
    <ScopedMaterialOverrides id={`zone-${zone.id}`} appearance={zone.appearance} onChange={appearance => { useEditorStore.getState().updateZone(zone.id, { appearance }); }} />
  </div>;
}
