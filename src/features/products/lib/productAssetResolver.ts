import { z } from "zod";

/**
 * Read-only A02/A02-B contract. This schema is an application boundary for
 * the proposed registry projection; it is not a database migration or a
 * replacement for Supabase RLS/storage authorization. Callers must construct
 * the actor grants from verified server identity and membership data; never
 * accept this object as a client-supplied authorization claim.
 */
const positiveFinite = z.number().finite().positive();
const modelFormatSchema = z.enum(["glb", "obj", "stl"]);

export const productAssetReadContractSchema = z.object({
  contractVersion: z.literal(1),
  actor: z.object({
    kind: z.enum(["anonymous", "customer", "staff"]),
    /** Brand IDs are populated only from active membership plus active brand records. */
    activeBrandIds: z.array(z.string().min(1)),
    catalogueEditor: z.boolean(),
    /** Assigned catalogue scope, derived server-side. Empty means no CMS records are assigned. */
    catalogueProductIds: z.array(z.string().min(1)).default([]),
    catalogueBrandIds: z.array(z.string().min(1)).default([]),
    superAdmin: z.boolean(),
  }).strict(),
  purpose: z.enum(["catalogue", "studio", "cms-preview", "historical"]),
  product: z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    status: z.enum(["draft", "published", "archived"]),
    library: z.enum(["public", "brand"]),
    brandId: z.string().min(1).nullable(),
    brandActive: z.boolean().nullable(),
    catalogueEnabled: z.boolean(),
    studioEnabled: z.boolean(),
    publicPreviewDerivativeId: z.string().min(1).nullable(),
    revisions: z.array(z.object({
      revisionId: z.string().min(1),
      format: modelFormatSchema,
      sha256: z.string().regex(/^[a-f0-9]{64}$/i),
      byteLength: z.number().int().positive(),
      bytesRetained: z.boolean(),
      dependencyManifest: z.array(z.object({
        name: z.string().min(1).refine((name) => !name.startsWith("/") && !name.split(/[\\/]/).includes("..")),
        role: z.enum(["mtl", "texture", "other"]),
        sha256: z.string().regex(/^[a-f0-9]{64}$/i),
        byteLength: z.number().int().positive(),
      }).strict()),
      physicalUnitToMm: positiveFinite.nullable(),
      scaleConfirmed: z.boolean(),
      validated: z.boolean(),
      delivery: z.enum(["public-derivative", "protected-source"]),
    }).strict()),
    bindings: z.array(z.object({ format: modelFormatSchema, revisionId: z.string().min(1) }).strict()),
    primaryRevisionId: z.string().min(1).nullable(),
  }).strict(),
  requestedFormat: modelFormatSchema.optional(),
  historicalRevisionId: z.string().min(1).optional(),
  historicalAccess: z.boolean().optional(),
}).strict().superRefine((input, ctx) => {
  if ((input.product.library === "public") !== (input.product.brandId === null)
    || (input.product.library === "public") !== (input.product.brandActive === null)) {
    ctx.addIssue({ code: "custom", path: ["product", "brandId"], message: "Public Library has no brand; Brand Library requires exactly one brand with an active-state value." });
  }
  const revisions = input.product.revisions.map((revision) => revision.revisionId);
  if (new Set(revisions).size !== revisions.length) {
    ctx.addIssue({ code: "custom", path: ["product", "revisions"], message: "Revision IDs must be unique within a product projection." });
  }
  const formats = input.product.bindings.map((binding) => binding.format);
  if (new Set(formats).size !== formats.length) {
    ctx.addIssue({ code: "custom", path: ["product", "bindings"], message: "A product projection may contain at most one current binding per format." });
  }
  const bindingRevisionIds = input.product.bindings.map((binding) => binding.revisionId);
  if (bindingRevisionIds.some((revisionId) => !revisions.includes(revisionId))) {
    ctx.addIssue({ code: "custom", path: ["product", "bindings"], message: "Every current binding must reference a known immutable revision." });
  }
  if (input.product.primaryRevisionId && !bindingRevisionIds.includes(input.product.primaryRevisionId)) {
    ctx.addIssue({ code: "custom", path: ["product", "primaryRevisionId"], message: "Primary revision must resolve within the product projection." });
  }
  if (input.purpose === "historical" && (!input.historicalRevisionId || input.historicalAccess !== true)) {
    ctx.addIssue({ code: "custom", path: ["historicalAccess"], message: "Historical reads require an explicit design owner/team/share grant and pinned revision." });
  }
  if (input.actor.kind === "anonymous" && (input.actor.activeBrandIds.length || input.actor.catalogueEditor || input.actor.catalogueProductIds.length || input.actor.catalogueBrandIds.length || input.actor.superAdmin)) {
    ctx.addIssue({ code: "custom", path: ["actor"], message: "Anonymous actors cannot carry authenticated grants." });
  }
  if (input.actor.kind === "customer" && (input.actor.catalogueEditor || input.actor.catalogueProductIds.length || input.actor.catalogueBrandIds.length || input.actor.superAdmin)) {
    ctx.addIssue({ code: "custom", path: ["actor"], message: "Customer actors cannot carry staff grants." });
  }
  if (input.actor.kind !== "staff" && (input.actor.catalogueProductIds.length || input.actor.catalogueBrandIds.length)) {
    ctx.addIssue({ code: "custom", path: ["actor", "catalogueProductIds"], message: "Only authenticated staff projections can carry assigned catalogue scope." });
  }
  if (input.actor.superAdmin && input.actor.kind !== "staff") {
    ctx.addIssue({ code: "custom", path: ["actor", "superAdmin"], message: "Super Admin must be an authenticated staff actor." });
  }
});

