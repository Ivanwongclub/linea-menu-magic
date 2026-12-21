// No references to the editor scene cross the worker boundary. The same
// backing store returns to the renderer for the next readback.
let canvas: OffscreenCanvas;
self.onmessage = async ({ data }: MessageEvent<ImageData>) => {
  try {
    canvas ??= new OffscreenCanvas(data.width, data.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw Error("No canvas");
    ctx.putImageData(data, 0, 0);
    const blob = await canvas.convertToBlob({ type: "image/png" });
    self.postMessage({ blob, data }, { transfer: [data.data.buffer] });
  } catch {
    self.postMessage({ data }, { transfer: [data.data.buffer] });
  }
};
export {};
