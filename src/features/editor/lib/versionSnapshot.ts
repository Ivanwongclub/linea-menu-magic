import type { PickerFinish } from "../hooks/useFinishOptions";
import type { EditorColour, EditorProduct, EditorSizeVariant } from "../hooks/useEditorProduct";
import type { PaintGroup } from "./paintGroups";
import type { BaseColour } from "./pantone";

/**
 * What a saved version freezes (Phase 1 R2, extended by Phase 4a R3): a
 * denormalised copy of every entity the recipe points at, so rendering a
 * version never reads a live row. A finish recalibrated next month, a product
 * renamed, a scale re-confirmed — none of them move a version that was already
 * saved, which is the whole reason the column exists.
 *
 * Kept pure and free of runtime imports so the unit test can read it directly.
 */
export const SNAPSHOT_VERSION = 2;

const cloneGradient = (gradient: import("./gradient").ColourGradient) => ({ ...gradient, ...(gradient.brightness ? { brightness: { ...gradient.brightness } } : {}) });

/** The material columns `finishMaterial` reads — the ones that decide what the version looks like. */
export interface SnapshotFinishMaterial {
  base_color_hex: string | null;
  hex_approx: string | null;
  metalness: number;
  roughness: number;
  anisotropy: number;
  clearcoat: number | null;
  clearcoat_roughness: number | null;
  two_tone: boolean;
  oxide_color_hex: string | null;
  /** `brushForSurface` keys off the surface code, so the code is part of the material. */
  surface_code: string | null;
}

export interface SnapshotModelDependency {
  storage_path: string;
  sha256: string;
}

