import { test } from "node:test";
import assert from "node:assert/strict";
import { materialRecipeSchema, MATERIAL_PARAMETERS } from "../../../src/features/editor/lib/materials/recipe.ts";
import { calibrationToneChoices } from "../../../src/features/editor/pages/calibrationTone.ts";
import { parseWincCalibrationProfiles, parseWincCalibrationStandardTones, serializeWincCalibrationProfiles } from "../../../src/features/editor/pages/calibrationRecipeProfiles.ts";
import { WINC_FINISHES, wincFinishAssignment } from "../../../src/features/editor/pages/wincRecipes.ts";

test("Tone extends to -2 without changing owner-start values or its upper bound", () => {
  assert.equal(MATERIAL_PARAMETERS.tone.min, -2);
  assert.equal(MATERIAL_PARAMETERS.tone.max, 1);
  const ownerRecipe = wincFinishAssignment(WINC_FINISHES.find(finish => finish.id === "WINC-ANTIQUE-COPPER")).recipe;
  assert.equal(ownerRecipe.tone, 0);
  assert.equal(materialRecipeSchema.parse({ ...ownerRecipe, tone: -2 }).tone, -2);
  assert.equal(materialRecipeSchema.parse({ ...ownerRecipe, tone: -1.25 }).tone, -1.25);
  assert.throws(() => materialRecipeSchema.parse({ ...ownerRecipe, tone: -2.01 }));
  assert.throws(() => materialRecipeSchema.parse({ ...ownerRecipe, tone: 1.01 }));
});

test("Simple tone choices clamp to the extended shared bounds", () => {
  assert.deepEqual(calibrationToneChoices(-2), { lighter: -1.95, standard: -2, darker: -2 });
  assert.deepEqual(calibrationToneChoices(-1.25), { lighter: -1.2, standard: -1.25, darker: -1.3 });
  assert.deepEqual(calibrationToneChoices(1), { lighter: 1, standard: 1, darker: 0.95 });
});

test("profile recipe and saved standard accept and round-trip tone -1.25", () => {
  const finishId = "WINC-ANTIQUE-COPPER";
  const recipe = materialRecipeSchema.parse({ ...wincFinishAssignment(WINC_FINISHES.find(finish => finish.id === finishId)).recipe, tone: -1.25 });
  const serialized = serializeWincCalibrationProfiles({ [finishId]: recipe }, { [finishId]: -1.25 });
  assert.equal(parseWincCalibrationProfiles(serialized)[finishId].tone, -1.25);
  assert.equal(parseWincCalibrationStandardTones(serialized)[finishId], -1.25);
  assert.deepEqual(parseWincCalibrationStandardTones(JSON.stringify({ version: 1, finishes: { [finishId]: { recipe, standardTone: -2.01 } } })), {});
});
