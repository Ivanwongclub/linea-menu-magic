export const PRODUCT_MODEL_PATH = "/storage/v1/object/public/product-models/";

export function localSupabaseOrigin(url: string | undefined) {
  if (!url || !URL.canParse(url)) return null;
  const endpoint = new URL(url);
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(endpoint.hostname);
  return loopback && (endpoint.protocol === "http:" || endpoint.protocol === "https:") ? endpoint.origin : null;
}

/** Route only public models from the configured local Supabase through Vite. */
export function localProductModelRequestUrl(url: string, supabaseUrl: string | undefined) {
  const origin = localSupabaseOrigin(supabaseUrl);
  if (!origin || !URL.canParse(url)) return url;
  const model = new URL(url);
  return model.origin === origin && model.pathname.startsWith(PRODUCT_MODEL_PATH)
    ? model.pathname + model.search
    : url;
}

const MODEL_CHUNK_BYTES = 2 * 1024 * 1024;

/** Smaller local responses keep large assets within embedded browser transport limits. */
export async function fetchLocalProductModel(url: string, signal?: AbortSignal): Promise<Blob> {
  const getRange = (start: number, end: number) => fetch(url, {
    signal,
    cache: "no-store",
    credentials: "omit",
    headers: { Range: `bytes=${start}-${end}` },
  });
  const first = await getRange(0, MODEL_CHUNK_BYTES - 1);
  if (!first.ok) throw new Error(`Couldn't load the model (${first.status})`);
  if (first.status === 200) return first.blob();

  const total = Number(first.headers.get("content-range")?.match(/^bytes 0-\d+\/(\d+)$/)?.[1]);
  if (!Number.isSafeInteger(total) || total <= 0) throw new Error("The model download is missing its total size.");
  const etag = first.headers.get("etag");
  const mimeType = first.headers.get("content-type") ?? "";
  const chunks: Blob[] = [];
  for (let start = 0; start < total; start += MODEL_CHUNK_BYTES) {
    const end = Math.min(start + MODEL_CHUNK_BYTES, total) - 1;
    const response = start === 0 ? first : await getRange(start, end);
    if (response.status !== 206 || response.headers.get("content-range") !== `bytes ${start}-${end}/${total}` ||
        (etag && response.headers.get("etag") !== etag)) {
      throw new Error("The model download changed or returned an invalid byte range.");
    }
    const chunk = await response.blob();
    if (chunk.size !== end - start + 1) throw new Error("The model download ended before the requested bytes arrived.");
    chunks.push(chunk);
  }
  return new Blob(chunks, { type: mimeType });
}
