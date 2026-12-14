import assert from "node:assert/strict";
import { test } from "node:test";
import { productAssetReadContractSchema, resolveProductAssetRead } from "../../../src/features/products/lib/productAssetResolver.ts";

const hash = "a".repeat(64);
const base = {
  contractVersion: 1,
  actor: { kind: "customer", activeBrandIds: [], catalogueEditor: false, superAdmin: false },
  purpose: "studio",
  product: {
    id: "public-1", name: "Public Trim", status: "published", library: "public", brandId: null, brandActive: null,
    catalogueEnabled: true, studioEnabled: true, publicPreviewDerivativeId: "preview-1",
    primaryRevisionId: "glb-r1",
    revisions: [
      { revisionId: "glb-r1", format: "glb", sha256: hash, byteLength: 128, bytesRetained: true, dependencyManifest: [], physicalUnitToMm: 1, scaleConfirmed: true, validated: true, delivery: "protected-source" },
      { revisionId: "obj-r1", format: "obj", sha256: hash, byteLength: 256, bytesRetained: true, dependencyManifest: [{ name: "model.mtl", role: "mtl", sha256: hash, byteLength: 64 }], physicalUnitToMm: 1, scaleConfirmed: true, validated: true, delivery: "protected-source" },
    ],
    bindings: [{ format: "glb", revisionId: "glb-r1" }, { format: "obj", revisionId: "obj-r1" }],
  },
};

test("versioned read contract rejects malformed or ambiguous product identity", () => {
  assert.equal(productAssetReadContractSchema.safeParse(base).success, true);
  assert.equal(productAssetReadContractSchema.safeParse({ ...base, contractVersion: 2 }).success, false);
  assert.equal(productAssetReadContractSchema.safeParse({ ...base, product: { ...base.product, library: "public", brandId: "brand-1" } }).success, false);
  assert.equal(productAssetReadContractSchema.safeParse({ ...base, product: { ...base.product, bindings: [...base.product.bindings, base.product.bindings[0]] } }).success, false);
  assert.equal(productAssetReadContractSchema.safeParse({ ...base, actor: { ...base.actor, kind: "anonymous", catalogueEditor: true } }).success, false);
  assert.equal(productAssetReadContractSchema.safeParse({ ...base, actor: { ...base.actor, catalogueProductIds: ["public-1"] } }).success, false);
  assert.equal(productAssetReadContractSchema.safeParse({ ...base, product: { ...base.product, revisions: base.product.revisions.map((revision) => ({ ...revision, dependencyManifest: [{ name: "../private.mtl", role: "mtl", sha256: hash, byteLength: 1 }] })) } }).success, false);
});

test("public catalogue returns only an approved derivative reference", () => {
  const result = resolveProductAssetRead({ ...base, actor: { ...base.actor, kind: "anonymous" }, purpose: "catalogue" });
  assert.deepEqual(result, { status: "catalogue", product: { id: "public-1", name: "Public Trim" }, previewDerivativeId: "preview-1" });
  assert.equal(JSON.stringify(result).includes("protected-source"), false);
  assert.equal(JSON.stringify(result).includes(hash), false);
});

test("anonymous Studio reads require a public derivative binding and a published enabled product", () => {
  const anonymous = { ...base, actor: { ...base.actor, kind: "anonymous" } };
  assert.equal(resolveProductAssetRead(anonymous).status, "unavailable");
  const derivative = { ...anonymous, product: { ...anonymous.product, revisions: anonymous.product.revisions.map((revision) => ({ ...revision, delivery: "public-derivative" })) } };
  assert.equal(resolveProductAssetRead(derivative).status, "model");
  assert.equal(resolveProductAssetRead({ ...derivative, product: { ...derivative.product, studioEnabled: false } }).status, "unavailable");
});

test("brand catalogue and Studio requests require active brand scope", () => {
  const brand = { ...base, purpose: "catalogue", product: { ...base.product, id: "brand-1", library: "brand", brandId: "brand-a", brandActive: true } };
  assert.equal(resolveProductAssetRead(brand).status, "unavailable");
  const member = { ...brand, actor: { ...base.actor, activeBrandIds: ["brand-a"] } };
  assert.equal(resolveProductAssetRead(member).status, "catalogue");
  assert.equal(resolveProductAssetRead({ ...member, purpose: "studio" }).status, "model");
  assert.equal(resolveProductAssetRead({ ...member, actor: { ...base.actor, activeBrandIds: ["brand-b"] } }).status, "unavailable");
  assert.equal(resolveProductAssetRead({ ...member, actor: { kind: "staff", activeBrandIds: [], catalogueEditor: false, superAdmin: true } }).status, "catalogue");
  assert.equal(resolveProductAssetRead({ ...member, purpose: "studio", actor: { kind: "staff", activeBrandIds: [], catalogueEditor: false, superAdmin: true } }).status, "model");
  assert.equal(resolveProductAssetRead({ ...member, product: { ...member.product, brandActive: false } }).status, "unavailable");
});

