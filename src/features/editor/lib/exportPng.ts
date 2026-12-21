// Only one request is in flight. A cancelled worker can be terminated even
// while the browser is encoding a large PNG.
export function pngEncoder(signal?: AbortSignal) {
  let worker: Worker | undefined;
  if (typeof OffscreenCanvas !== "undefined" && typeof Worker !== "undefined") {
    try {
      worker = new Worker(new URL("./exportPng.worker.ts", import.meta.url), { type: "module" });
    } catch {
      // Some embedded browsers allow a canvas but block worker creation.
    }
  }
  function dispose() {
    worker?.terminate();
    worker = undefined;
  }
  async function encode(data: ImageData): Promise<{ blob: Blob; data: ImageData }> {
    signal?.throwIfAborted();
    if (worker) {
      const thread = worker;
      let cancel: () => void;
      const result = await new Promise<{ blob?: Blob; data: ImageData }>((resolve, reject) => {
        cancel = () => {
          dispose();
          reject(signal?.reason);
        };
        thread.onmessage = (event) => resolve(event.data);
        thread.onerror = () => reject(Error("Texture worker failed"));
        thread.onmessageerror = () => reject(Error("Texture transfer failed"));
        signal?.addEventListener("abort", cancel, { once: true });
        thread.postMessage(data, [data.data.buffer]);
      }).finally(() => {
        signal?.removeEventListener("abort", cancel);
        thread.onmessage = thread.onerror = thread.onmessageerror = null;
      });
      if (result.blob) return { blob: result.blob, data: result.data };
      dispose();
      data = result.data;
    }
    const canvas = document.createElement("canvas");
    canvas.width = data.width;
    canvas.height = data.height;
    try {
      const ctx = canvas.getContext("2d");
      if (!ctx) throw Error("Cannot allocate texture canvas");
      ctx.putImageData(data, 0, 0);
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (value) => (value ? resolve(value) : reject(Error("Texture encoding failed"))),
          "image/png",
        ),
      );
      return { blob, data };
    } finally {
      canvas.width = canvas.height = 0;
    }
  }
  return { encode, dispose };
}
