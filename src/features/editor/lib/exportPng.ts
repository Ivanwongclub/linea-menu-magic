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
  let canvas: HTMLCanvasElement | undefined;
  function dispose() {
    worker?.terminate();
    worker = undefined;
    if (canvas) canvas.width = canvas.height = 0;
    canvas = undefined;
  }
  async function encode(data: ImageData, y: number, size: number): Promise<{ blob?: Blob; data: ImageData }> {
    signal?.throwIfAborted();
    if (worker) {
      const thread = worker;
      let cancel: () => void;
      const result = await new Promise<{ partial?: boolean; blob?: Blob; data: ImageData }>((resolve, reject) => {
        cancel = () => {
          dispose();
          reject(signal?.reason);
        };
        thread.onmessage = ({ data: reply }) => resolve({ ...reply, data: new ImageData(reply.pixels, size) });
        thread.onerror = () => reject(Error("Texture worker failed"));
        thread.onmessageerror = () => reject(Error("Texture transfer failed"));
        signal?.addEventListener("abort", cancel, { once: true });
        // ImageData serialization can trim the halo rows. Transfer the typed
        // view and its entire backing store, including the next strip’s capacity.
        thread.postMessage({ pixels: data.data, y, size }, [data.data.buffer]);
      }).finally(() => {
        signal?.removeEventListener("abort", cancel);
        thread.onmessage = thread.onerror = thread.onmessageerror = null;
      });
      if (result.blob || result.partial) return result;
      if (y) throw Error("Texture worker lost the partial map");
      dispose();
      data = result.data;
    }
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Cannot allocate texture canvas");
    ctx.putImageData(data, 0, y);
    if (y + data.height < size) {
      // Without a worker the synchronous canvas copy does not yield to input.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      signal?.throwIfAborted();
      return { data };
    }
    const target = canvas;
    const blob = await new Promise<Blob>((resolve, reject) =>
      target.toBlob(
        (value) => (value ? resolve(value) : reject(Error("Texture encoding failed"))),
        "image/png",
      ),
    );
    return { blob, data };
  }
  return { encode, dispose };
}
