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
