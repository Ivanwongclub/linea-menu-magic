import test from "node:test";
import assert from "node:assert/strict";
import { dilateRows, waitForDraw } from "../../../src/features/editor/lib/exportRows.ts";

// P6 reference. The left and upper neighbours win ties on empty texels.
function reference(input, n) {
  const p = input.slice();
  for (const stride of [1, n]) {
    for (let a = 1; a < n - 1; a++) {
      for (let b = 1; b < n - 1; b++) {
        const i = stride === 1 ? a * n + b : b * n + a;
        if (!p[i]) continue;
        if (!p[i - stride]) p[i - stride] = p[i];
        if (!p[i + stride]) {
          p[i + stride] = p[i];
          b++;
        }
      }
    }
  }
  return p;
}

test("bounded readbacks match the full atlas including strip seams and outer borders", () => {
  const n = 64;
  for (const period of [2, 3, 7, 13, 65]) {
    const p = Uint32Array.from({ length: n * n }, (_, i) => i % period ? 0 : i + 1);
    const expected = reference(p, n);
    for (const rows of [1, 2, 8, 64]) {
      const actual = new Uint32Array(p.length);
      for (let y = 0; y < n; y += rows) {
        const first = Math.max(0, y - 1);
        const strip = p.slice(first * n, (y + rows + 1) * n);
        dilateRows(strip, n, first, n);
        actual.set(strip.subarray((y - first) * n, (y - first + rows) * n), y * n);
      }
      assert.deepEqual(actual, expected);
    }
  }
});

test("cancelling a pending GPU draw releases its fence without blocking the UI", async () => {
  const controller = new AbortController();
  let deleted = 0;
  const gl = {
    TIMEOUT_EXPIRED: 1, fenceSync: () => ({}), flush() {},
    clientWaitSync: () => 1, deleteSync: () => deleted++,
  };
  const draw = waitForDraw(gl, controller.signal);
  controller.abort();
  await assert.rejects(draw, { name: "AbortError" });
  assert.equal(deleted, 1);
});

test("worker round trips preserve halo capacity, including an offset view", async () => {
  const { pngEncoder } = await import("../../../src/features/editor/lib/exportPng.ts");
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  let terminated = 0;
  try {
    globalThis.OffscreenCanvas = class {};
    globalThis.ImageData = class {
      constructor(data, width) {
        this.data = data;
        this.width = width;
        this.height = data.length / width / 4;
      }
    };
    globalThis.Worker = class {
      postMessage(message, transfer) {
        const { pixels, size, y } = structuredClone(message, { transfer });
        const partial = y + pixels.length / (4 * size) < size;
        this.onmessage({ data: { pixels, partial, blob: partial ? undefined : new Blob(["png"]) } });
      }
      terminate() { terminated++; }
    };
    const encoder = pngEncoder();
    const size = 32, stride = size * 4;
    let buffer = new ArrayBuffer(stride * 10);
    try {
      for (let y = 0; y < size; y += 8) {
        const data = new ImageData(new Uint8ClampedArray(buffer, y ? stride : 0, 8 * stride), size);
        const response = await encoder.encode(data, y, size);
        assert.equal(buffer.byteLength, 0);
        buffer = response.data.data.buffer;
        assert.equal(buffer.byteLength, stride * 10);
        assert.equal(response.data.data.byteOffset, y ? stride : 0);
        assert.equal(Boolean(response.blob), y === 24);
      }
    } finally {
      encoder.dispose();
    }
    assert.equal(terminated, 1);
  } finally {
    for (const key of ["Worker", "ImageData", "OffscreenCanvas"]) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else delete globalThis[key];
    }
  }
});
