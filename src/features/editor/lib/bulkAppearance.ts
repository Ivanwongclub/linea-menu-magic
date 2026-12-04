import { matchesPart, type PartIdentity } from "./modelParts.ts";
import { isColourLocked, type PartStyleClip } from "./scopedColour.ts";
import { newZone, type AppearanceMode, type CustomColour, type DraftRecipe, type LayerAppearance } from "./recipe.ts";
import { MAX_ZONES } from "./shaderPatch.ts";
import { memberGradientColourAt, type ColourGradient } from "./gradient.ts";
import { normalizeHex } from "./pantone.ts";
import { clamp, gamutMapOklab, hexToLinear, linearToHex, linearToOklab } from "./materials/colour.ts";

export interface BulkPartTarget {
  kind: string;
  id: string;
}

export interface BulkPartExclusion {
  target: BulkPartTarget;
  reason: "unsupported_target" | "source_part" | "part_unavailable" | "hidden" | "locked" | "zone_capacity";
}

export interface BulkPartResolution {
  eligibleIndices: number[];
  excluded: BulkPartExclusion[];
}

export interface BulkFinish {
  id: string;
  processCode: string;
}

export interface BulkFinishExclusion {
  target: BulkPartTarget;
  reason: "unsupported_target" | "target_unavailable" | "hidden" | "locked" | "zone_capacity" | "raster_ink" | "unsupported_process";
}

export interface BulkFinishResolution {
  eligible: BulkPartTarget[];
  excluded: BulkFinishExclusion[];
}

export interface BulkOpacityResolution {
  eligibleLayerIds: string[];
  excluded: { target: BulkPartTarget; reason: "unsupported_target" | "target_unavailable" | "hidden" | "locked" }[];
}

export interface LayerOpacityAssignment { id: string; opacity: number }
export interface LayerColourAssignment { id: string; hex: string }

