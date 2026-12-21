import test from "node:test";
import assert from "node:assert/strict";
import { readSet, writeSet } from "../../../src/features/editor/pages/labCollection.ts";
import { WINC_FINISHES, wincFinishAssignment } from "../../../src/features/editor/pages/wincRecipes.ts";

const defaults = Object.fromEntries(WINC_FINISHES.map(finish => {
  const recipe = { ...wincFinishAssignment(finish).recipe, smoothingAngle: 25 };
  return [finish.id, { recipe, standardTone: recipe.tone }];
}));
const id = WINC_FINISHES[3].id;

test("Lab set preserves advanced settings, explicit smoothing off and saved tone", () => {
  const set = structuredClone(defaults);
  set[id].recipe.metalness = 0.83;
  set[id].recipe.smoothingAngle = 0;
  set[id].standardTone = -0.4;
  const raw = writeSet(set);
  const loaded = readSet(raw, defaults, true);
  assert.equal(loaded[id].recipe.metalness, 0.83);
  assert.equal(loaded[id].recipe.smoothingAngle, 0);
  assert.equal(loaded[id].standardTone, -0.4);
  assert.equal(writeSet(loaded), raw);
});

test("Sparse browser saves use defaults for missing profiles and legacy smoothing", () => {
  const entry = structuredClone(defaults[id]);
  delete entry.recipe.smoothingAngle;
  const raw = writeSet({ [id]: entry });
  assert.equal(readSet(raw, defaults)[id].recipe.smoothingAngle, 25);
  assert.throws(() => readSet(raw, defaults, true));
});

test("Full import rejects corrupted recipes or a changed conductor identity", () => {
  for (const change of [{ roughness: -1 }, { conductorF0: [0,0,0] }]) {
    const raw = JSON.parse(writeSet(defaults));
    Object.assign(raw.finishes[id].recipe, change);
    assert.throws(() => readSet(JSON.stringify(raw), defaults, true));
  }
});
