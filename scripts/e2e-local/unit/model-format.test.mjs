import assert from "node:assert/strict";
import test from "node:test";
import { exportFormatForSource, modelFormatFromName } from "../../../src/features/editor/lib/modelFormat.ts";

test("loaded local model determines the matching export format", () => {
  for (const [name, expected] of [["sample.obj", "obj"], ["sample.STL", "stl"], ["sample.glb", "glb"]]) {
    assert.equal(exportFormatForSource(name, "glb", "stored.obj"), expected);
  }
});

test("the selected product model format determines export before the primary path fallback", () => {
  assert.equal(exportFormatForSource(null, "stl", "primary.obj"), "stl");
  assert.equal(exportFormatForSource(undefined, null, "models/product/model.GLB?download=1"), "glb");
  assert.equal(modelFormatFromName("models/product/revision.obj.zip"), "obj");
  assert.equal(exportFormatForSource(null, null, "models/product/revision.obj.zip"), "obj");
});

test("unsupported or missing source formats do not offer a mismatched export", () => {
  assert.equal(modelFormatFromName("model.mtl"), null);
  assert.equal(exportFormatForSource("model.mtl", null, null), null);
});
