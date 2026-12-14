import { materialRecipeSchema, type MaterialRecipe } from "../lib/materials/recipe.ts";

export const CALIBRATION_OXIDATION_LOOKS = [
  { id: "broadPatches", label: "Broad patches" },
  { id: "mediumMottling", label: "Medium mottling" },
  { id: "softIslands", label: "Experimental — rounded islands" },
  { id: "connectedFourier", label: "Experimental — connected narrow-band patina" },
  { id: "edgeAged", label: "Edge-aged" },
] as const;

export type CalibrationOxidationLook = (typeof CALIBRATION_OXIDATION_LOOKS)[number]["id"];

/** Generic Lab starting points; each updates the active recipe and remains adjustable in Advanced mode. */
export function applyCalibrationOxidationLook(recipe: MaterialRecipe, look: CalibrationOxidationLook): MaterialRecipe {
  const common = { ...recipe };
  delete common.patinaPatchContribution;
  delete common.patinaEdgeWidthMm;
  if (look === "broadPatches") {
    return materialRecipeSchema.parse({
      ...common,
      patinaMode: "softCoverage",
      patinaMask: "uniform",
      patinaFieldModel: "organic",
      patinaDetail: 0,
      patinaMorphology: 0,
      patinaMorphologyScale: 1,
      patinaBoundarySoftness: 0.1,
      patinaBoundaryRoughness: 0,
      patinaMaterialBlend: 0.5,
    });
  }
  if (look === "mediumMottling") {
    return materialRecipeSchema.parse({
      ...common,
      patinaMode: "softCoverage",
      patinaMask: "uniform",
      patinaFieldModel: "organic",
      patinaDetail: 0.25,
      patinaMorphology: 0.5,
      patinaMorphologyScale: 0.375,
      patinaBoundarySoftness: 0.3,
      patinaBoundaryRoughness: 0,
    });
  }
  if (look === "softIslands") {
    return materialRecipeSchema.parse({
      ...common,
      patinaMode: "softCoverage",
      patinaMask: "uniform",
      patinaFieldModel: "islands",
      patinaDetail: 0,
      patinaMorphology: 0.18,
      patinaMorphologyScale: 0.75,
      patinaBoundarySoftness: 0.16,
      patinaBoundaryRoughness: 0,
      patinaMaterialBlend: 0.5,
    });
  }
  if (look === "connectedFourier") {
    return materialRecipeSchema.parse({
      ...common,
      patinaMode: "softCoverage",
      patinaMask: "uniform",
      patinaFieldModel: "connected",
      patinaDetail: 0,
      patinaMorphology: 0,
      patinaMorphologyScale: 1,
      patinaBoundarySoftness: 0.08,
      patinaBoundaryRoughness: 0,
      patinaMaterialBlend: 0.5,
    });
  }
  return materialRecipeSchema.parse({
    ...common,
    patinaFieldModel: "organic",
    patinaMode: "linearBlend",
    patinaMask: "edge",
    patinaEdgeWidthMm: 0.5,
    patinaPatchContribution: 0,
  });
}

export function calibrationOxidationLookFor(recipe: MaterialRecipe): CalibrationOxidationLook | "custom" {
  for (const { id } of CALIBRATION_OXIDATION_LOOKS) {
    const candidate = applyCalibrationOxidationLook(recipe, id);
    const keys = ["patinaMode", "patinaMask", "patinaFieldModel", "patinaDetail", "patinaMorphology", "patinaMorphologyScale", "patinaBoundarySoftness", "patinaBoundaryRoughness", "patinaPatchContribution", "patinaEdgeWidthMm"] as const;
    if (keys.every(key => recipe[key] === candidate[key])) return id;
  }
  return "custom";
}