test("catalogue and Studio visibility flags remain independent", () => {
  const catalogueOnly = { ...base, purpose: "catalogue", product: { ...base.product, studioEnabled: false } };
  assert.equal(resolveProductAssetRead(catalogueOnly).status, "catalogue");
  assert.equal(resolveProductAssetRead({ ...catalogueOnly, purpose: "studio" }).status, "unavailable");
  const studioOnly = { ...base, purpose: "catalogue", product: { ...base.product, catalogueEnabled: false } };
  assert.equal(resolveProductAssetRead(studioOnly).status, "unavailable");
  assert.equal(resolveProductAssetRead({ ...studioOnly, purpose: "studio" }).status, "model");
});

test("archived products cannot start new catalogue or Studio reads but remain eligible for staff preview", () => {
  const archived = { ...base, product: { ...base.product, status: "archived" } };
  assert.equal(resolveProductAssetRead({ ...archived, purpose: "catalogue" }).status, "unavailable");
  assert.equal(resolveProductAssetRead(archived).status, "unavailable");
  assert.equal(resolveProductAssetRead({ ...archived, purpose: "cms-preview", actor: { ...base.actor, kind: "staff", catalogueEditor: true, catalogueProductIds: ["public-1"] } }).status, "model");
});

test("requested formats resolve only their own validated, confirmed binding", () => {
  assert.equal(resolveProductAssetRead({ ...base, requestedFormat: "obj" }).revision.id, "obj-r1");
  assert.equal(resolveProductAssetRead({ ...base, requestedFormat: "stl" }).status, "unavailable");
  const unconfirmed = { ...base, requestedFormat: "obj", product: { ...base.product, revisions: base.product.revisions.map((revision) => revision.format === "obj" ? { ...revision, scaleConfirmed: false } : revision) } };
  assert.equal(resolveProductAssetRead(unconfirmed).status, "unavailable");
});

test("CMS preview requires a catalogue editor or Super Admin", () => {
  const input = { ...base, purpose: "cms-preview", product: { ...base.product, status: "draft" } };
  assert.equal(resolveProductAssetRead(input).status, "unavailable");
  assert.equal(resolveProductAssetRead({ ...input, actor: { ...base.actor, kind: "staff", catalogueEditor: true, catalogueProductIds: ["public-1"] } }).status, "model");
  assert.equal(resolveProductAssetRead({ ...input, actor: { ...base.actor, kind: "staff", catalogueEditor: true, catalogueProductIds: ["other-product"] } }).status, "unavailable");
  assert.equal(resolveProductAssetRead({ ...input, actor: { ...base.actor, kind: "staff", superAdmin: true } }).status, "model");
});

test("catalogue editor CMS preview is limited to its assigned product and brand scope", () => {
  const brandDraft = { ...base, purpose: "cms-preview", product: { ...base.product, id: "brand-draft", status: "draft", library: "brand", brandId: "brand-a", brandActive: true } };
  const editor = { ...base.actor, kind: "staff", catalogueEditor: true, catalogueBrandIds: ["brand-a"] };
  assert.equal(resolveProductAssetRead({ ...brandDraft, actor: editor }).status, "model");
  assert.equal(resolveProductAssetRead({ ...brandDraft, product: { ...brandDraft.product, brandId: "brand-b" }, actor: editor }).status, "unavailable");
  assert.equal(resolveProductAssetRead({ ...brandDraft, actor: { ...editor, catalogueBrandIds: [], catalogueProductIds: ["brand-draft"] } }).status, "model");
  assert.equal(resolveProductAssetRead({ ...brandDraft, actor: { ...editor, catalogueEditor: false } }).status, "unavailable");
});

test("historical resolution pins the requested revision and reports degraded provenance", () => {
  const exact = { ...base, purpose: "historical", historicalRevisionId: "obj-r1", historicalAccess: true };
  assert.deepEqual(resolveProductAssetRead(exact), {
    status: "historical", product: { id: "public-1", name: "Public Trim" },
    revision: { id: "obj-r1", format: "obj" }, fidelity: "exact",
  });
  const degraded = { ...exact, product: { ...exact.product, revisions: exact.product.revisions.map((revision) => revision.revisionId === "obj-r1" ? { ...revision, scaleConfirmed: false } : revision) } };
  assert.equal(resolveProductAssetRead(degraded).fidelity, "approximate");
  const missingBytes = { ...exact, product: { ...exact.product, revisions: exact.product.revisions.map((revision) => revision.revisionId === "obj-r1" ? { ...revision, bytesRetained: false } : revision) } };
  assert.equal(resolveProductAssetRead(missingBytes).fidelity, "unavailable");
  assert.equal(resolveProductAssetRead({ ...exact, historicalRevisionId: "missing" }).fidelity, "unavailable");
  assert.equal(resolveProductAssetRead({ ...base, purpose: "historical" }).status, "unavailable");
});

test("unknown and unauthorized direct requests have the same metadata-free denial", () => {
  assert.deepEqual(resolveProductAssetRead({ ...base, purpose: "studio", product: { ...base.product, id: "secret", library: "brand", brandId: "brand-a" } }), { status: "unavailable" });
  assert.deepEqual(resolveProductAssetRead({ ...base, requestedFormat: "unsupported" }), { status: "unavailable" });
  assert.deepEqual(resolveProductAssetRead({ ...base, purpose: "catalogue", product: { ...base.product, publicPreviewDerivativeId: null } }), { status: "unavailable" });
});
