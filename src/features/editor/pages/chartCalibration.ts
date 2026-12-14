import { BASE_FAMILY, derivePlatedMaterial, linearToSrgbHex, METAL_F0, oxideLinear, physicalPlatedLinear } from "../../finishes/metalReflectance.ts";
import { hexToLinear, linearToHex } from "../lib/materials/colour.ts";
import { COPPER_RECIPE } from "../lib/materials/copperFixture.ts";
import { materialAssignmentSchema, type MaterialAssignment, type MaterialRecipe } from "../lib/materials/recipe.ts";
import { CALIBRATION_AXES } from "./calibrationAxes.ts";
import type { CalibrationFinish } from "./calibrationCatalogue.ts";

const PAINT_COATINGS: Record<string, { metalness: number; roughness: number; clearcoat: number; coatRoughness: number }> = {
  GLOSS_ENAMEL: { metalness: 0, roughness: 0.15, clearcoat: 1, coatRoughness: 0.1 },
  MATT_ENAMEL: { metalness: 0, roughness: 0.6, clearcoat: 0, coatRoughness: 0.15 },
  RUBBER: { metalness: 0, roughness: 0.85, clearcoat: 0, coatRoughness: 0.15 },
  PEARL: { metalness: 0, roughness: 0.3, clearcoat: 0, coatRoughness: 0.15 },
  EP: { metalness: 0, roughness: 0.3, clearcoat: 0, coatRoughness: 0.15 },
  GLITTER: { metalness: 0, roughness: 0.4, clearcoat: 0, coatRoughness: 0.15 },
  VELVET: { metalness: 0, roughness: 0.95, clearcoat: 0, coatRoughness: 0.15 },
  EPOXY: { metalness: 0, roughness: 0.053, clearcoat: 1, coatRoughness: 0.1 },
  CERAMIC: { metalness: 0, roughness: 0.2, clearcoat: 0, coatRoughness: 0.15 },
  METALLIC: { metalness: 0.6, roughness: 0.3, clearcoat: 0, coatRoughness: 0.15 },
  UNSPECIFIED: { metalness: 0, roughness: 0.3, clearcoat: 0, coatRoughness: 0.15 },
};

function familyF0(baseFamily: string): [number, number, number] {
  const family = BASE_FAMILY[baseFamily];
  if (!family) throw new Error(`No conductor F0 mapping for factory base family ${baseFamily}`);
  const f0 = [...METAL_F0[family.metal]] as [number, number, number];
  if (family.blend) {
    const other = METAL_F0[family.blend.toward];
    for (let channel = 0; channel < 3; channel += 1) f0[channel] += (other[channel] - f0[channel]) * family.blend.t;
  }
  return f0;
}

function platedRecipe(finish: CalibrationFinish): MaterialRecipe {
  const axes = CALIBRATION_AXES[finish.code];
  if (!axes.base_family) throw new Error(`Plated factory record ${finish.code} has no base family`);
  const f0 = familyF0(axes.base_family);
  const derived = derivePlatedMaterial({
    base_family: axes.base_family,
    surface: axes.surface ?? null,
    tone: axes.tone ?? null,
    effect: axes.effect ?? null,
    tint: axes.tint ?? null,
  });
  const hasOxideEffect = axes.effect === "OXIDE";
  const oxideColour = hasOxideEffect
    ? linearToSrgbHex(oxideLinear({
      base_family: axes.base_family,
      surface: axes.surface ?? null,
      tone: axes.tone ?? null,
      effect: axes.effect ?? null,
      tint: axes.tint ?? null,
    }))
    : null;
  const calibratedLinear = physicalPlatedLinear({
    base_family: axes.base_family,
    surface: axes.surface ?? null,
    tone: axes.tone ?? null,
    effect: axes.effect ?? null,
    tint: axes.tint ?? null,
  });
  // Re-express the existing plated calibration as a tint over its conductor F0.
  // The factory chart swatch remains a separate reference and is never used as F0.
  const tint = linearToHex([
    calibratedLinear[0] / Math.max(f0[0], 1e-8),
    calibratedLinear[1] / Math.max(f0[1], 1e-8),
    calibratedLinear[2] / Math.max(f0[2], 1e-8),
  ]);
  const brushMode = axes.surface === "CIRCLE_BRUSHED" ? "circular" : axes.surface === "BRUSHED" ? "linear" : "off";
  const isIridescent = axes.effect === "IRIDESCENT";
  const coating = axes.coating ? PAINT_COATINGS[axes.coating] : null;
  return {
    ...COPPER_RECIPE,
    baseColour: tint,
    conductorF0: f0,
    secondaryColour: derived.oxide_color_hex ?? oxideColour ?? finish.hex,
    metalness: 1,
    roughness: coating?.roughness === undefined ? derived.roughness : Math.max(derived.roughness, coating.roughness),
    anisotropy: derived.anisotropy,
    brushMode,
    brushAngle: 90,
    groovePitch: 0.08,
    grooveDepth: brushMode === "off" ? 0 : 0.002,
    oxideCoverage: hasOxideEffect ? 0.8 : derived.two_tone ? 0.2 : 0,
    patinaMask: hasOxideEffect ? "uniform" : "edge",
    clearcoat: coating?.clearcoat ?? derived.clearcoat,
    coatRoughness: (coating?.coatRoughness ?? derived.clearcoat_roughness) || 0.1,
    pearlAmount: isIridescent ? 0.15 : 0,
    pearlIor: 1.3,
    pearlThickness: 250,
    grainStrength: 0,
    seed: Number(finish.code.slice(-4)),
  };
}

