import { useEffect, useMemo } from "react";
import type * as THREE from "three";
import { applyClearcoatOverrides, applyIorOverride, applyMetalnessOverride, applyRoughnessOverride, customPaintMaterial, finishMaterial } from "../lib/finishMaterial.ts";
import { layerAppearance, type Layer, type LayerAppearance } from "../lib/recipe.ts";
import type { PickerFinish } from "./useFinishOptions";

/**
 * The material each layer renders in (Phase 6a R2): the part's own material
 * for `part` (null here — `BrandingMeshes` falls back to it), the chosen
 * finish's for `plated`, `paint` and `printed`, and a matt enamel
 * approximation for a custom colour.
 *
 * Keyed by what the appearance actually is, so two layers in the same black
 * enamel share one material and a drag rebuilds nothing.
 */
export function appearanceKey(appearance: LayerAppearance): string | null {
  if (appearance.mode === "part") return null;
  const hasMaterialOverride = !!appearance.custom || !!appearance.colour_hex || appearance.roughness_override !== undefined || appearance.metalness_override !== undefined || appearance.ior_override !== undefined || appearance.clearcoat_override !== undefined || appearance.clearcoat_roughness_override !== undefined;
  const sourcedFinish = !appearance.finish_id && hasMaterialOverride && appearance.source_finish_mode === appearance.mode
    ? appearance.source_finish_id
    : undefined;
  const finishId = appearance.finish_id ?? sourcedFinish;
  const baseKey = finishId
    ? `${appearance.mode === "plated" ? "plated" : "paint"}:${finishId}`
    : appearance.custom ? `custom:${appearance.custom.hex}` : null;
  if (!baseKey) return null;
  return appearance.roughness_override === undefined && appearance.metalness_override === undefined && appearance.ior_override === undefined && appearance.clearcoat_override === undefined && appearance.clearcoat_roughness_override === undefined
    ? baseKey
    : `${baseKey}:roughness:${appearance.roughness_override ?? "source"}:metalness:${appearance.metalness_override ?? "source"}:ior:${appearance.ior_override ?? "source"}:clearcoat:${appearance.clearcoat_override ?? "source"}:clearcoatRoughness:${appearance.clearcoat_roughness_override ?? "source"}`;
}

export function useLayerMaterials(layers: Layer[], finishes: PickerFinish[] | undefined): Record<string, THREE.MeshPhysicalMaterial> {
  const byId = useMemo(() => new Map((finishes ?? []).map((f) => [f.id, f])), [finishes]);

  const built = useMemo(() => {
    const materials = new Map<string, THREE.MeshPhysicalMaterial>();
    for (const layer of layers) {
      const appearance = layerAppearance(layer);
      const key = appearanceKey(appearance);
      if (!key || materials.has(key)) continue;
      const hasMaterialOverride = !!appearance.custom || !!appearance.colour_hex || appearance.roughness_override !== undefined || appearance.metalness_override !== undefined || appearance.ior_override !== undefined || appearance.clearcoat_override !== undefined || appearance.clearcoat_roughness_override !== undefined;
      const sourceId = !appearance.finish_id && hasMaterialOverride && appearance.source_finish_mode === appearance.mode ? appearance.source_finish_id : undefined;
      const finish = byId.get(appearance.finish_id ?? sourceId ?? "");
      if (finish) {
        const material = applyClearcoatOverrides(applyIorOverride(applyMetalnessOverride(applyRoughnessOverride(finishMaterial(finish), appearance.roughness_override), appearance.metalness_override), appearance.ior_override), appearance.clearcoat_override, appearance.clearcoat_roughness_override);
        materials.set(key, material);
        continue;
      }
      if (appearance.custom) {
        const material = applyClearcoatOverrides(applyIorOverride(applyMetalnessOverride(applyRoughnessOverride(customPaintMaterial(appearance.custom.hex), appearance.roughness_override), appearance.metalness_override), appearance.ior_override), appearance.clearcoat_override, appearance.clearcoat_roughness_override);
        materials.set(key, material);
      }
      // A finish the catalogue no longer offers renders as the part until the
      // buyer picks again — never as a guessed colour.
    }
    return materials;
  }, [layers, byId]);

  useEffect(() => {
    return () => {
      for (const material of built.values()) material.dispose();
    };
  }, [built]);

  return useMemo(() => {
    const perLayer: Record<string, THREE.MeshPhysicalMaterial> = {};
    for (const layer of layers) {
      const key = appearanceKey(layerAppearance(layer));
      const material = key ? built.get(key) : undefined;
      if (material) perLayer[layer.id] = material;
    }
    return perLayer;
  }, [layers, built]);
}