export type ProductAssetReadContract = z.infer<typeof productAssetReadContractSchema>;
export type ProductAssetResolution =
  | { status: "unavailable" }
  | { status: "catalogue"; product: { id: string; name: string }; previewDerivativeId: string }
  | { status: "model"; product: { id: string; name: string }; revision: { id: string; format: "glb" | "obj" | "stl"; sha256: string; byteLength: number; physicalUnitToMm: number }; delivery: "public-derivative" | "protected-source" }
  | { status: "historical"; product: { id: string; name: string }; revision: { id: string; format: "glb" | "obj" | "stl" } | null; fidelity: "exact" | "approximate" | "unavailable" };

const unavailable: ProductAssetResolution = { status: "unavailable" };
const isMember = (contract: ProductAssetReadContract) => contract.product.brandActive === true
  && contract.product.brandId !== null && contract.actor.activeBrandIds.includes(contract.product.brandId);
const canSeeBrand = (contract: ProductAssetReadContract) => contract.actor.superAdmin || isMember(contract);
const canPreviewCatalogueRecord = (contract: ProductAssetReadContract) => contract.actor.superAdmin
  || (contract.actor.kind === "staff" && contract.actor.catalogueEditor && (
    contract.actor.catalogueProductIds.includes(contract.product.id)
    || (contract.product.library === "brand" && contract.product.brandId !== null && contract.actor.catalogueBrandIds.includes(contract.product.brandId))
  ));
const publicListing = (contract: ProductAssetReadContract) => contract.product.status === "published"
  && contract.product.catalogueEnabled && contract.product.library === "public";

/** Resolves only validated synthetic/canonical projections. Delivery still requires server-side authorization. */
export function resolveProductAssetRead(input: unknown): ProductAssetResolution {
  const parsed = productAssetReadContractSchema.safeParse(input);
  if (!parsed.success) return unavailable;
  const contract = parsed.data;
  const { product, purpose } = contract;
  const productLabel = { id: product.id, name: product.name };

  if (purpose === "catalogue") {
    const visible = publicListing(contract)
      || (product.status === "published" && product.catalogueEnabled && product.library === "brand" && canSeeBrand(contract));
    if (!visible || !product.publicPreviewDerivativeId) return unavailable;
    return { status: "catalogue", product: productLabel, previewDerivativeId: product.publicPreviewDerivativeId };
  }

  if (purpose === "cms-preview") {
    if (!canPreviewCatalogueRecord(contract)) return unavailable;
  } else if (purpose === "studio") {
    if (product.status !== "published" || !product.studioEnabled) return unavailable;
    if (product.library === "brand" && !canSeeBrand(contract)) return unavailable;
    // Anonymous drafts can only use the public derivative distribution path.
    if (contract.actor.kind === "anonymous" && product.library !== "public") return unavailable;
  } else if (purpose === "historical") {
    if (!contract.historicalRevisionId) return unavailable;
    if (product.library === "brand" && !canSeeBrand(contract)) return unavailable;
    if (contract.actor.kind === "anonymous" || contract.historicalAccess !== true) return unavailable;
    const pinned = product.revisions.find((revision) => revision.revisionId === contract.historicalRevisionId);
    if (!pinned) return { status: "historical", product: productLabel, revision: null, fidelity: "unavailable" };
    if (!pinned.bytesRetained) return { status: "historical", product: productLabel, revision: null, fidelity: "unavailable" };
    const intact = pinned.validated && pinned.scaleConfirmed && pinned.physicalUnitToMm !== null;
    return {
      status: "historical",
      product: productLabel,
      revision: { id: pinned.revisionId, format: pinned.format },
      fidelity: intact ? "exact" : "approximate",
    };
  }

  const selectedBinding = contract.requestedFormat
    ? product.bindings.find((binding) => binding.format === contract.requestedFormat)
    : product.bindings.find((binding) => binding.revisionId === product.primaryRevisionId);
  const selected = selectedBinding && product.revisions.find((revision) => revision.revisionId === selectedBinding.revisionId);
  if (!selected || !selected.validated || !selected.bytesRetained || !selected.scaleConfirmed || selected.physicalUnitToMm === null) return unavailable;
  if (contract.actor.kind === "anonymous" && selected.delivery !== "public-derivative") return unavailable;
  return {
    status: "model",
    product: productLabel,
    revision: {
      id: selected.revisionId,
      format: selected.format,
      sha256: selected.sha256,
      byteLength: selected.byteLength,
      physicalUnitToMm: selected.physicalUnitToMm,
    },
    delivery: selected.delivery,
  };
}
