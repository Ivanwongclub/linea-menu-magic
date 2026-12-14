// Phase 7: what a saved version freezes (Phase 1 R2, Phase 4a R3).
// Run: node --test "scripts/e2e-local/unit/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { SNAPSHOT_VERSION, buildSnapshot, isVersionSnapshot, sha256Hex, verifySnapshotModelBinding } from "../../../src/features/editor/lib/versionSnapshot.ts";

const product = {
  id: "p1",
  slug: "polo-button",
  name: "Metal Shank Button",
  item_code: "WC-001",
  model_storage_path: "models/p1/polo.obj",
  model_scale_status: "confirmed",
  model_scale_factor: 0.42,
  model_scale_reference_variant_id: "v1",
  model_branding_group_indices: [3, 7],
  model_branding_reference: null,
  is_metal: true,
  default_finish_id: "f1",
  size_variants: [],
  colours: [],
};

const finish = {
  id: "f1",
  cyc_code: "CYC-0004",
  marketing_name: "Gun Metal",
  base_color_hex: "#4C5155",
  hex_approx: "#4C5155",
  metalness: 1,
  roughness: 0.2,
  anisotropy: 0,
  clearcoat: 0,
  clearcoat_roughness: 0,
  two_tone: false,
  oxide_color_hex: null,
  surface: { name: "Bright", code: "BRIGHT" },
};

const variant = { id: "v1", size_label: null, size_ligne: 24, size_primary_mm: 15.2 };
const savedAt = "2026-09-23T10:00:00.000Z";

test("version snapshot validation accepts generated data and rejects malformed renderer inputs", () => {
  const snapshot = buildSnapshot({
    product,
    finish,
    sizeVariant: variant,
    colour: null,
    baseGradient: { from: "#003366", to: "#80B3E6", angle: 45, midpoint: 0.4, brightness: { colour: "#0066CC", from: -50, to: 50 } },
    partColours: { "1": "#AABBCC" },
    paintGroups: [{ id: "g1", name: "Group 1", members: [{ kind: "part", id: "0" }], colour_hex: "#112233" }],
    savedAt,
  });
  assert.equal(isVersionSnapshot(snapshot), true);

  const badMaterial = structuredClone(snapshot);
  badMaterial.finish.material.metalness = Number.NaN;
  assert.equal(isVersionSnapshot(badMaterial), false);

  const badGradient = structuredClone(snapshot);
  badGradient.base_gradient.angle = Infinity;
  assert.equal(isVersionSnapshot(badGradient), false);

  const badPartColour = structuredClone(snapshot);
  badPartColour.part_colours["1"] = "red";
  assert.equal(isVersionSnapshot(badPartColour), false);

  const badDependency = structuredClone(snapshot);
  badDependency.model.dependencies = [{ storage_path: "", sha256: "not-a-hash" }];
  assert.equal(isVersionSnapshot(badDependency), false);
});

test("saved versions freeze nested brightness settings for whole models, parts and groups", () => {
  const gradient = { from: "#003366", to: "#80B3E6", angle: 0, midpoint: 0.5, brightness: { colour: "#0066CC", from: -50, to: 50 } };
  const snap = buildSnapshot({ product, finish, sizeVariant: variant, colour: null, baseGradient: gradient, partGradients: { "1": gradient }, paintGroups: [{ id: "gp", name: "GP", members: [{ kind: "part", id: "0" }], gradient, gradient_mode: "members" }], savedAt });
  gradient.brightness.from = -100; gradient.brightness.colour = "#FF0000";
  for (const value of [snap.base_gradient, snap.part_gradients["1"], snap.paint_groups[0].gradient]) assert.deepEqual(value.brightness, { colour: "#0066CC", from: -50, to: 50 });
});

test("version metadata freezes whole-model and per-part gradients", () => {
  const baseGradient = { from: "#FF0000", to: "#0000FF", angle: 45, midpoint: 0.3 };
  const partGradients = { "1": { ...baseGradient, angle: 90 } };
  const snap = buildSnapshot({ product, finish, sizeVariant: variant, colour: null, baseGradient, partGradients, savedAt });
  baseGradient.from = "#000000";
  partGradients["1"].angle = 0;
  assert.equal(snap.base_gradient.from, "#FF0000");
  assert.equal(snap.part_gradients["1"].angle, 90);
});

test("version metadata freezes GP memberships and their continuous fill", () => {
  const group = { id: "g", name: "GP 1", members: [{ kind: "part", id: "0" }, { kind: "part", id: "1" }], gradient: { from: "#FF0000", to: "#0000FF", angle: 0, midpoint: 0.5 } };
  const snap = buildSnapshot({ product, finish, sizeVariant: variant, colour: null, paintGroups: [group], savedAt });
  group.members[0].id = "9";
  group.gradient.from = "#000000";
  assert.equal(snap.paint_groups[0].members[0].id, "0");
  assert.equal(snap.paint_groups[0].gradient.from, "#FF0000");
});