function paintedRecipe(finish: CalibrationFinish): MaterialRecipe {
  const axes = CALIBRATION_AXES[finish.code];
  const coating = axes.coating ? PAINT_COATINGS[axes.coating] : PAINT_COATINGS.UNSPECIFIED;
  return {
    ...COPPER_RECIPE,
    baseColour: finish.hex,
    conductorF0: undefined,
    secondaryColour: finish.hex,
    metalness: coating.metalness,
    roughness: coating.roughness,
    anisotropy: 0,
    brushMode: "off",
    grooveDepth: 0,
    oxideCoverage: 0,
    clearcoat: coating.clearcoat,
    coatRoughness: coating.coatRoughness,
    pearlAmount: axes.coating === "PEARL" ? 0.15 : 0,
    pearlIor: 1.3,
    pearlThickness: 250,
    grainStrength: 0,
    seed: Number(finish.code.slice(-4)),
  };
}

export function calibrationStarter(finish: CalibrationFinish): MaterialAssignment {
  const axes = CALIBRATION_AXES[finish.code];
  const recipe = axes.base_family ? platedRecipe(finish) : paintedRecipe(finish);
  return materialAssignmentSchema.parse({ kind: "custom", sourceFinishCode: finish.code, recipe });
}

export function calibrationLimitations(finish: CalibrationFinish): string[] {
  const axes = CALIBRATION_AXES[finish.code];
  const limitations: string[] = [];
  if (axes.base_family && axes.coating) limitations.push("Combined plating and coating is an approximate single-layer BRDF; coating thickness and interface optics are not simulated");
  if (axes.effect === "OXIDE") limitations.push("Uses the shared procedural patina approximation; factory oxide distribution and coverage are unqualified");
  if (axes.pattern) limitations.push(`${axes.pattern} pattern is reference-only and is not simulated`);
  if (axes.process === "PAINT" && !axes.coating) limitations.push("Factory chart has no coating classification; using a neutral dielectric starting BRDF");
  if (axes.process === "PAINT" && /FLUORESCENCE/i.test(finish.name)) limitations.push("Fluorescence/emission is not supported by the current renderer");
  if (axes.effect && !["ENAMEL_DIP", "IRIDESCENT", "OXIDE"].includes(axes.effect) && !axes.coating && !axes.tone?.match(/^(ANTI|ANCIENT|DARK|DEEP)$/) && !["ANTI_BRASS", "ANTI_COPPER", "ANTI_SILVER", "BLACK_COPPER"].includes(axes.base_family ?? "")) {
    limitations.push(`${axes.effect} effect has no dedicated G1 pattern shader`);
  }
  if (axes.coating === "GLITTER" || axes.coating === "VELVET" || axes.coating === "METALLIC") {
    limitations.push(`${axes.coating.toLowerCase()} microstructure is represented by its base BRDF only`);
  }
  return limitations;
}
