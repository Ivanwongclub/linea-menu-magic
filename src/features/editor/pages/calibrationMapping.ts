import type { MaterialRecipe, NumericParameter } from "../lib/materials/recipe";
import type { PreviewGeometry } from "./calibrationGeometry";

export type CalibrationMapping = "planar" | "radial" | "cylinder" | "volume" | "fallback";

const PARAMETER_SUPPORT: Record<CalibrationMapping, ReadonlySet<NumericParameter>> = {
  planar: new Set(["tone", "metalness", "roughness", "anisotropy", "brushAngle", "groovePitch", "grooveDepth", "grainSize", "grainStrength", "microRoughness", "oxideCoverage", "patinaSpread", "patinaDetail", "patinaMorphology", "patinaMorphologyScale", "patinaBoundarySoftness", "patinaBoundaryRoughness", "patinaMaterialBlend", "patinaRoughness", "patinaReflectanceRetention", "patinaPatchContribution", "patinaPatternStrength", "clearcoat", "coatRoughness", "ior", "pearlAmount", "pearlIor", "pearlThickness", "seed"]),
  radial: new Set(["tone", "metalness", "roughness", "anisotropy", "brushAngle", "groovePitch", "grooveDepth", "grainSize", "grainStrength", "microRoughness", "oxideCoverage", "patinaSpread", "patinaDetail", "patinaMorphology", "patinaMorphologyScale", "patinaBoundarySoftness", "patinaBoundaryRoughness", "patinaMaterialBlend", "patinaRoughness", "patinaReflectanceRetention", "patinaPatchContribution", "patinaEdgeWidthMm", "patinaPatternStrength", "clearcoat", "coatRoughness", "ior", "pearlAmount", "pearlIor", "pearlThickness", "seed"]),
  cylinder: new Set(["tone", "metalness", "roughness", "anisotropy", "groovePitch", "grooveDepth", "grainSize", "grainStrength", "microRoughness", "oxideCoverage", "patinaSpread", "patinaDetail", "patinaMorphology", "patinaMorphologyScale", "patinaBoundarySoftness", "patinaBoundaryRoughness", "patinaMaterialBlend", "patinaRoughness", "patinaReflectanceRetention", "patinaPatchContribution", "patinaEdgeWidthMm", "patinaPatternStrength", "clearcoat", "coatRoughness", "ior", "pearlAmount", "pearlIor", "pearlThickness", "seed"]),
  volume: new Set(["tone", "metalness", "roughness", "anisotropy", "brushAngle", "groovePitch", "grooveDepth", "grainSize", "grainStrength", "microRoughness", "oxideCoverage", "patinaSpread", "patinaDetail", "patinaMorphology", "patinaMorphologyScale", "patinaBoundarySoftness", "patinaBoundaryRoughness", "patinaMaterialBlend", "patinaRoughness", "patinaReflectanceRetention", "patinaPatternStrength", "clearcoat", "coatRoughness", "ior", "pearlAmount", "pearlIor", "pearlThickness", "seed"]),
  fallback: new Set(["tone", "metalness", "roughness", "clearcoat", "coatRoughness", "ior", "pearlAmount", "pearlIor", "pearlThickness"]),
};

export function calibrationMappingForGeometry(geometry: PreviewGeometry): CalibrationMapping {
  switch (geometry) {
    case "disc": return "radial";
    case "plate":
    case "coupon": return "planar";
    case "cylinder": return "cylinder";
    case "sphere": return "volume";
    case "product": return "volume";
  }
}

export function supportsCalibrationParameter(parameter: NumericParameter, mapping: CalibrationMapping): boolean {
  return PARAMETER_SUPPORT[mapping].has(parameter);
}

/** Effective preview inputs. The caller-owned recipe is preserved across geometry switches. */
export function resolveCalibrationRecipe(recipe: MaterialRecipe, mapping: CalibrationMapping, effectivePitch = recipe.groovePitch): MaterialRecipe {
  switch (mapping) {
    case "planar": return recipe;
    case "radial": return recipe;
    case "cylinder": {
      const brushMode = recipe.brushMode === "linear" ? "linear" : "off";
      return { ...recipe, brushMode, brushAngle: 90, groovePitch: effectivePitch, anisotropy: brushMode === "linear" ? recipe.anisotropy : 0 };
    }
    case "volume": {
      const brushMode = recipe.brushMode === "circular" ? "off" : recipe.brushMode;
      return { ...recipe, brushMode, anisotropy: brushMode !== "off" ? recipe.anisotropy : 0, patinaMask: "uniform" };
    }
    case "fallback": return { ...recipe, brushMode: "off", anisotropy: 0, grooveDepth: 0, grainStrength: 0, microRoughness: 0, oxideCoverage: 0 };
  }
}