/** Opacity is a layer-only control; parts and zones are explicitly excluded. */
export function resolveBulkLayerOpacityTargets(selection: readonly BulkPartTarget[], recipe: DraftRecipe): BulkOpacityResolution {
  const eligibleLayerIds: string[] = [];
  const excluded: BulkOpacityResolution["excluded"] = [];
  const seen = new Set<string>();
  for (const target of selection) {
    const key = `${target.kind}:${target.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (target.kind !== "layer") { excluded.push({ target, reason: "unsupported_target" }); continue; }
    const layer = recipe.layers.find(item => item.id === target.id);
    if (!layer) excluded.push({ target, reason: "target_unavailable" });
    else if (!layer.visible) excluded.push({ target, reason: "hidden" });
    else if (isColourLocked(recipe, target)) excluded.push({ target, reason: "locked" });
    else eligibleLayerIds.push(layer.id);
  }
  const order = new Map(recipe.layers.map((layer, index) => [layer.id, index]));
  eligibleLayerIds.sort((a, b) => (order.get(a) ?? Number.MAX_SAFE_INTEGER) - (order.get(b) ?? Number.MAX_SAFE_INTEGER));
  return { eligibleLayerIds, excluded };
}

export function planLayerOpacityGradient(layerIds: readonly string[], from: number, to: number, reverse = false): LayerOpacityAssignment[] {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
  const ordered = reverse ? [...layerIds].reverse() : [...layerIds];
  return ordered.map((id, index) => ({ id, opacity: ordered.length < 2 ? Math.max(0, Math.min(1, from)) : Math.max(0, Math.min(1, from + (to - from) * index / (ordered.length - 1))) }));
}

export function planLayerColourGradient(layerIds: readonly string[], from: string, to: string, reverse = false): LayerColourAssignment[] {
  const start = normalizeHex(from), end = normalizeHex(to);
  if (!start || !end) return [];
  const gradient: ColourGradient = { from: start, to: end, angle: 0, midpoint: 0.5 };
  const ordered = reverse ? [...layerIds].reverse() : [...layerIds];
  return ordered.map((id, index) => ({ id, hex: memberGradientColourAt(gradient, ordered.length < 2 ? 0 : index / (ordered.length - 1)) }));
}

/** Generate a fixed tint from OKLab lightness and chroma multipliers. */
export function planLayerToneSaturationGradient(
  layerIds: readonly string[],
  baseHex: string,
  lightnessFrom: number,
  lightnessTo: number,
  saturationFrom: number,
  saturationTo: number,
  reverseLightness = false,
  reverseSaturation = false,
): LayerColourAssignment[] {
  const base = normalizeHex(baseHex);
  if (!base || ![lightnessFrom, lightnessTo, saturationFrom, saturationTo].every(Number.isFinite)) return [];
  const [, a, b] = linearToOklab(hexToLinear(base));
  const assign = (id: string, index: number, count: number): LayerColourAssignment => {
    const fraction = count < 2 ? 0 : index / (count - 1);
    const lightFraction = reverseLightness ? 1 - fraction : fraction;
    const saturationFraction = reverseSaturation ? 1 - fraction : fraction;
    const lightness = count < 2 ? lightnessFrom : lightnessFrom + (lightnessTo - lightnessFrom) * lightFraction;
    const saturation = count < 2 ? saturationFrom : saturationFrom + (saturationTo - saturationFrom) * saturationFraction;
    const rgb = gamutMapOklab([clamp(lightness / 100), a * saturation / 100, b * saturation / 100]);
    return { id, hex: linearToHex(rgb).toUpperCase() };
  };
  // Preserve tree order in the returned review list; each scalar reverses independently.
  return layerIds.map((id, index) => assign(id, index, layerIds.length));
}

export function applyBulkLayerOpacity(recipe: DraftRecipe, assignments: readonly LayerOpacityAssignment[]): DraftRecipe {
  const targets = new Map(assignments.filter(item => Number.isFinite(item.opacity)).map(item => [item.id, Math.max(0, Math.min(1, item.opacity))]));
  if (!targets.size) return recipe;
  let changed = false;
  const layers = recipe.layers.map(layer => {
    const value = targets.get(layer.id);
    if (value === undefined || !layer.visible || isColourLocked(recipe, { kind: "layer", id: layer.id }) || (layer.opacity ?? 1) === value) return layer;
    changed = true;
    return { ...layer, opacity: value };
  });
  return changed ? { ...recipe, layers } : recipe;
}

/** Write exact discrete tint values while leaving each layer's material intact. */
export function applyBulkLayerColours(recipe: DraftRecipe, assignments: readonly LayerColourAssignment[]): DraftRecipe {
  const targets = new Map(assignments.flatMap(item => {
    const hex = normalizeHex(item.hex);
    return hex ? [[item.id, hex] as const] : [];
  }));
  if (!targets.size) return recipe;
  let changed = false;
  const layers = recipe.layers.map(layer => {
    const hex = targets.get(layer.id);
    const alreadyCustom = layer.appearance?.finish_id == null && layer.appearance?.custom?.hex === hex && layer.appearance?.colour_hex === hex && !layer.appearance?.gradient;
    if (!hex || !layer.visible || isColourLocked(recipe, { kind: "layer", id: layer.id }) || alreadyCustom) return layer;
    const prior = layer.appearance ?? { mode: "part" as const, finish_id: null, custom: null };
    const appearance: LayerAppearance = {
      ...prior,
      finish_id: null,
      custom: { hex, pantone: null },
      ...(prior.source_finish_id ? {} : prior.finish_id && prior.mode !== "part" ? { source_finish_id: prior.finish_id, source_finish_mode: prior.mode } : {}),
      colour_hex: hex,
    };
    delete appearance.gradient;
    changed = true;
    return { ...layer, appearance };
  });
  return changed ? { ...recipe, layers } : recipe;
}

export function applyBulkLayerAppearanceGradient(recipe: DraftRecipe, colours: readonly LayerColourAssignment[], opacities: readonly LayerOpacityAssignment[] = []): DraftRecipe {
  return applyBulkLayerOpacity(applyBulkLayerColours(recipe, colours), opacities);
}

function modeForFinish(processCode: string, target: BulkPartTarget, recipe: DraftRecipe): AppearanceMode | null {
  if (["HP", "ROLL", "ECO"].includes(processCode)) return "plated";
  if (processCode !== "PAINT") return null;
  if (target.kind === "layer") {
    const layer = recipe.layers.find(item => item.id === target.id);
    return layer?.relief?.type === "printed" ? "printed" : "paint";
  }
  return "paint";
}

function exactPartZone(recipe: DraftRecipe, id: string) {
  return [...(recipe.zones ?? [])].reverse().find(zone => zone.method === "groups" && zone.groups?.length === 1 && String(zone.groups[0]) === id);
}

/** Validate a public finish against every selected target before an atomic apply. */
export function resolveBulkFinishTargets(
  selection: readonly BulkPartTarget[],
  finish: BulkFinish,
  parts: readonly (PartIdentity & { name?: string })[],
  hiddenIndices: readonly number[],
  recipe: DraftRecipe,
  rasterLayerIds: ReadonlySet<string> = new Set(),
): BulkFinishResolution {
  const eligible: BulkPartTarget[] = [];
  const excluded: BulkFinishExclusion[] = [];
  const hidden = new Set(hiddenIndices);
  let zoneSlots = Math.max(0, MAX_ZONES - (recipe.zones?.length ?? 0));
  const seen = new Set<string>();

  for (const target of selection) {
    const key = `${target.kind}:${target.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!modeForFinish(finish.processCode, target, recipe)) {
      excluded.push({ target, reason: target.kind === "group" ? "unsupported_target" : "unsupported_process" });
      continue;
    }
    if (isColourLocked(recipe, target)) {
      excluded.push({ target, reason: "locked" });
      continue;
    }
    if (target.kind === "part") {
      const index = Number(target.id);
      const part = parts.find(item => item.index === index);
      if (!Number.isInteger(index) || !part) {
        excluded.push({ target, reason: "target_unavailable" });
      } else if (matchesPart(part, hidden)) {
        excluded.push({ target, reason: "hidden" });
      } else if (!exactPartZone(recipe, target.id) && zoneSlots <= 0) {
        excluded.push({ target, reason: "zone_capacity" });
      } else {
        if (!exactPartZone(recipe, target.id)) zoneSlots -= 1;
        eligible.push(target);
      }
      continue;
    }
    if (target.kind === "layer") {
      const layer = recipe.layers.find(item => item.id === target.id);
      if (!layer) excluded.push({ target, reason: "target_unavailable" });
      else if (layer.visible === false) excluded.push({ target, reason: "hidden" });
      else if (finish.processCode === "PAINT" && rasterLayerIds.has(target.id)) excluded.push({ target, reason: "raster_ink" });
      else eligible.push(target);
      continue;
    }
    if (target.kind === "zone") {
      if ((recipe.zones ?? []).some(zone => zone.id === target.id)) eligible.push(target);
      else excluded.push({ target, reason: "target_unavailable" });
      continue;
    }
    excluded.push({ target, reason: "unsupported_target" });
  }

  return { eligible, excluded };
}

