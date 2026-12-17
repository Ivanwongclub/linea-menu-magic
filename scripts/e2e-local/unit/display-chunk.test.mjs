import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { displayChunk } from "../../../src/features/editor/lib/displayChunk.ts";

const bytes = Uint8Array.of(0, 255, 124, 7);
const hash = createHash("sha256").update(bytes).digest("hex");

test("a transient chunk failure reloads only that chunk and preserves every byte", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(bytes));
  fetch.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }));
  const data = await displayChunk(hash, new AbortController().signal);
  assert.deepEqual(new Uint8Array(data), bytes);
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(fetch.mock.calls[1].arguments[1].cache, "reload");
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