test("a version freezes the product, the finish's material and the model's scale", () => {
  const snap = buildSnapshot({ product, finish, sizeVariant: variant, colour: null, savedAt });

  assert.equal(snap.snapshot_version, SNAPSHOT_VERSION);
  assert.equal(snap.saved_at, savedAt);
  assert.deepEqual(snap.product, { id: "p1", slug: "polo-button", name: "Metal Shank Button", item_code: "WC-001", is_metal: true });
  assert.equal(snap.finish.cyc_code, "CYC-0004");
  // Every column `finishMaterial` reads, so a recalibration cannot move a
  // version that was already saved.
  assert.deepEqual(snap.finish.material, {
    base_color_hex: "#4C5155",
    hex_approx: "#4C5155",
    metalness: 1,
    roughness: 0.2,
    anisotropy: 0,
    clearcoat: 0,
    clearcoat_roughness: 0,
    two_tone: false,
    oxide_color_hex: null,
    surface_code: "BRIGHT",
  });
  assert.deepEqual(snap.size_variant, { id: "v1", size_label: null, size_ligne: 24, size_primary_mm: 15.2 });
  assert.deepEqual(snap.model, {
    storage_path: "models/p1/polo.obj",
    sha256: null,
    scale_factor: 0.42,
    scale_status: "confirmed",
    scale_reference_variant_id: "v1",
    scale_reference_size_primary_mm: 15.2,
    branding_group_indices: [3, 7],
  });
});

test("model-byte fingerprint uses lowercase SHA-256 and can pin an active alternate format", async () => {
  const bytes = new TextEncoder().encode("abc");
  const sha256 = await sha256Hex(bytes.buffer);
  assert.equal(sha256, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  const snap = buildSnapshot({
    product,
    finish,
    sizeVariant: variant,
    colour: null,
    modelBinding: { storage_path: "models/p1/alternate.glb", scale_factor: 1000, sha256, scale_reference_size_primary_mm: 15.2 },
    savedAt,
  });
  assert.deepEqual(snap.model, {
    storage_path: "models/p1/alternate.glb",
    sha256,
    scale_factor: 1000,
    scale_status: "confirmed",
    scale_reference_variant_id: "v1",
    scale_reference_size_primary_mm: 15.2,
    branding_group_indices: [3, 7],
  });
});

test("historical model binding verification rejects missing, changed and mismatched file identity", () => {
  const snap = buildSnapshot({
    product,
    finish,
    sizeVariant: variant,
    colour: null,
    modelBinding: { storage_path: "models/p1/old.obj", scale_factor: 0.42, sha256: "a".repeat(64), scale_reference_size_primary_mm: 15.2 },
    savedAt,
  });
  assert.equal(verifySnapshotModelBinding(snap, { storage_path: "models/p1/old.obj", scale_factor: 0.42, sha256: "a".repeat(64) }).ok, true);
  assert.match(verifySnapshotModelBinding(snap, { storage_path: "models/p1/old.obj", scale_factor: 0.42, sha256: null }).reason, /fingerprint/i);
  assert.match(verifySnapshotModelBinding(snap, { storage_path: "models/p1/new.obj", scale_factor: 0.42, sha256: "a".repeat(64) }).reason, /binding differs/i);
  assert.match(verifySnapshotModelBinding(snap, { storage_path: "models/p1/old.obj", scale_factor: 1, sha256: "a".repeat(64) }).reason, /binding differs/i);
  assert.match(verifySnapshotModelBinding(snap, { storage_path: "models/p1/old.obj", scale_factor: 0.42, sha256: "b".repeat(64) }).reason, /bytes no longer match/i);
});

test("the snapshot is a copy: mutating the product afterwards does not move it", () => {
  const snap = buildSnapshot({ product, finish, sizeVariant: variant, colour: null, savedAt });
  product.model_branding_group_indices.push(9);
  assert.deepEqual(snap.model.branding_group_indices, [3, 7]);
  product.model_branding_group_indices.pop();
});

test("a non-metal product stores its colourway, never the picker's fallback finish", () => {
  const nonMetal = { ...product, is_metal: false };
  const snap = buildSnapshot({
    product: nonMetal,
    finish,
    sizeVariant: variant,
    colour: { id: "c1", name: "Ivory", hex: "#EFE9DD" },
    savedAt,
  });
  assert.equal(snap.finish, null, "no finish is claimed for a non-metal product");
  assert.deepEqual(snap.colour, { id: "c1", name: "Ivory", hex: "#EFE9DD" });
});

test("a metal product stores no colour, and a design with neither stores nulls", () => {
  const metal = buildSnapshot({ product, finish, sizeVariant: variant, colour: { id: "c1", name: "Ivory", hex: null }, savedAt });
  assert.equal(metal.colour, null);

  const bare = buildSnapshot({ product, finish: null, sizeVariant: null, colour: null, savedAt });
  assert.equal(bare.finish, null);
  assert.equal(bare.size_variant, null);
  assert.equal(bare.model.storage_path, "models/p1/polo.obj");
});

test("a version freezes its custom colour independently of the finish's original colour", () => {
  const snap = buildSnapshot({ product, finish, sizeVariant: variant, colour: null, baseColourHex: "#167AC6", savedAt });
  assert.equal(snap.base_colour_hex, "#167AC6");
  assert.equal(snap.finish.material.base_color_hex, "#4C5155");
});

test("a version keeps a copy of independent source-part colours", () => {
  const partColours = { "1": "#167AC6" };
  const snap = buildSnapshot({ product, finish, sizeVariant: variant, colour: null, partColours, savedAt });
  partColours["1"] = "#FF0000";
  assert.deepEqual(snap.part_colours, { "1": "#167AC6" });
});
