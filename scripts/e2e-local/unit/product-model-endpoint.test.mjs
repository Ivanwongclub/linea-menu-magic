import assert from "node:assert/strict";
import { test } from "node:test";
import { localProductModelRequestUrl, localSupabaseOrigin } from "../../../src/lib/productModelEndpoint.ts";

const storage = "http://127.0.0.1:54321";
const model = "/storage/v1/object/public/product-models/models/trim%20sample.glb?version=2";

test("public model downloads from the configured loopback origin use the editor origin", () => {
  assert.equal(localProductModelRequestUrl(storage + model, storage), model);
  assert.equal(localSupabaseOrigin("http://[::1]:54321"), "http://[::1]:54321");
});

test("hosted models, other ports, and other Supabase endpoints retain their original URLs", () => {
  const hosted = "https://example.supabase.co";
  const otherPort = "http://127.0.0.1:9999";
  const privateAsset = storage + "/storage/v1/object/sign/product-models/trim.glb";
  assert.equal(localProductModelRequestUrl(hosted + model, hosted), hosted + model);
  assert.equal(localProductModelRequestUrl(otherPort + model, storage), otherPort + model);
  assert.equal(localProductModelRequestUrl(privateAsset, storage), privateAsset);
  assert.equal(localProductModelRequestUrl("/models/trim.glb", storage), "/models/trim.glb");
});
