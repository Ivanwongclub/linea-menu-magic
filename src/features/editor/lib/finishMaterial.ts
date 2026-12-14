import * as THREE from "three";
import type { PickerFinish } from "../hooks/useFinishOptions";
import type { LayerAppearance } from "./recipe";
import { applyShaderPatches, brushForSurface, clonePatched, type ShaderPatchOptions, type ZoneStyle } from "./shaderPatch.ts";
import { NON_METAL_ROUGHNESS } from "./renderSettings.ts";
import type { ColourGradient, GradientBounds, GradientPaint } from "./gradient.ts";

export type FinishMaterialInput = Pick<PickerFinish,
  "base_color_hex" | "hex_approx" | "metalness" | "roughness" | "anisotropy" |
  "clearcoat" | "clearcoat_roughness" | "two_tone" | "oxide_color_hex" | "surface"
>;

/**
 * One finish row → one material, for the part and for a layer alike
 * (Phase 6a R2). The database derives every appearance column (3b–3e for
 * plated rows, the coating table for painted ones), so this reads the row
 * rather than deriving anything: colour, metalness, roughness, anisotropy and
 * clearcoat, plus the two-tone and brushed shader patches through the one
 * composer (E1 §6 R7).
 */
export function finishMaterial(finish: FinishMaterialInput, zones: ZoneStyle[] | null = null, colourHex?: string | null): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({
    color: colourHex ?? finish.base_color_hex ?? finish.hex_approx ?? "#9a9a9a",
    metalness: finish.metalness,
    roughness: finish.roughness,
    anisotropy: finish.anisotropy,
    anisotropyRotation: 0,
    clearcoat: finish.clearcoat ?? 0,
    clearcoatRoughness: finish.clearcoat_roughness ?? 0,
  });
  applyShaderPatches(material, {
    twoTone: !!finish.two_tone,
    twoToneOxideHex: finish.oxide_color_hex,
    brush: brushForSurface(finish.surface?.code, finish.anisotropy),
    zones,
  });
  return material;
}

/** A non-metal product's colourway: a plain dielectric (Phase 3b). */
export function colourMaterial(hex: string | null | undefined, zones: ZoneStyle[] | null = null): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({ color: hex ?? "#9a9a9a", metalness: 0, roughness: NON_METAL_ROUGHNESS });
  applyShaderPatches(material, { zones });
  return material;
}

/**
 * What a zone renders as (Phase 6b R2): the finish's own appearance columns,
 * or a custom colour's matt enamel approximation. Null while nothing is
 * chosen — the zone then renders as the part, not as a guess.
 */
export function zoneStyleFor(appearance: LayerAppearance, finishById: Map<string, PickerFinish>, baseColourHex?: string, baseGradient?: ColourGradient): ZoneStyle | null {
  const hasMaterialOverride = appearance.roughness_override !== undefined || appearance.metalness_override !== undefined || appearance.ior_override !== undefined || appearance.clearcoat_override !== undefined || appearance.clearcoat_roughness_override !== undefined;
  const hasScalarOverride = appearance.opacity_override !== undefined || hasMaterialOverride;
  if (!appearance.finish_id && !appearance.custom && !appearance.colour_hex && !appearance.gradient && !hasScalarOverride) return { colorHex: "#FFFFFF", metalness: 0, roughness: 0, opacity: 1, preserveMaterial: true, preserveColour: true };
  const colourHex = appearance.colour_hex ?? baseColourHex;
  const paint = {
    ...(appearance.gradient ? { gradient: appearance.gradient } : {}),
    ...(baseGradient && !appearance.colour_hex && !appearance.gradient ? { preserveColour: true } : {}),
  };
  const sourceFinishId = appearance.source_finish_mode === appearance.mode ? appearance.source_finish_id : undefined;
  const finish = appearance.finish_id ? finishById.get(appearance.finish_id) : sourceFinishId ? finishById.get(sourceFinishId) : undefined;
  if (appearance.custom && !finish) {
    return { colorHex: colourHex ?? appearance.custom.hex, metalness: appearance.metalness_override ?? CUSTOM_PAINT.metalness, roughness: appearance.roughness_override ?? CUSTOM_PAINT.roughness, opacity: appearance.opacity_override ?? 1, ...(appearance.ior_override !== undefined ? { ior: appearance.ior_override } : {}), clearcoat: appearance.clearcoat_override ?? CUSTOM_PAINT.clearcoat, clearcoatRoughness: appearance.clearcoat_roughness_override ?? 0, ...paint };
  }
  if (!finish) return colourHex || appearance.gradient || baseGradient || hasScalarOverride ? { colorHex: colourHex ?? appearance.gradient?.from ?? "#FFFFFF", metalness: appearance.metalness_override ?? 0, roughness: appearance.roughness_override ?? 0, opacity: appearance.opacity_override ?? 1, ...(appearance.ior_override !== undefined ? { ior: appearance.ior_override } : {}), ...(appearance.clearcoat_override !== undefined ? { clearcoat: appearance.clearcoat_override } : {}), ...(appearance.clearcoat_roughness_override !== undefined ? { clearcoatRoughness: appearance.clearcoat_roughness_override } : {}), preserveMaterial: !hasMaterialOverride, preserveColour: !colourHex && !appearance.gradient && !baseGradient, ...paint } : null;
  return {
    colorHex: colourHex ?? appearance.custom?.hex ?? finish.base_color_hex ?? finish.hex_approx ?? "#9a9a9a",
    metalness: appearance.metalness_override ?? finish.metalness,
    roughness: appearance.roughness_override ?? finish.roughness,
    opacity: appearance.opacity_override ?? 1,
    ...(appearance.ior_override !== undefined ? { ior: appearance.ior_override } : {}),
    clearcoat: appearance.clearcoat_override ?? finish.clearcoat ?? 0,
    clearcoatRoughness: appearance.clearcoat_roughness_override ?? finish.clearcoat_roughness ?? 0,
    ...paint,
  };
}

