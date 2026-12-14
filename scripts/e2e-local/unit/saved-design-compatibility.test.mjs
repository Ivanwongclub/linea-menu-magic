import assert from "node:assert/strict";
import test from "node:test";
import { emptyRecipe, newTextLayer, normalizeRecipe } from "../../../src/features/editor/lib/recipe.ts";
import { useEditorStore } from "../../../src/features/editor/store/useEditorStore.ts";

test("renamed parts, custom colours, groups and mirrored layers survive a saved design round trip", () => {
  const store = () => useEditorStore.getState();
  const text = newTextLayer("left", 30, "WIN");
  text.opacity = 0.45;
  text.placement.centre_mm = { x: -8, y: 3 };
  const gradient = { from: "#110000", to: "#FF5555", angle: 30, midpoint: 0.5 };
  const saved = {
    ...emptyRecipe(), layers: [text], base_colour: { hex: "#112233", pantone: null },
    part_colours: { 1: "#AABBCC" }, colour_locks: ["part:1"], base_gradient: gradient,
    part_names: { 1: "Outer rim" },
    paint_groups: [{ id: "rim", name: "Rim", members: [{ kind: "part", id: "1" }], gradient }],
  };
  store().initialize(normalizeRecipe(saved), "trial");
  store().mirrorLayer("left");
  store().renamePart(1, "Edge");
  const restored = normalizeRecipe(JSON.parse(JSON.stringify(store().recipe)));
  assert.deepEqual(restored.base_colour, saved.base_colour);
  assert.equal(restored.base_colour_hex, "#112233");
  assert.deepEqual(restored.part_colours, saved.part_colours);
  assert.deepEqual(restored.base_gradient, gradient);
  assert.deepEqual(restored.paint_groups, saved.paint_groups);
  assert.deepEqual(restored.colour_locks, saved.colour_locks);
  assert.equal(restored.part_names[1], "Edge");
  assert.equal(restored.layers.length, 2);
  assert.deepEqual(restored.layers[1].placement.centre_mm, { x: 8, y: 3 });
  assert.equal(restored.layers[1].opacity, 0.45);
  assert.deepEqual(restored.layers[1].content, text.content);
});

test("clearing a whole-model tint also clears the saved custom colour", () => {
  const store = () => useEditorStore.getState();
  store().initialize(normalizeRecipe({ ...emptyRecipe(), base_colour: { hex: "#AABBCC", pantone: null } }), "trial");
  store().setBaseColourHex(null);
  const restored = normalizeRecipe(JSON.parse(JSON.stringify(store().recipe)));
  assert.equal(restored.base_colour, undefined);
  assert.equal(restored.base_colour_hex, undefined);
});

test("draft normalization preserves a bounded source version pointer for restoration after navigation", () => {
  assert.equal(normalizeRecipe({ ...emptyRecipe(), source_version_id: "version-uuid" }).source_version_id, "version-uuid");
  assert.equal(normalizeRecipe({ ...emptyRecipe(), source_version_id: "" }).source_version_id, undefined);
  assert.equal(normalizeRecipe({ ...emptyRecipe(), source_version_id: "x".repeat(81) }).source_version_id, undefined);
});