function withOfficialFinish(appearance: LayerAppearance, finish: BulkFinish, mode: AppearanceMode): LayerAppearance {
  const next = { ...appearance, mode, finish_id: finish.id, custom: null };
  delete next.source_finish_id;
  delete next.source_finish_mode;
  delete next.colour_hex;
  delete next.gradient;
  return next;
}

/** Applies one official finish to validated targets in one immutable recipe update. */
export function applyBulkOfficialFinish(
  recipe: DraftRecipe,
  finish: BulkFinish,
  targets: readonly BulkPartTarget[],
  createId: () => string,
): DraftRecipe {
  let zones = [...(recipe.zones ?? [])];
  let layers = recipe.layers;
  for (const target of targets) {
    const mode = modeForFinish(finish.processCode, target, recipe);
    if (!mode) continue;
    if (target.kind === "layer") {
      layers = layers.map(layer => layer.id === target.id
        ? { ...layer, appearance: withOfficialFinish(layer.appearance ?? { mode: "part", finish_id: null, custom: null }, finish, mode) }
        : layer);
    } else if (target.kind === "zone") {
      zones = zones.map(zone => zone.id === target.id
        ? { ...zone, appearance: withOfficialFinish(zone.appearance, finish, mode) }
        : zone);
    } else if (target.kind === "part") {
      const index = Number(target.id);
      const existing = exactPartZone({ ...recipe, zones }, target.id);
      if (existing) {
        zones = zones.map(zone => zone.id === existing.id
          ? { ...zone, appearance: withOfficialFinish(zone.appearance, finish, mode) }
          : zone);
      } else if (zones.length < MAX_ZONES) {
        const part = newZone(createId(), `Part ${index}`, "groups");
        zones.push({ ...part, groups: [index], appearance: withOfficialFinish(part.appearance, finish, mode) });
      }
    }
  }
  return layers === recipe.layers && zones === recipe.zones ? recipe : { ...recipe, layers, zones };
}

