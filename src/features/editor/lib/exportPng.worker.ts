// No references to the editor scene cross the worker boundary. The same
// backing store returns to the renderer for the next readback.
let canvas: OffscreenCanvas;
self.onmessage = async (event: MessageEvent<{ pixels: Uint8ClampedArray<ArrayBuffer>; y: number; size: number }>) => {
  const { pixels, y, size } = event.data;
  const data = new ImageData(pixels, size);
  try {
    canvas ??= new OffscreenCanvas(size, size);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw Error("No canvas");
    ctx.putImageData(data, 0, y);
    if (y + data.height < size) {
      self.postMessage({ partial: true, pixels }, { transfer: [data.data.buffer] });
      return;
    }
    const blob = await canvas.convertToBlob({ type: "image/png" });
    self.postMessage({ blob, pixels }, { transfer: [data.data.buffer] });
  } catch {
    self.postMessage({ pixels }, { transfer: [data.data.buffer] });
  }
};
export {};
