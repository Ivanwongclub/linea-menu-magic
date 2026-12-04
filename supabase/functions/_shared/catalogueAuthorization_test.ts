import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  authorizeCatalogueEditor,
  type CatalogueAuthClient,
  isEligibleImageTarget,
  parseImageGenerationRequest,
} from "./catalogueAuthorization.ts";
import { decodeGeneratedImageDataUrl } from "./generatedImage.ts";

function clientFor({
  userId = "user-1",
  editor = true,
  authError = null,
  roleError = null,
}: {
  userId?: string | null;
  editor?: boolean;
  authError?: unknown;
  roleError?: unknown;
} = {}) {
  let roleCheckCount = 0;
  let verifiedToken = "";
  const client: CatalogueAuthClient = {
    auth: {
      getUser: async (jwt) => {
        verifiedToken = jwt;
        return {
          data: { user: userId ? { id: userId } : null },
          error: authError,
        };
      },
    },
    rpc: async (name, args) => {
      roleCheckCount++;
      assertEquals(name, "user_is_catalogue_editor");
      assertEquals(args._user_id, userId);
      return { data: editor, error: roleError };
    },
  };
  return {
    client,
    get roleCheckCount() {
      return roleCheckCount;
    },
    get verifiedToken() {
      return verifiedToken;
    },
  };
}

Deno.test("catalogue authorization rejects absent or malformed bearer tokens before creating a client", async () => {
  let created = false;
  const createClient = () => {
    created = true;
    return clientFor().client;
  };

  assertEquals(await authorizeCatalogueEditor(null, createClient), {
    ok: false,
    status: 401,
    reason: "unauthenticated",
  });
  assertEquals(await authorizeCatalogueEditor("Bearer", createClient), {
    ok: false,
    status: 401,
    reason: "unauthenticated",
  });
  assertEquals(created, false);
});

Deno.test("catalogue authorization verifies the user and requires the existing editor predicate", async () => {
  const fixture = clientFor({ userId: "editor-7" });
  const result = await authorizeCatalogueEditor(
    "Bearer signed-user-token",
    () => fixture.client,
  );

  assertEquals(result, { ok: true, userId: "editor-7" });
  assertEquals(fixture.verifiedToken, "signed-user-token");
  assertEquals(fixture.roleCheckCount, 1);
});

Deno.test("catalogue authorization rejects invalid users and non-editors", async () => {
  const invalid = clientFor({ userId: null });
  assertEquals(
    await authorizeCatalogueEditor(
      "Bearer invalid-token",
      () => invalid.client,
    ),
    {
      ok: false,
      status: 401,
      reason: "unauthenticated",
    },
  );
  assertEquals(invalid.roleCheckCount, 0);

  const customer = clientFor({ editor: false });
  assertEquals(
    await authorizeCatalogueEditor(
      "Bearer customer-token",
      () => customer.client,
    ),
    {
      ok: false,
      status: 403,
      reason: "forbidden",
    },
  );
  assertEquals(customer.roleCheckCount, 1);
});

Deno.test("catalogue authorization fails closed when the role predicate is unavailable", async () => {
  const fixture = clientFor({ roleError: new Error("RPC unavailable") });
  assertEquals(
    await authorizeCatalogueEditor(
      "Bearer signed-user-token",
      () => fixture.client,
    ),
    {
      ok: false,
      status: 503,
      reason: "authorization_unavailable",
    },
  );
});

Deno.test("image generation request requires explicit bounded work", () => {
  assertEquals(parseImageGenerationRequest({}), {
    ok: false,
    error: "Provide productId or batchSize",
  });
  assertEquals(parseImageGenerationRequest({ batchSize: 10 }), {
    ok: true,
    value: { productId: undefined, batchSize: 10 },
  });
  assertEquals(
    parseImageGenerationRequest({
      productId: "123e4567-e89b-42d3-a456-426614174000",
    }),
    {
      ok: true,
      value: {
        productId: "123e4567-e89b-42d3-a456-426614174000",
        batchSize: 1,
      },
    },
  );
});

Deno.test("image generation request rejects malformed IDs, unknown fields and unbounded batches", () => {
  assertEquals(
    parseImageGenerationRequest({ productId: "not-a-uuid" }).ok,
    false,
  );
  assertEquals(parseImageGenerationRequest({ batchSize: 0 }).ok, false);
  assertEquals(parseImageGenerationRequest({ batchSize: 21 }).ok, false);
  assertEquals(parseImageGenerationRequest({ batchSize: 1.5 }).ok, false);
  assertEquals(parseImageGenerationRequest({ all: true }).ok, false);
});

Deno.test("only empty public product images are eligible for direct public storage", () => {
  const eligible = {
    status: "active",
    is_public: true,
    brand_id: null,
    thumbnail_url: null,
    product_images: [],
  };
  assertEquals(isEligibleImageTarget(eligible), true);
  assertEquals(isEligibleImageTarget({ ...eligible, status: "draft" }), false);
  assertEquals(isEligibleImageTarget({ ...eligible, is_public: false }), false);
  assertEquals(
    isEligibleImageTarget({ ...eligible, brand_id: "brand-1" }),
    false,
  );
  assertEquals(
    isEligibleImageTarget({ ...eligible, thumbnail_url: "existing.jpg" }),
    false,
  );
  assertEquals(
    isEligibleImageTarget({ ...eligible, product_images: [{ id: "image-1" }] }),
    false,
  );
  assertEquals(
    isEligibleImageTarget({ ...eligible, product_images: undefined }),
    false,
  );
});

Deno.test("generated image decoding preserves PNG MIME and file extension", () => {
  const decoded = decodeGeneratedImageDataUrl(
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/9xoAAAAASUVORK5CYII=",
  );
  if (!decoded.ok) throw new Error(decoded.error);
  assertEquals(decoded.value.contentType, "image/png");
  assertEquals(decoded.value.extension, "png");
  assertEquals(
    decoded.value.bytes.subarray(0, 8),
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
  );
});

Deno.test("generated image decoding rejects unsupported, oversized and mismatched image data", () => {
  assertEquals(
    decodeGeneratedImageDataUrl("https://example.test/image.png").ok,
    false,
  );
  assertEquals(
    decodeGeneratedImageDataUrl("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")
      .ok,
    false,
  );
  assertEquals(
    decodeGeneratedImageDataUrl("data:image/png;base64,/9j/4AAQSkZJRg==").ok,
    false,
  );
  assertEquals(
    decodeGeneratedImageDataUrl(
      `data:image/png;base64,${"A".repeat(23_000_000)}`,
    ).ok,
    false,
  );
});
