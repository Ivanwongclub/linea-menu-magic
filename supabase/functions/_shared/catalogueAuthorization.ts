export interface CatalogueAuthClient {
  auth: {
    getUser(jwt: string): Promise<{
      data: { user: { id: string } | null };
      error: unknown;
    }>;
  };
  rpc(name: string, args: Record<string, string>): PromiseLike<{
    data: unknown;
    error: unknown;
  }>;
}

export type CatalogueAuthorization =
  | { ok: true; userId: string }
  | {
    ok: false;
    status: 401 | 403 | 503;
    reason: "unauthenticated" | "forbidden" | "authorization_unavailable";
  };

export type ImageGenerationRequest = { productId?: string; batchSize: number };

export type ImageGenerationRequestParse =
  | { ok: true; value: ImageGenerationRequest }
  | { ok: false; error: string };

export function parseImageGenerationRequest(
  value: unknown,
): ImageGenerationRequestParse {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "A JSON object is required" };
  }

  const body = value as Record<string, unknown>;
  const keys = Object.keys(body);
  if (
    keys.length === 0 ||
    keys.some((key) => key !== "productId" && key !== "batchSize")
  ) {
    return { ok: false, error: "Provide productId or batchSize" };
  }

  let productId: string | undefined;
  if (body.productId !== undefined) {
    if (
      typeof body.productId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
        .test(body.productId)
    ) {
      return { ok: false, error: "Invalid product ID" };
    }
    productId = body.productId;
  }

  const batchSize = body.batchSize ?? (productId ? 1 : undefined);
  if (
    typeof batchSize !== "number" || !Number.isInteger(batchSize) ||
    batchSize < 1 || batchSize > 20
  ) {
    return { ok: false, error: "Batch size must be an integer from 1 to 20" };
  }

  return { ok: true, value: { productId, batchSize } };
}

export function isEligibleImageTarget(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const product = value as Record<string, unknown>;
  return product.status === "active" &&
    product.is_public === true &&
    product.brand_id === null &&
    product.thumbnail_url === null &&
    Array.isArray(product.product_images) &&
    product.product_images.length === 0;
}

export async function authorizeCatalogueEditor(
  authorizationHeader: string | null,
  createUserClient: (jwt: string) => CatalogueAuthClient,
): Promise<CatalogueAuthorization> {
  const match = authorizationHeader?.match(/^Bearer\s+([^\s]+)$/i);
  if (!match) return { ok: false, status: 401, reason: "unauthenticated" };

  try {
    const client = createUserClient(match[1]);
    const { data, error } = await client.auth.getUser(match[1]);
    const userId = data.user?.id;
    if (error || !userId) {
      return { ok: false, status: 401, reason: "unauthenticated" };
    }

    const role = await client.rpc("user_is_catalogue_editor", {
      _user_id: userId,
    });
    if (role.error) {
      return { ok: false, status: 503, reason: "authorization_unavailable" };
    }
    if (role.data !== true) {
      return { ok: false, status: 403, reason: "forbidden" };
    }

    return { ok: true, userId };
  } catch {
    return { ok: false, status: 503, reason: "authorization_unavailable" };
  }
}
