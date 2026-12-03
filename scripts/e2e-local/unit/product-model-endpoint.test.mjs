import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchLocalProductModel, localProductModelRequestUrl, localSupabaseOrigin } from "../../../src/lib/productModelEndpoint.ts";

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

test("local downloads assemble bounded ranges without changing the bytes", async (t) => {
  const span = 2 * 1024 * 1024;
  const payload = new Uint8Array(span + 3).fill(0xab);
  payload.set([1, 2, 3], span);
  const ranges = [];
  t.mock.method(globalThis, "fetch", async (_url, { headers }) => {
    ranges.push(headers.Range);
    const [, start, end] = headers.Range.match(/^bytes=(\d+)-(\d+)$/).map(Number);
    return new Response(payload.subarray(start, end + 1), {
      status: 206,
      headers: { "content-range": `bytes ${start}-${end}/${payload.length}`, etag: '"asset"' },
    });
  });
  const asset = await fetchLocalProductModel(model);
  assert.deepEqual(new Uint8Array(await asset.arrayBuffer()), payload);
  assert.deepEqual(ranges, [`bytes=0-${span - 1}`, `bytes=${span}-${span + 2}`]);
});

test("local downloads reject a truncated range", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    new Response("x", { status: 206, headers: { "content-range": "bytes 0-1/2" } }));
  await assert.rejects(fetchLocalProductModel(model), /ended before the requested bytes/);
});
