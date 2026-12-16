import { Vector2, type BufferGeometry } from "three";
import profiles from "../../../../../docs/project/WINC-10.json";
import { resolveCalibrationRecipe } from "../../pages/calibrationMapping";
import { compileMaterial } from "./compileMaterial";
import { productRelief } from "./productRelief";
import { materialRecipeSchema } from "./recipe";

// One common crease threshold keeps the surface continuous when switching finishes.
export const ARTWORK_ANGLE = 25;
export function approvedRecipe(name: string) {
  const entry = profiles.finishes[name as keyof typeof profiles.finishes];
  return materialRecipeSchema.parse({...entry.recipe,smoothingAngle:ARTWORK_ANGLE});
}

export const finishNames = Object.keys(profiles.finishes);
export interface FinishPreview { url: string; name: string; part: number }

/** The caller retains ownership of the shared relief texture. Use only the selected part to avoid projecting
 * neighbouring objects onto the metal's recess map. */
export function compilePreviewFinish(name: string, relief: ReturnType<typeof productRelief>) {
  const recipe = approvedRecipe(name);
  return compileMaterial(resolveCalibrationRecipe(recipe, "volume"), {
    centreMm: new Vector2(), halfSizeMm: new Vector2(1, 1),
  }, "volume", relief);
}

/** For one-shot previews, dispose both the material and its relief together. */
export function previewMetal(name: string, parts: BufferGeometry[], extent: number) {
  const relief = productRelief(parts, extent);
  try {
    const material = compilePreviewFinish(name, relief);
    return { material, dispose() { material.dispose(); relief.texture.dispose(); } };
  } catch (error) {
    relief.texture.dispose();
    throw error;
  }
}
