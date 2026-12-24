import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { displayChunk } from "../../../src/features/editor/lib/displayChunk.ts";

// The browser resolves this alias through Vite. Keep the real request and retry logic.
import { registerHooks } from "node:module";
const auth = registerHooks({
  resolve(name, context, next) {
    if (name !== "@/integrations/supabase/client") return next(name, context);
    return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(`
      export const publicConfig = {supabasePublishableKey:"test-public"};
      export const supabase = {auth:{getSession:async()=>({data:{session:{access_token:"test-only"}}})}};
    `) };
  }
});
test.after(() => auth.deregister());

const bytes = Uint8Array.of(0, 255, 124, 7);
const hash = createHash("sha256").update(bytes).digest("hex");

test("a transient chunk failure reloads only that chunk and preserves every byte", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(bytes));
  fetch.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }));
  const data = await displayChunk(hash, new AbortController().signal);
  assert.deepEqual(new Uint8Array(data), bytes);
  assert.equal(fetch.mock.callCount(), 2);
  for (const { arguments: [url, options] } of fetch.mock.calls) {
    assert.equal(url, "/display/" + hash + ".gz");
    assert.equal(options.cache, "no-store");
    assert.equal(options.headers.get("Authorization"), "Bearer test-only");
    assert.equal(options.headers.get("apikey"), "test-public");
  }
});

test("a stalled response body is bounded even after headers arrive", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(bytes));
  fetch.mock.mockImplementationOnce(async (_, {signal}) => ({
    ok: true, arrayBuffer: () => new Promise((_, reject) =>
      signal.addEventListener("abort", () => reject(signal.reason), {once:true})),
  }));
  assert.deepEqual(new Uint8Array(await displayChunk(hash, new AbortController().signal, 25)), bytes);
  assert.equal(fetch.mock.callCount(), 2);
});

test("corrupt geometry never reaches the decoder and retries stop", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response("corrupt"));
  await assert.rejects(displayChunk(hash, new AbortController().signal), /Checksum/);
  assert.equal(fetch.mock.callCount(), 3);
});

test("aborted requests, invalid identifiers and missing geometry do not retry", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null, {status:404}));
  await assert.rejects(displayChunk(hash, AbortSignal.abort()), {name:"AbortError"});
  await assert.rejects(displayChunk("../", new AbortController().signal), /Invalid chunk/);
  await assert.rejects(displayChunk(hash, new AbortController().signal), /404/);
  assert.equal(fetch.mock.callCount(), 1);
});