/** A custom colour replaces an official finish identity on every applied target. */
export function applyBulkCustomColour(
  recipe: DraftRecipe,
  custom: CustomColour,
  targets: readonly BulkPartTarget[],
  createId: () => string,
): DraftRecipe {
  let zones = [...(recipe.zones ?? [])];
  let layers = recipe.layers;
  for (const target of targets) {
    const mode = modeForFinish("PAINT", target, recipe);
    if (!mode) continue;
    const assignment = (appearance: LayerAppearance): LayerAppearance => {
      const next: LayerAppearance = {
        ...appearance,
        mode,
        finish_id: null,
        custom: { ...custom },
        colour_hex: custom.hex,
        ...(appearance.source_finish_id ? {} : appearance.finish_id ? {
          source_finish_id: appearance.finish_id,
          ...(appearance.mode !== "part" ? { source_finish_mode: appearance.mode } : {}),
        } : {}),
      };
      delete next.gradient;
      return next;
    };
    if (target.kind === "layer") {
      layers = layers.map(layer => layer.id === target.id
        ? { ...layer, appearance: assignment(layer.appearance ?? { mode: "part", finish_id: null, custom: null }) }
        : layer);
    } else if (target.kind === "zone") {
      zones = zones.map(zone => zone.id === target.id ? { ...zone, appearance: assignment(zone.appearance) } : zone);
    } else if (target.kind === "part") {
      const index = Number(target.id);
      const existing = exactPartZone({ ...recipe, zones }, target.id);
      if (existing) {
        zones = zones.map(zone => zone.id === existing.id ? { ...zone, appearance: assignment(zone.appearance) } : zone);
      } else if (zones.length < MAX_ZONES) {
        const part = newZone(createId(), `Part ${index}`, "groups");
        zones.push({ ...part, groups: [index], appearance: assignment(part.appearance) });
      }
    }
  }
  return layers === recipe.layers && zones === recipe.zones ? recipe : { ...recipe, layers, zones };
}

/** Resolve a copied part style against the visible, unlocked selected targets. */
export function resolveBulkPartStyleTargets(
  selection: readonly BulkPartTarget[],
  clip: PartStyleClip,
  parts: readonly (PartIdentity & { name?: string })[],
  hiddenIndices: readonly number[],
  recipe: DraftRecipe,
): BulkPartResolution {
  const hidden = new Set(hiddenIndices);
  const eligibleIndices: number[] = [];
  const excluded: BulkPartExclusion[] = [];

  for (const target of selection) {
    if (target.kind !== "part") {
      excluded.push({ target, reason: "unsupported_target" });
      continue;
    }
    const index = Number(target.id);
    if (!Number.isInteger(index) || index < 0 || !parts.some(part => part.index === index)) {
      excluded.push({ target, reason: "part_unavailable" });
    } else if (index === clip.sourceIndex) {
      excluded.push({ target, reason: "source_part" });
    } else if (parts.some(part => part.index === index && matchesPart(part, hidden))) {
      excluded.push({ target, reason: "hidden" });
    } else if (isColourLocked(recipe, { kind: "part", id: String(index) })) {
      excluded.push({ target, reason: "locked" });
    } else if (clip.material && !(recipe.zones ?? []).some(zone => zone.method === "groups" && zone.groups?.length === 1 && zone.groups[0] === index) && (recipe.zones?.length ?? 0) >= MAX_ZONES) {
      excluded.push({ target, reason: "zone_capacity" });
    } else {
      eligibleIndices.push(index);
    }
  }

  return { eligibleIndices: [...new Set(eligibleIndices)], excluded };
}
