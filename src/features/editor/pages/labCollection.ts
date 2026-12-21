import type { MaterialRecipe } from "../lib/materials/recipe.ts";
import { WINC_FINISHES, wincFinishAssignment } from "./wincRecipes.ts";
import { parseWincCalibrationProfiles, parseWincCalibrationStandardTones, serializeWincCalibrationProfiles } from "./calibrationRecipeProfiles.ts";

export type LabEntry = { recipe: MaterialRecipe; standardTone: number };
export type LabSet = Record<string, LabEntry>;

export function readSet(raw: string | null, defaults: LabSet, strict = false): LabSet {
  const recipes = parseWincCalibrationProfiles(raw);
  const tones = parseWincCalibrationStandardTones(raw);
  const result: LabSet = {};
  for (const finish of WINC_FINISHES) {
    const id = finish.id;
    const next = recipes[id];
    const start = wincFinishAssignment(finish).recipe;
    if (!next || JSON.stringify(next.conductorF0) !== JSON.stringify(start.conductorF0)) {
      if (strict) throw Error("Invalid profile: " + finish.name);
      result[id] = defaults[id];
      continue;
    }
    result[id] = {
      recipe: { ...next, smoothingAngle: next.smoothingAngle ?? defaults[id].recipe.smoothingAngle },
      standardTone: tones[id] ?? next.tone,
    };
  }
  return result;
}

export function writeSet(set: LabSet) {
  const recipes: Record<string, MaterialRecipe> = {};
  const tones: Record<string, number> = {};
  for (const {id} of WINC_FINISHES) {
    if (!set[id]) continue;
    recipes[id] = set[id].recipe;
    tones[id] = set[id].standardTone;
  }
  return serializeWincCalibrationProfiles(recipes, tones);
}
