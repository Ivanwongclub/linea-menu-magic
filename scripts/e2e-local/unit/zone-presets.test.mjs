import test from "node:test";
import assert from "node:assert/strict";
import { emptyRecipe, newZone, newTextLayer, withZoneDraft, zoneTextPreview } from "../../../src/features/editor/lib/recipe.ts";

const layers = [newTextLayer("a", 20, "WINC"), newTextLayer("b", 20, "B")];
const recipe = { ...emptyRecipe(), layers };
const draft = { ...newZone("zone", "Band", "plane"), reliefPreview: "emboss", textAction: { type: "deboss", id: "b" } };

test("preview and confirmation change only targeted type, preserving the original and omitting temporary action", () => {
  const original = structuredClone(recipe);
  const result = withZoneDraft(recipe, draft);
  assert.deepEqual(result.layers, zoneTextPreview(layers, draft));
  assert.equal(result.layers[1].relief.type, "deboss");
  assert.equal(result.layers[0], layers[0]);
  assert.deepEqual(recipe, original);
  assert.equal(result.zones[0].reliefPreview, "emboss");
  assert.ok(!("textAction" in result.zones[0]));
});

test("missing targets cannot silently commit half a preset", () => {
  assert.equal(withZoneDraft(recipe, { ...draft, textAction: { ...draft.textAction, id: "" } }), recipe);
  assert.equal(withZoneDraft(recipe, { ...draft, method: "paint" }), recipe);
});

import { snapPlanePosition, crossesPlane } from "../../../src/features/editor/lib/zones.ts";

test("snap within two percent along an offset axis without quantizing other positions", () => {
  for (const value of [-2, 0, 2]) {
    assert.equal(snapPlanePosition(-4, 4, value + 0.15), value);
    assert.equal(snapPlanePosition(-4, 4, value - 0.15), value);
  }
  assert.equal(snapPlanePosition(8, 12, 9.1), 9.1);
  assert.equal(snapPlanePosition(8, 12, 9.04, 0), 9.04);
  assert.equal(snapPlanePosition(8, 8, 0), 8);
});

test("a layer spanning the cut warns on each axis, contact alone is allowed", () => {
  const box = { min: { x: -1, y: 1, z: 3 }, max: { x: 1, y: 3, z: 5 } };
  for (const axis of ["x", "y", "z"]) {
    assert.ok(crossesPlane(box, { axis, at_mm: box.min[axis]+1 }));
    assert.ok(!crossesPlane(box, { axis, at_mm: box.max[axis] }));
  }
});