/**
 * A custom colour (R3): a matt enamel approximation, because that is the
 * coating WIN-CYC would mix a Pantone into — the values are MATT_ENAMEL's
 * from the coating table, and the colour is the buyer's own approximation,
 * which is why it always carries "to be confirmed".
 */
export const CUSTOM_PAINT = { metalness: 0, roughness: 0.6, clearcoat: 0 } as const;

/** Apply one model-wide opacity multiplier without losing authored MTL alpha. */
export function applyModelOpacity(material: THREE.Material, opacity: number): void {
  const candidate = material as THREE.Material & { opacity?: number };
  if (typeof candidate.opacity !== "number") return;
  const original = material.userData.wincycModelOpacityOriginal as { opacity: number; transparent: boolean; depthWrite: boolean } | undefined;
  const baseline = original ?? { opacity: candidate.opacity, transparent: material.transparent, depthWrite: material.depthWrite };
  if (!original) material.userData.wincycModelOpacityOriginal = baseline;
  const nextOpacity = baseline.opacity * Math.max(0, Math.min(1, opacity));
  const nextTransparent = baseline.transparent || opacity < 1;
  const nextDepthWrite = opacity < 1 ? false : baseline.depthWrite;
  const programStateChanged = material.transparent !== nextTransparent;
  candidate.opacity = nextOpacity;
  material.transparent = nextTransparent;
  material.depthWrite = nextDepthWrite;
  if (programStateChanged) material.needsUpdate = true;
}

/** Own colour, same textures and physical/shader settings; never mutate a shared MTL. */
export function materialWithColour(source: THREE.MeshPhysicalMaterial, hex: string, overrideZones = true): THREE.MeshPhysicalMaterial {
  const material = clonePatched(source);
  material.color.set(hex);
  const patches = source.userData.shaderPatch as ShaderPatchOptions | undefined;
  if (patches) applyShaderPatches(material, { ...patches, gradient: undefined, zones: overrideZones ? patches.zones?.map(zone => ({ ...zone, colorHex: hex, gradient: undefined, preserveColour: false })) : patches.zones });
  return material;
}

/** Configure an owned material, keeping texture ownership and physical properties. */
export function applyMaterialGradient(material: THREE.MeshPhysicalMaterial, gradient: GradientPaint | undefined, bounds: GradientBounds): THREE.MeshPhysicalMaterial {
  const patches = material.userData.shaderPatch as ShaderPatchOptions | undefined;
  if (gradient) material.color.set("#FFFFFF");
  applyShaderPatches(material, { ...patches, gradient, gradientBounds: bounds });
  return material;
}

export function materialWithGradient(source: THREE.MeshPhysicalMaterial, gradient: GradientPaint, overrideZones = false): THREE.MeshPhysicalMaterial {
  const material = clonePatched(source);
  const patches = source.userData.shaderPatch as ShaderPatchOptions | undefined;
  if (overrideZones && patches?.zones) applyShaderPatches(material, { ...patches, zones: patches.zones.map(zone => ({ ...zone, gradient: undefined, preserveColour: true })) });
  return applyMaterialGradient(material, gradient, gradient.bounds);
}

export function customPaintMaterial(hex: string): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({
    color: hex,
    metalness: CUSTOM_PAINT.metalness,
    roughness: CUSTOM_PAINT.roughness,
    clearcoat: CUSTOM_PAINT.clearcoat,
  });
  applyShaderPatches(material, {});
  return material;
}

/** Apply a validated custom scalar to a layer-owned PBR material instance. */
export function applyRoughnessOverride(material: THREE.MeshPhysicalMaterial, roughness: number | undefined): THREE.MeshPhysicalMaterial {
  if (roughness !== undefined && Number.isFinite(roughness) && roughness >= 0 && roughness <= 1) material.roughness = roughness;
  return material;
}

/** Apply a validated custom scalar to a layer-owned PBR material instance. */
export function applyMetalnessOverride(material: THREE.MeshPhysicalMaterial, metalness: number | undefined): THREE.MeshPhysicalMaterial {
  if (metalness !== undefined && Number.isFinite(metalness) && metalness >= 0 && metalness <= 1) material.metalness = metalness;
  return material;
}

/** Apply a validated dielectric IOR to a layer-owned Three.js material. */
export function applyIorOverride(material: THREE.MeshPhysicalMaterial, ior: number | undefined): THREE.MeshPhysicalMaterial {
  if (ior !== undefined && Number.isFinite(ior) && ior >= 1 && ior <= 2.333) material.ior = ior;
  return material;
}

/** Apply validated layer clearcoat controls to an owned physical material. */
export function applyClearcoatOverrides(material: THREE.MeshPhysicalMaterial, clearcoat: number | undefined, roughness: number | undefined): THREE.MeshPhysicalMaterial {
  if (clearcoat !== undefined && Number.isFinite(clearcoat) && clearcoat >= 0 && clearcoat <= 1) material.clearcoat = clearcoat;
  if (roughness !== undefined && Number.isFinite(roughness) && roughness >= 0 && roughness <= 1) material.clearcoatRoughness = roughness;
  return material;
}