export interface VersionSnapshot {
  snapshot_version: number;
  saved_at: string;
  product: { id: string; slug: string; name: string; item_code: string; is_metal: boolean };
  finish: { id: string; cyc_code: string | null; marketing_name: string | null; material: SnapshotFinishMaterial } | null;
  size_variant: { id: string; size_label: string | null; size_ligne: number | null; size_primary_mm: number } | null;
  colour: { id: string; name: string; hex: string | null } | null;
  /** Independent colour override saved alongside the material's original appearance. */
  base_colour_hex?: string;
  part_colours?: Record<string, string>;
  base_gradient?: import("./gradient").ColourGradient;
  part_gradients?: Record<string, import("./gradient").ColourGradient>;
  paint_groups?: PaintGroup[];
  base_colour?: BaseColour;
  /** The stored model object, exact byte digest, physical scale and external OBJ sidecars. */
  model: {
    storage_path: string | null;
    sha256: string | null;
    scale_factor: number | null;
    scale_status: "confirmed" | "unconfirmed";
    scale_reference_variant_id: string | null;
    scale_reference_size_primary_mm: number | null;
    branding_group_indices: number[];
    /** External MTL and image sidecars for legacy loose OBJ paths. */
    dependencies?: SnapshotModelDependency[];
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const isNullableString = (value: unknown): value is string | null => typeof value === "string" || value === null;
const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isUnitNumber = (value: unknown): value is number => isFiniteNumber(value) && value >= 0 && value <= 1;
const isHex = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

function isSnapshotGradient(value: unknown): value is import("./gradient.ts").ColourGradient {
  if (!isRecord(value) || !isHex(value.from) || !isHex(value.to) || !isFiniteNumber(value.angle) ||
      value.angle < 0 || value.angle >= 360 || !isFiniteNumber(value.midpoint) || value.midpoint < 0.1 || value.midpoint > 0.9) return false;
  if (value.brightness === undefined) return true;
  return isRecord(value.brightness) && isHex(value.brightness.colour) &&
    isFiniteNumber(value.brightness.from) && value.brightness.from >= -100 && value.brightness.from <= 100 &&
    isFiniteNumber(value.brightness.to) && value.brightness.to >= -100 && value.brightness.to <= 100;
}

function isSnapshotFinishMaterial(value: unknown): value is SnapshotFinishMaterial {
  if (!isRecord(value)) return false;
  const nullableHex = (candidate: unknown) => candidate === null || isHex(candidate);
  const nullableUnit = (candidate: unknown) => candidate === null || isUnitNumber(candidate);
  return nullableHex(value.base_color_hex) && nullableHex(value.hex_approx) &&
    isUnitNumber(value.metalness) && isUnitNumber(value.roughness) && isUnitNumber(value.anisotropy) &&
    nullableUnit(value.clearcoat) && nullableUnit(value.clearcoat_roughness) && typeof value.two_tone === "boolean" &&
    nullableHex(value.oxide_color_hex) && isNullableString(value.surface_code);
}

function isSnapshotPaintGroup(value: unknown): value is PaintGroup {
  if (!isRecord(value) || typeof value.id !== "string" || !value.id || typeof value.name !== "string" || !Array.isArray(value.members)) return false;
  if (!value.members.every((member) => isRecord(member) && (member.kind === "part" || member.kind === "layer") && typeof member.id === "string" && member.id.length > 0)) return false;
  if (value.gradient_mode !== undefined && value.gradient_mode !== "members") return false;
  if (value.gradient !== undefined && !isSnapshotGradient(value.gradient)) return false;
  if (value.colour_hex !== undefined && !isHex(value.colour_hex)) return false;
  return true;
}

/** Runtime validation for JSON read from the version table. Validate every renderer-bound value before narrowing unknown data. */
export function isVersionSnapshot(value: unknown): value is VersionSnapshot {
  if (!isRecord(value)) return false;
  const snapshot = value as Partial<VersionSnapshot>;
  const model = snapshot.model;
  const product = snapshot.product;
  const modelValid = !!model && (typeof model.storage_path === "string" && model.storage_path.length > 0 || model.storage_path === null) &&
    (isFiniteNumber(model.scale_factor) && model.scale_factor > 0 || model.scale_factor === null) &&
    (typeof model.sha256 === "string" && /^[a-f0-9]{64}$/i.test(model.sha256) || model.sha256 === null) &&
    (model.scale_status === "confirmed" || model.scale_status === "unconfirmed") &&
    (typeof model.scale_reference_variant_id === "string" || model.scale_reference_variant_id === null) &&
    (isFiniteNumber(model.scale_reference_size_primary_mm) && model.scale_reference_size_primary_mm > 0 || model.scale_reference_size_primary_mm === null) &&
    Array.isArray(model.branding_group_indices) && model.branding_group_indices.every((index) => Number.isInteger(index) && index >= 0) &&
    (model.dependencies === undefined || Array.isArray(model.dependencies) && model.dependencies.every((item) => !!item &&
      typeof item.storage_path === "string" && item.storage_path.length > 0 && /^[a-f0-9]{64}$/i.test(item.sha256)) &&
      new Set(model.dependencies.map((item) => item.storage_path)).size === model.dependencies.length);
  const finish = snapshot.finish;
  const finishValid = finish === null || (!!finish && typeof finish.id === "string" && finish.id.length > 0 &&
    isNullableString(finish.cyc_code) && isNullableString(finish.marketing_name) && isSnapshotFinishMaterial(finish.material));
  const size = snapshot.size_variant;
  const sizeValid = size === null || (!!size && typeof size.id === "string" && size.id.length > 0 &&
    isFiniteNumber(size.size_primary_mm) && size.size_primary_mm > 0 &&
    isNullableString(size.size_label) && (isFiniteNumber(size.size_ligne) || size.size_ligne === null));
  const colour = snapshot.colour;
  const colourValid = colour === null || (!!colour && typeof colour.id === "string" && typeof colour.name === "string" &&
    (isHex(colour.hex) || colour.hex === null));
  const optionalDataValid = (snapshot.base_colour_hex === undefined || isHex(snapshot.base_colour_hex)) &&
    (snapshot.base_colour === undefined || isRecord(snapshot.base_colour) && isHex(snapshot.base_colour.hex) && isNullableString(snapshot.base_colour.pantone)) &&
    (snapshot.part_colours === undefined || isRecord(snapshot.part_colours) && Object.entries(snapshot.part_colours).every(([index, hex]) => /^(0|[1-9]\d*)$/.test(index) && isHex(hex))) &&
    (snapshot.base_gradient === undefined || isSnapshotGradient(snapshot.base_gradient)) &&
    (snapshot.part_gradients === undefined || isRecord(snapshot.part_gradients) && Object.entries(snapshot.part_gradients).every(([index, gradient]) => /^(0|[1-9]\d*)$/.test(index) && isSnapshotGradient(gradient))) &&
    (snapshot.paint_groups === undefined || Array.isArray(snapshot.paint_groups) && snapshot.paint_groups.every(isSnapshotPaintGroup));
  return snapshot.snapshot_version === SNAPSHOT_VERSION && typeof snapshot.saved_at === "string" && !!product &&
    typeof product.id === "string" && typeof product.slug === "string" && typeof product.name === "string" && typeof product.item_code === "string" &&
    typeof product.is_metal === "boolean" && modelValid && finishValid && sizeValid && colourValid && optionalDataValid;
}

/** Hash the exact model bytes stored by Storage before a named version is inserted. */
export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function verifySnapshotModelBinding(
  snapshot: VersionSnapshot,
  current: { storage_path: string | null; scale_factor: number | null; sha256: string | null; dependencies?: readonly SnapshotModelDependency[] },
): { ok: true } | { ok: false; reason: string } {
  const saved = snapshot.model;
  if (!saved || typeof saved.storage_path !== "string" && saved.storage_path !== null ||
      typeof saved.scale_factor !== "number" && saved.scale_factor !== null ||
      typeof saved.sha256 !== "string" && saved.sha256 !== null) {
    return { ok: false, reason: "The saved version has incomplete model identity data." };
  }
  if (saved.storage_path !== current.storage_path || saved.scale_factor !== current.scale_factor) {
    return { ok: false, reason: "The saved model binding differs from the current preview; the editor was not changed." };
  }
  const savedDependencies = saved.dependencies ?? [];
  const currentDependencies = current.dependencies ?? [];
  const normalizedSaved = [...savedDependencies].sort((a, b) => a.storage_path.localeCompare(b.storage_path));
  const normalizedCurrent = [...currentDependencies].sort((a, b) => a.storage_path.localeCompare(b.storage_path));
  if (normalizedSaved.length !== normalizedCurrent.length || normalizedSaved.some((dependency, index) =>
    dependency.storage_path !== normalizedCurrent[index].storage_path || dependency.sha256.toLowerCase() !== normalizedCurrent[index].sha256.toLowerCase())) {
    return { ok: false, reason: "The saved model sidecar files are missing, changed or were not fingerprinted." };
  }
  if (saved.storage_path === null) {
    return saved.sha256 === null && current.sha256 === null
      ? { ok: true }
      : { ok: false, reason: "The saved version has inconsistent model fingerprint data." };
  }
  if (!/^[a-f0-9]{64}$/i.test(saved.sha256 ?? "") || !/^[a-f0-9]{64}$/i.test(current.sha256 ?? "")) {
    return { ok: false, reason: "This version has no verifiable model fingerprint; the editor was not changed." };
  }
  return saved.sha256.toLowerCase() === current.sha256.toLowerCase()
    ? { ok: true }
    : { ok: false, reason: "The saved model bytes no longer match this version; the editor was not changed." };
}

function finishMaterialOf(finish: PickerFinish): SnapshotFinishMaterial {
  return {
    base_color_hex: finish.base_color_hex ?? null,
    hex_approx: finish.hex_approx ?? null,
    metalness: finish.metalness,
    roughness: finish.roughness,
    anisotropy: finish.anisotropy,
    clearcoat: finish.clearcoat ?? null,
    clearcoat_roughness: finish.clearcoat_roughness ?? null,
    two_tone: !!finish.two_tone,
    oxide_color_hex: finish.oxide_color_hex ?? null,
    surface_code: finish.surface?.code ?? null,
  };
}

export function buildSnapshot({
  product,
  finish,
  sizeVariant,
  colour,
  baseColourHex,
  partColours,
  baseGradient,
  partGradients,
  paintGroups,
  baseColour,
  modelBinding,
  savedAt,
}: {
  product: EditorProduct;
  finish: PickerFinish | null;
  sizeVariant: EditorSizeVariant | null;
  colour: EditorColour | null;
  baseColourHex?: string;
  partColours?: Record<string, string>;
  baseGradient?: import("./gradient").ColourGradient;
  partGradients?: Record<string, import("./gradient").ColourGradient>;
  paintGroups?: PaintGroup[];
  baseColour?: BaseColour;
  modelBinding?: { storage_path: string | null; scale_factor: number | null; sha256: string | null; scale_reference_size_primary_mm: number | null; dependencies?: SnapshotModelDependency[] };
  savedAt: string;
}): VersionSnapshot {
  return {
    snapshot_version: SNAPSHOT_VERSION,
    saved_at: savedAt,
    product: { id: product.id, slug: product.slug, name: product.name, item_code: product.item_code, is_metal: product.is_metal },
    // A non-metal product has a colourway, not a finish; storing the picker's
    // fallback finish there would claim a plating nobody chose.
    finish:
      finish && product.is_metal
        ? { id: finish.id, cyc_code: finish.cyc_code ?? null, marketing_name: finish.marketing_name ?? null, material: finishMaterialOf(finish) }
        : null,
    size_variant: sizeVariant
      ? {
          id: sizeVariant.id,
          size_label: sizeVariant.size_label,
          size_ligne: sizeVariant.size_ligne,
          size_primary_mm: sizeVariant.size_primary_mm,
        }
      : null,
    colour: colour && !product.is_metal && !baseColour ? { id: colour.id, name: colour.name, hex: colour.hex } : null,
    ...(baseColour ? { base_colour: { ...baseColour } } : {}),
    ...(baseColourHex ? { base_colour_hex: baseColourHex } : {}),
    ...(partColours ? { part_colours: { ...partColours } } : {}),
    ...(baseGradient ? { base_gradient: cloneGradient(baseGradient) } : {}),
    ...(partGradients ? { part_gradients: Object.fromEntries(Object.entries(partGradients).map(([index, gradient]) => [index, cloneGradient(gradient)])) } : {}),
    ...(paintGroups?.length ? { paint_groups: paintGroups.map(group => ({ ...group, members: group.members.map(member => ({ ...member })), ...(group.gradient ? { gradient: cloneGradient(group.gradient) } : {}) })) } : {}),
    model: {
      storage_path: modelBinding ? modelBinding.storage_path : product.model_storage_path,
      sha256: modelBinding ? modelBinding.sha256 : null,
      scale_factor: modelBinding ? modelBinding.scale_factor : product.model_scale_factor,
      scale_status: product.model_scale_status,
      scale_reference_variant_id: product.model_scale_reference_variant_id,
      scale_reference_size_primary_mm: modelBinding
        ? modelBinding.scale_reference_size_primary_mm
        : product.size_variants.find((variant) => variant.id === product.model_scale_reference_variant_id)?.size_primary_mm ??
          (sizeVariant?.id === product.model_scale_reference_variant_id ? sizeVariant.size_primary_mm : null),
      branding_group_indices: [...product.model_branding_group_indices],
      ...(modelBinding?.dependencies?.length ? { dependencies: modelBinding.dependencies.map((dependency) => ({ ...dependency })) } : {}),
    },
  };
}
