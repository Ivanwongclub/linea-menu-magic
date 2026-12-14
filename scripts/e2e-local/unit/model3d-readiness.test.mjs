import assert from "node:assert/strict";
import test from "node:test";
import { canPreview3D, editorUrlForProduct, is3DReady, model3DState } from "../../../src/features/products/utils/model3d.ts";

test("catalogue and product-detail 3D entry share confirmed-model readiness", () => {
  assert.equal(model3DState(null), "none");
  assert.equal(model3DState({ model_url: "https://example.test/legacy.obj" }), "none", "a legacy URL does not imply confirmed units");
  assert.equal(model3DState({ model_storage_path: "models/button.obj", model_scale_status: "unconfirmed" }), "unconfirmed");
  assert.equal(is3DReady({ model_storage_path: "models/button.obj", model_scale_status: "unconfirmed" }), false);
  assert.equal(model3DState({ model_storage_path: "models/button.obj", model_scale_status: "confirmed" }), "ready");
  assert.equal(is3DReady({ model_storage_path: "models/button.obj", model_scale_status: "confirmed" }), true);
});

test("product-to-editor route preserves the product identity", () => {
  assert.equal(editorUrlForProduct("shank button / 20"), "/designer-studio/editor/new?product=shank%20button%20%2F%2020");
});

test("view-only preview availability is distinct from confirmed editor readiness", () => {
  assert.equal(canPreview3D(null), false);
  assert.equal(canPreview3D({ model_storage_path: "models/current.glb", model_scale_status: "unconfirmed" }), true);
  assert.equal(is3DReady({ model_storage_path: "models/current.glb", model_scale_status: "unconfirmed" }), false);
  assert.equal(canPreview3D({ model_url: "https://example.test/legacy.obj" }), true, "legacy URLs remain in the detail-page fallback");
  assert.equal(is3DReady({ model_url: "https://example.test/legacy.obj" }), false, "legacy URLs do not imply confirmed scale");
});
