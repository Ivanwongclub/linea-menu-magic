import { test } from "node:test";
import assert from "node:assert/strict";
import { applyCalibrationOxidationLook, calibrationOxidationLookFor } from "../../../src/features/editor/pages/calibrationOxidationLook.ts";
import { materialRecipeSchema } from "../../../src/features/editor/lib/materials/recipe.ts";
import { WINC_FINISHES, wincFinishAssignment } from "../../../src/features/editor/pages/wincRecipes.ts";

function recipeFor(id) {
  const finish = WINC_FINISHES.find(item => item.id === id);
  assert.ok(finish, `Missing WINC recipe ${id}`);
  return wincFinishAssignment(finish).recipe;
}

test("quick oxidation looks change only oxidation controls and preserve WINC material identity inputs", () => {
  const start = recipeFor("WINC-ANTIQUE-BRASS");
  const fixed = ["baseColour", "conductorF0", "secondaryColour", "tone", "metalness", "roughness", "anisotropy", "brushMode", "brushAngle", "groovePitch", "grooveDepth", "oxideCoverage", "seed"];
  const variants = ["broadPatches", "mediumMottling", "softIslands", "connectedFourier", "edgeAged"];
  const results = variants.map(look => {
    const changed = applyCalibrationOxidationLook(start, look);
    assert.deepEqual(materialRecipeSchema.parse(changed), changed);
    for (const key of fixed) assert.deepEqual(changed[key], start[key], `${look} must preserve ${key}`);
    assert.equal(calibrationOxidationLookFor(changed), look);
    return changed;
  });
  assert.equal(results[0].patinaDetail, 0);
  assert.equal(results[1].patinaDetail, 0.25);
  assert.equal(results[1].patinaMorphology, 0.5);
  assert.equal(results[1].patinaMorphologyScale, 0.375);
  assert.equal(results[2].patinaFieldModel, "islands");
  assert.equal(results[2].patinaMorphology, 0.18);
  assert.equal(results[3].patinaFieldModel, "connected");
  assert.equal(results[3].patinaDetail, 0);
  assert.equal(results[3].patinaMorphology, 0);
  assert.equal(results[4].patinaMask, "edge");
  assert.equal(results[4].patinaPatchContribution, 0);
  assert.deepEqual(results[0], start, "Broad patches should preserve the WINC starting recipe");
  assert.notDeepEqual(results[0], results[1]);
  assert.notDeepEqual(results[1], results[2]);
  assert.notDeepEqual(results[2], results[3]);
});

test("custom oxidation edits remain identified as custom rather than a quick look", () => {
  const start = recipeFor("WINC-ANTIQUE-COPPER");
  const changed = { ...start, patinaDetail: 0.21 };
  assert.equal(calibrationOxidationLookFor(changed), "custom");
});
