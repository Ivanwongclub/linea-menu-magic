// Read one halo row on each internal edge. Horizontal dilation must finish
// before the vertical pass. A filled texel never propagates a second time.
export function dilateRows(pixels: Uint32Array, width: number, first: number, size: number) {
  const rows = pixels.length / width;
  const start = first === 0 ? 1 : 0;
  const end = first + rows === size ? rows - 1 : rows;
  for (let y = start; y < end; y++) {
    const limit = (y + 1) * width - 1;
    for (let i = y * width + 1; i < limit; i++) {
      const value = pixels[i];
      if (!value) continue;
      if (!pixels[i - 1]) pixels[i - 1] = value;
      if (!pixels[i + 1]) pixels[++i] = value;
    }
  }
  // Row-major traversal keeps adjacent rows in cache. Mark only pixels
  // copied downward, so they cannot become sources on the next row.
  const skip = new Uint8Array(width);
  for (let y = start; y < end; y++) {
    for (let x = 1, i = y * width + 1; x < width - 1; x++, i++) {
      if (skip[x]) {
        skip[x] = 0;
        continue;
      }
      const value = pixels[i];
      if (!value) continue;
      if (y && !pixels[i - width]) pixels[i - width] = value;
      if (y + 1 < rows && !pixels[i + width]) {
        pixels[i + width] = value;
        skip[x] = 1;
      }
    }
  }
}

// Waiting on readPixels directly can freeze input for an entire 8K draw.
export async function waitForDraw(gl: WebGLRenderingContext | WebGL2RenderingContext, signal?: AbortSignal) {
  if (!signal || !("fenceSync" in gl)) return;
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) return;
  try {
    gl.flush();
    while (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) {
      signal.throwIfAborted();
      await new Promise<void>((resolve) => setTimeout(resolve, 8));
    }
    signal.throwIfAborted();
  } finally {
    gl.deleteSync(fence);
  }
}

// Some atlases begin with millions of transparent pixels. Avoid a JS
// callback per byte. OR preserves every bit, even alpha-only texels.
export function hasAtlasPixels(pixels: Uint32Array) {
  let i = 0;
  for (; i + 7 < pixels.length; i += 8) {
    if (pixels[i] | pixels[i + 1] | pixels[i + 2] | pixels[i + 3] |
        pixels[i + 4] | pixels[i + 5] | pixels[i + 6] | pixels[i + 7]) return true;
  }
  for (; i < pixels.length; i++) if (pixels[i]) return true;
  return false;
}
