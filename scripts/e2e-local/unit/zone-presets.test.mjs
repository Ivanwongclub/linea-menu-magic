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
