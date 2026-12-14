import { matchesPart, type PartIdentity } from "./modelParts.ts";
import { isColourLocked, type PartStyleClip } from "./scopedColour.ts";
import { clearMemberPaint } from "./paintGroups.ts";
import { layerAppearance, newZone, type AppearanceMode, type CustomColour, type DraftRecipe, type LayerAppearance } from "./recipe.ts";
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
  reason: "unsupported_target" | "target_unavailable" | "hidden" | "locked" | "zone_capacity" | "raster_ink" | "unsupported_process" | "overlap";
}

export interface BulkFinishResolution {
  eligible: BulkPartTarget[];
  excluded: BulkFinishExclusion[];
}

export interface BulkOpacityResolution {
  eligibleLayerIds: string[];
  excluded: { target: BulkPartTarget; reason: "unsupported_target" | "target_unavailable" | "hidden" | "locked" }[];
}

export interface BulkRoughnessResolution {
  eligibleLayerIds: string[];
  excluded: { target: BulkPartTarget; reason: "unsupported_target" | "target_unavailable" | "hidden" | "locked" | "material_unassigned" }[];
}
export interface BulkLayerStyleResolution {
  eligibleLayerIds: string[];
  excluded: { target: BulkPartTarget; reason: "unsupported_target" | "target_unavailable" | "source_layer" | "hidden" | "locked" }[];
}
export interface BulkZoneStyleResolution {
  eligibleZoneIds: string[];
  excluded: { target: BulkPartTarget; reason: "unsupported_target" | "target_unavailable" | "source_zone" | "locked" }[];
}
export interface BulkPaintGroupStyleResolution {
  eligibleGroupIds: string[];
  excluded: { target: BulkPartTarget; reason: "unsupported_target" | "target_unavailable" | "source_group" | "locked" | "source_style_unassigned" | "hidden" | "raster_ink" | "overlap" }[];
}
export type BulkMetalnessResolution = BulkRoughnessResolution;
export interface BulkIorResolution {
  eligibleLayerIds: string[];
  excluded: { target: BulkPartTarget; reason: "unsupported_target" | "target_unavailable" | "hidden" | "locked" | "material_unassigned" | "not_dielectric" }[];
}

export interface BulkScopedMaterialResolution {
  eligible: BulkPartTarget[];
  excluded: { target: BulkPartTarget; reason: "unsupported_target" | "target_unavailable" | "hidden" | "locked" | "material_unassigned" | "duplicate_material_target" | "raster_ink" | "overlap" }[];
}

export interface LayerOpacityAssignment { id: string; opacity: number }
export interface LayerColourAssignment { id: string; hex: string }
export interface LayerRoughnessAssignment { id: string; roughness: number }
export interface LayerMetalnessAssignment { id: string; metalness: number }
export interface LayerIorAssignment { id: string; ior: number }
export interface LayerClearcoatAssignment { id: string; clearcoat: number }
export interface LayerClearcoatRoughnessAssignment { id: string; clearcoatRoughness: number }
export interface ScopedMaterialGradientAssignment {
  target: BulkPartTarget;
  opacity?: number;
  roughness?: number;
  metalness?: number;
  ior?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
}

function hasAssignedMaterial(appearance: LayerAppearance, availableFinishIds?: ReadonlySet<string>) {
  const finishId = appearance.finish_id ?? (appearance.source_finish_mode === appearance.mode ? appearance.source_finish_id : undefined);
  if (appearance.mode === "part") return false;
  if (appearance.custom) return true;
  if (!finishId) return false;
  return !availableFinishIds || availableFinishIds.has(finishId);
}

/** Resolve scalar-gradient targets to existing assigned part, layer, zone, or group-member appearances. */
export function resolveBulkScopedMaterialTargets(
  selection: readonly BulkPartTarget[],
  recipe: DraftRecipe,
  parts: readonly (PartIdentity & { name?: string })[],
  hiddenIndices: readonly number[],
  availableFinishIds?: ReadonlySet<string>,
  rasterLayerIds: ReadonlySet<string> = new Set(),
): BulkScopedMaterialResolution {
  const eligible: BulkPartTarget[] = [];
  const excluded: BulkScopedMaterialResolution["excluded"] = [];
  const hidden = new Set(hiddenIndices);
  const seenTargets = new Set<string>();
  const seenAppearances = new Set<string>();

  const selectedKeys = new Set(selection.map(target => `${target.kind}:${target.id}`));
  const resolveOne = (target: BulkPartTarget): { appearance?: LayerAppearance; storageKey?: string; reason?: BulkScopedMaterialResolution["excluded"][number]["reason"] } => {
    if (target.kind === "part") {
      const index = Number(target.id);
      const part = parts.find(item => item.index === index);
      if (!Number.isInteger(index) || !part) return { reason: "target_unavailable" };
      if (matchesPart(part, hidden)) return { reason: "hidden" };
      if (isColourLocked(recipe, target)) return { reason: "locked" };
      const zone = exactPartZone(recipe, target.id);
      if (zone && isColourLocked(recipe, { kind: "zone", id: zone.id })) return { reason: "locked" };
      return { appearance: zone?.appearance, storageKey: zone ? `zone:${zone.id}` : undefined };
    }
    if (target.kind === "zone") {
      const zone = recipe.zones?.find(item => item.id === target.id);
      if (!zone) return { reason: "target_unavailable" };
      if (isColourLocked(recipe, target)) return { reason: "locked" };
      return { appearance: zone.appearance, storageKey: `zone:${zone.id}` };
    }
    if (target.kind === "layer") {
      const layer = recipe.layers.find(item => item.id === target.id);
      if (!layer) return { reason: "target_unavailable" };
      if (!layer.visible) return { reason: "hidden" };
      if (isColourLocked(recipe, target)) return { reason: "locked" };
      if (rasterLayerIds.has(target.id)) return { reason: "raster_ink" };
      return { appearance: layerAppearance(layer), storageKey: `layer:${layer.id}` };
    }
    return { reason: "unsupported_target" };
  };

  for (const target of selection) {
    const key = `${target.kind}:${target.id}`;
    if (seenTargets.has(key)) continue;
    seenTargets.add(key);
    if (target.kind === "group") {
      const group = recipe.paint_groups?.find(item => item.id === target.id);
      if (!group || !group.members.length) { excluded.push({ target, reason: "target_unavailable" }); continue; }
      if (isColourLocked(recipe, target)) { excluded.push({ target, reason: "locked" }); continue; }
      if (group.members.some(member => selectedKeys.has(`${member.kind}:${member.id}`))) { excluded.push({ target, reason: "overlap" }); continue; }
      const members = group.members.map(member => ({ kind: member.kind, id: member.id }));
      const resolved = members.map(member => ({ member, result: resolveOne(member) }));
      const invalid = resolved.find(({ result }) => result.reason || !result.appearance || !hasAssignedMaterial(result.appearance, availableFinishIds));
      if (invalid) {
        excluded.push({ target, reason: invalid.result.reason ?? "material_unassigned" });
        continue;
      }
      const duplicate = resolved.find(({ result }) => result.storageKey && seenAppearances.has(result.storageKey));
      if (duplicate) { excluded.push({ target, reason: "duplicate_material_target" }); continue; }
      for (const { member, result } of resolved) {
        if (result.storageKey) seenAppearances.add(result.storageKey);
        eligible.push(member);
      }
      continue;
    }
    const result = resolveOne(target);
    if (result.reason) { excluded.push({ target, reason: result.reason }); continue; }
    if (!result.appearance || !hasAssignedMaterial(result.appearance, availableFinishIds)) { excluded.push({ target, reason: "material_unassigned" }); continue; }
    if (result.storageKey && seenAppearances.has(result.storageKey)) { excluded.push({ target, reason: "duplicate_material_target" }); continue; }
    if (result.storageKey) seenAppearances.add(result.storageKey);
    eligible.push(target);
  }
  return { eligible, excluded };
}

/** Linearly interpolate one scalar into a discrete value for each selected target. */
export function planScopedMaterialScalarGradient(
  targets: readonly BulkPartTarget[], parameter: "opacity" | "roughness" | "metalness" | "ior" | "clearcoat" | "clearcoatRoughness", from: number, to: number, reverse = false,
): ScopedMaterialGradientAssignment[] {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
  const min = parameter === "ior" ? 1 : 0;
  const max = parameter === "ior" ? 2.333 : 1;
  return targets.map((target, index) => ({
    target: { ...target },
    [parameter]: clamp(targets.length < 2 ? from : from + (to - from) * (reverse ? targets.length - 1 - index : index) / (targets.length - 1), min, max),
  }));
}

function scopedAppearanceForTarget(recipe: DraftRecipe, target: BulkPartTarget): LayerAppearance | undefined {
  if (target.kind === "zone") return recipe.zones?.find(zone => zone.id === target.id)?.appearance;
  if (target.kind === "part") return exactPartZone(recipe, target.id)?.appearance;
  const layer = target.kind === "layer" ? recipe.layers.find(item => item.id === target.id) : undefined;
  return layer ? layerAppearance(layer) : undefined;
}

export type ScopedGradientParameterSkip = "not_dielectric" | "clearcoat_inactive";

/** Explain conditional material parameters omitted from an otherwise eligible target. */
export function scopedGradientParameterSkips(
  target: BulkPartTarget,
  recipe: DraftRecipe,
  finishMetalness: ReadonlyMap<string, number>,
  finishClearcoat: ReadonlyMap<string, number>,
  plannedMetalness?: ReadonlyMap<string, number>,
  plannedClearcoat?: ReadonlyMap<string, number>,
): ScopedGradientParameterSkip[] {
  const appearance = scopedAppearanceForTarget(recipe, target);
  if (!appearance) return [];
  const finishId = appearance.finish_id ?? (appearance.source_finish_mode === appearance.mode ? appearance.source_finish_id : undefined);
  const metalness = plannedMetalness?.get(`${target.kind}:${target.id}`)
    ?? appearance.metalness_override
    ?? (finishId ? finishMetalness.get(finishId) ?? 1 : 0);
  const clearcoat = plannedClearcoat?.get(`${target.kind}:${target.id}`)
    ?? appearance.clearcoat_override
    ?? (finishId ? finishClearcoat.get(finishId) ?? 0 : 0);
  const skips: ScopedGradientParameterSkip[] = [];
  if (metalness >= 1) skips.push("not_dielectric");
  if (clearcoat <= 0) skips.push("clearcoat_inactive");
  return skips;
}

/** IOR changes the dielectric BRDF only; never offer it for a conductor selection. */
export function resolveBulkScopedIorTargets(
  targets: readonly BulkPartTarget[],
  recipe: DraftRecipe,
  finishMetalness: ReadonlyMap<string, number>,
  plannedMetalness?: ReadonlyMap<string, number>,
): BulkPartTarget[] {
  return targets.filter(target => {
    const appearance = scopedAppearanceForTarget(recipe, target);
    if (!appearance) return false;
    const planned = plannedMetalness?.get(`${target.kind}:${target.id}`);
    if (planned !== undefined) return planned < 1;
    const finishId = appearance.finish_id ?? (appearance.source_finish_mode === appearance.mode ? appearance.source_finish_id : undefined);
    const metalness = appearance.metalness_override ?? (finishId ? finishMetalness.get(finishId) ?? 1 : 0);
    return metalness < 1;
  });
}

/** Coat roughness is meaningful only for surfaces whose clearcoat BRDF is active. */
export function resolveBulkScopedClearcoatRoughnessTargets(
  targets: readonly BulkPartTarget[],
  recipe: DraftRecipe,
  finishClearcoat: ReadonlyMap<string, number>,
  plannedClearcoat?: ReadonlyMap<string, number>,
): BulkPartTarget[] {
  return targets.filter(target => {
    const appearance = scopedAppearanceForTarget(recipe, target);
    if (!appearance) return false;
    const planned = plannedClearcoat?.get(`${target.kind}:${target.id}`);
    if (planned !== undefined) return planned > 0;
    const finishId = appearance.finish_id ?? (appearance.source_finish_mode === appearance.mode ? appearance.source_finish_id : undefined);
    return (appearance.clearcoat_override ?? (finishId ? finishClearcoat.get(finishId) ?? 0 : 0)) > 0;
  });
}

/** Resolve layer-opacity edits; scoped part/zone opacity uses material appearances. */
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

/** Roughness is offered only for visible, unlocked layers with an assigned material. */
export function resolveBulkLayerRoughnessTargets(selection: readonly BulkPartTarget[], recipe: DraftRecipe, availableFinishIds?: ReadonlySet<string>): BulkRoughnessResolution {
  const eligibleLayerIds: string[] = [];
  const excluded: BulkRoughnessResolution["excluded"] = [];
  const seen = new Set<string>();
  for (const target of selection) {
    const key = `${target.kind}:${target.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (target.kind !== "layer") { excluded.push({ target, reason: "unsupported_target" }); continue; }
    const layer = recipe.layers.find(item => item.id === target.id);
    if (!layer) { excluded.push({ target, reason: "target_unavailable" }); continue; }
    if (!layer.visible) { excluded.push({ target, reason: "hidden" }); continue; }
    if (isColourLocked(recipe, target)) { excluded.push({ target, reason: "locked" }); continue; }
    const appearance = layerAppearance(layer);
    const finishId = appearance.finish_id ?? (appearance.source_finish_mode === appearance.mode ? appearance.source_finish_id : undefined);
    const finishUnavailable = !!finishId && !!availableFinishIds && !availableFinishIds.has(finishId);
    if (appearance.mode === "part" || (!appearance.custom && !finishId) || finishUnavailable) {
      excluded.push({ target, reason: "material_unassigned" });
      continue;
    }
    eligibleLayerIds.push(layer.id);
  }
  const order = new Map(recipe.layers.map((layer, index) => [layer.id, index]));
  eligibleLayerIds.sort((a, b) => (order.get(a) ?? Number.MAX_SAFE_INTEGER) - (order.get(b) ?? Number.MAX_SAFE_INTEGER));
  return { eligibleLayerIds, excluded };
}

export const resolveBulkLayerMetalnessTargets = resolveBulkLayerRoughnessTargets;

/** Resolve copied layer appearances only to compatible, selected, visible, unlocked layers. */
export function resolveBulkLayerStyleTargets(sourceId: string, selection: readonly BulkPartTarget[], recipe: DraftRecipe): BulkLayerStyleResolution {
  const eligibleLayerIds: string[] = [];
  const excluded: BulkLayerStyleResolution["excluded"] = [];
  const seen = new Set<string>();
  for (const target of selection) {
    const key = `${target.kind}:${target.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (target.kind !== "layer") { excluded.push({ target, reason: "unsupported_target" }); continue; }
    const layer = recipe.layers.find(item => item.id === target.id);
    if (!layer) { excluded.push({ target, reason: "target_unavailable" }); continue; }
    if (target.id === sourceId) { excluded.push({ target, reason: "source_layer" }); continue; }
    if (!layer.visible) { excluded.push({ target, reason: "hidden" }); continue; }
    if (isColourLocked(recipe, target)) { excluded.push({ target, reason: "locked" }); continue; }
    eligibleLayerIds.push(layer.id);
  }
  const order = new Map(recipe.layers.map((layer, index) => [layer.id, index]));
  eligibleLayerIds.sort((a, b) => (order.get(a) ?? Number.MAX_SAFE_INTEGER) - (order.get(b) ?? Number.MAX_SAFE_INTEGER));
  return { eligibleLayerIds, excluded };
}

/** Resolve copied zone appearances only to selected, unlocked zones; their geometry is never copied. */
export function resolveBulkZoneStyleTargets(sourceId: string, selection: readonly BulkPartTarget[], recipe: DraftRecipe): BulkZoneStyleResolution {
  const eligibleZoneIds: string[] = [];
  const excluded: BulkZoneStyleResolution["excluded"] = [];
  const seen = new Set<string>();
  for (const target of selection) {
    const key = `${target.kind}:${target.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (target.kind !== "zone") { excluded.push({ target, reason: "unsupported_target" }); continue; }
    const zone = recipe.zones?.find(item => item.id === target.id);
    if (!zone) { excluded.push({ target, reason: "target_unavailable" }); continue; }
    if (target.id === sourceId) { excluded.push({ target, reason: "source_zone" }); continue; }
    if (isColourLocked(recipe, target)) { excluded.push({ target, reason: "locked" }); continue; }
    eligibleZoneIds.push(zone.id);
  }
  const order = new Map((recipe.zones ?? []).map((zone, index) => [zone.id, index]));
  eligibleZoneIds.sort((a, b) => (order.get(a) ?? Number.MAX_SAFE_INTEGER) - (order.get(b) ?? Number.MAX_SAFE_INTEGER));
  return { eligibleZoneIds, excluded };
}

/** Resolve group-level fill copying without changing target membership or child ordering. */
export function resolveBulkPaintGroupStyleTargets(
  sourceId: string,
  selection: readonly BulkPartTarget[],
  recipe: DraftRecipe,
  parts: readonly (PartIdentity & { name?: string })[] = [],
  hiddenIndices: readonly number[] = [],
  rasterLayerIds: ReadonlySet<string> = new Set(),
): BulkPaintGroupStyleResolution {
  const eligibleGroupIds: string[] = [];
  const excluded: BulkPaintGroupStyleResolution["excluded"] = [];
  const source = recipe.paint_groups?.find(group => group.id === sourceId);
  const seen = new Set<string>();
  const selectedKeys = new Set(selection.map(target => `${target.kind}:${target.id}`));
  const hidden = new Set(hiddenIndices);
  for (const target of selection) {
    const key = `${target.kind}:${target.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (target.kind !== "group") { excluded.push({ target, reason: "unsupported_target" }); continue; }
    const group = recipe.paint_groups?.find(item => item.id === target.id);
    if (!group) { excluded.push({ target, reason: "target_unavailable" }); continue; }
    if (target.id === sourceId) { excluded.push({ target, reason: "source_group" }); continue; }
    if (isColourLocked(recipe, target)) { excluded.push({ target, reason: "locked" }); continue; }
    if (!source || (!source.colour_hex && !source.gradient)) { excluded.push({ target, reason: "source_style_unassigned" }); continue; }
    if (group.members.some(member => selectedKeys.has(`${member.kind}:${member.id}`))) { excluded.push({ target, reason: "overlap" }); continue; }
    const unavailableMember = group.members.some(member => member.kind === "part"
      ? !parts.some(part => String(part.index) === member.id)
      : !recipe.layers.some(layer => layer.id === member.id));
    if (!group.members.length || unavailableMember) { excluded.push({ target, reason: "target_unavailable" }); continue; }
    const hiddenMember = group.members.some(member => member.kind === "part"
      ? (() => { const part = parts.find(item => String(item.index) === member.id); return !part || matchesPart(part, hidden); })()
      : recipe.layers.find(layer => layer.id === member.id)?.visible === false);
    if (hiddenMember) { excluded.push({ target, reason: "hidden" }); continue; }
    const lockedMember = group.members.some(member => isColourLocked(recipe, member)
      || member.kind === "part" && (() => { const zone = exactPartZone(recipe, member.id); return !!zone && isColourLocked(recipe, { kind: "zone", id: zone.id }); })());
    if (lockedMember) { excluded.push({ target, reason: "locked" }); continue; }
    if (group.members.some(member => member.kind === "layer" && rasterLayerIds.has(member.id))) { excluded.push({ target, reason: "raster_ink" }); continue; }
    eligibleGroupIds.push(group.id);
  }
  const order = new Map((recipe.paint_groups ?? []).map((group, index) => [group.id, index]));
  eligibleGroupIds.sort((a, b) => (order.get(a) ?? Number.MAX_SAFE_INTEGER) - (order.get(b) ?? Number.MAX_SAFE_INTEGER));
  return { eligibleGroupIds, excluded };
}

/** Copy only a group's own colour/gradient; preserve target name and members. */
export function applyBulkPaintGroupStyle(recipe: DraftRecipe, sourceId: string, targetIds: readonly string[]): DraftRecipe {
  const source = recipe.paint_groups?.find(group => group.id === sourceId);
  if (!source || (!source.colour_hex && !source.gradient) || !targetIds.length) return recipe;
  const targets = new Set(targetIds.filter(id => id !== sourceId));
  if (!targets.size) return recipe;
  let next = {
    ...recipe,
    paint_groups: recipe.paint_groups!.map(group => {
      if (!targets.has(group.id)) return group;
      const copied = { ...group };
      delete copied.colour_hex;
      delete copied.gradient;
      delete copied.gradient_mode;
      if (source.colour_hex) copied.colour_hex = source.colour_hex;
      if (source.gradient) copied.gradient = { ...source.gradient, ...(source.gradient.brightness ? { brightness: { ...source.gradient.brightness } } : {}) };
      if (source.gradient_mode === "members" && copied.gradient) copied.gradient_mode = "members";
      return copied;
    }),
  };
  if (source.colour_hex || source.gradient) {
    for (const id of targets) {
      const group = next.paint_groups.find(item => item.id === id);
      if (group) next = clearMemberPaint(next, group);
    }
  }
  return next;
}

/** Dielectric IOR is only exposed where its MeshPhysicalMaterial binding affects the BRDF. */
export function resolveBulkLayerIorTargets(selection: readonly BulkPartTarget[], recipe: DraftRecipe, finishMetalness: ReadonlyMap<string, number>, availableFinishIds: ReadonlySet<string>): BulkIorResolution {
  const eligibleLayerIds: string[] = [];
  const excluded: BulkIorResolution["excluded"] = [];
  const seen = new Set<string>();
  for (const target of selection) {
    const key = `${target.kind}:${target.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (target.kind !== "layer") { excluded.push({ target, reason: "unsupported_target" }); continue; }
    const layer = recipe.layers.find(item => item.id === target.id);
    if (!layer) { excluded.push({ target, reason: "target_unavailable" }); continue; }
    if (!layer.visible) { excluded.push({ target, reason: "hidden" }); continue; }
    if (isColourLocked(recipe, target)) { excluded.push({ target, reason: "locked" }); continue; }
    const appearance = layerAppearance(layer);
    const finishId = appearance.finish_id ?? (appearance.source_finish_mode === appearance.mode ? appearance.source_finish_id : undefined);
    if (appearance.mode === "part" || (!appearance.custom && !finishId) || finishId && !availableFinishIds.has(finishId)) {
      excluded.push({ target, reason: "material_unassigned" });
      continue;
    }
    const effectiveMetalness = appearance.metalness_override ?? (finishId ? finishMetalness.get(finishId) ?? 1 : 0);
    if (effectiveMetalness >= 1) { excluded.push({ target, reason: "not_dielectric" }); continue; }
    eligibleLayerIds.push(layer.id);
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

export function planLayerRoughnessGradient(layerIds: readonly string[], from: number, to: number, reverse = false): LayerRoughnessAssignment[] {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
  const ordered = reverse ? [...layerIds].reverse() : [...layerIds];
  return ordered.map((id, index) => ({ id, roughness: clamp(ordered.length < 2 ? from : from + (to - from) * index / (ordered.length - 1), 0, 1) }));
}

export function planLayerMetalnessGradient(layerIds: readonly string[], from: number, to: number, reverse = false): LayerMetalnessAssignment[] {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
  const ordered = reverse ? [...layerIds].reverse() : [...layerIds];
  return ordered.map((id, index) => ({ id, metalness: clamp(ordered.length < 2 ? from : from + (to - from) * index / (ordered.length - 1), 0, 1) }));
}

export function planLayerIorGradient(layerIds: readonly string[], from: number, to: number, reverse = false): LayerIorAssignment[] {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
  const ordered = reverse ? [...layerIds].reverse() : [...layerIds];
  return ordered.map((id, index) => ({ id, ior: clamp(ordered.length < 2 ? from : from + (to - from) * index / (ordered.length - 1), 1, 2.333) }));
}

export function planLayerClearcoatGradient(layerIds: readonly string[], from: number, to: number, reverse = false): LayerClearcoatAssignment[] {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
  const ordered = reverse ? [...layerIds].reverse() : [...layerIds];
  return ordered.map((id, index) => ({ id, clearcoat: clamp(ordered.length < 2 ? from : from + (to - from) * index / (ordered.length - 1), 0, 1) }));
}

export function planLayerClearcoatRoughnessGradient(layerIds: readonly string[], from: number, to: number, reverse = false): LayerClearcoatRoughnessAssignment[] {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
  const ordered = reverse ? [...layerIds].reverse() : [...layerIds];
  return ordered.map((id, index) => ({ id, clearcoatRoughness: clamp(ordered.length < 2 ? from : from + (to - from) * index / (ordered.length - 1), 0, 1) }));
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

export function applyBulkLayerRoughness(recipe: DraftRecipe, assignments: readonly LayerRoughnessAssignment[]): DraftRecipe {
  const targets = new Map(assignments.filter(item => Number.isFinite(item.roughness) && item.roughness >= 0 && item.roughness <= 1).map(item => [item.id, item.roughness]));
  if (!targets.size) return recipe;
  let changed = false;
  const layers = recipe.layers.map(layer => {
    const roughness = targets.get(layer.id);
    const prior = layerAppearance(layer);
    const hasMaterial = prior.mode !== "part" && (!!prior.finish_id || !!prior.custom || prior.source_finish_mode === prior.mode && !!prior.source_finish_id);
    if (roughness === undefined || !layer.visible || isColourLocked(recipe, { kind: "layer", id: layer.id }) || !hasMaterial || (prior.roughness_override === roughness && !prior.finish_id)) return layer;
    const sourceId = prior.finish_id ?? prior.source_finish_id;
    const appearance: LayerAppearance = {
      ...prior,
      finish_id: null,
      ...(sourceId ? { source_finish_id: sourceId, source_finish_mode: prior.finish_id ? prior.mode : prior.source_finish_mode ?? prior.mode } : {}),
      roughness_override: roughness,
    };
    changed = true;
    return { ...layer, appearance };
  });
  return changed ? { ...recipe, layers } : recipe;
}

export function applyBulkLayerMetalness(recipe: DraftRecipe, assignments: readonly LayerMetalnessAssignment[]): DraftRecipe {
  const targets = new Map(assignments.filter(item => Number.isFinite(item.metalness) && item.metalness >= 0 && item.metalness <= 1).map(item => [item.id, item.metalness]));
  if (!targets.size) return recipe;
  let changed = false;
  const layers = recipe.layers.map(layer => {
    const metalness = targets.get(layer.id);
    const prior = layerAppearance(layer);
    const hasMaterial = prior.mode !== "part" && (!!prior.finish_id || !!prior.custom || prior.source_finish_mode === prior.mode && !!prior.source_finish_id);
    if (metalness === undefined || !layer.visible || isColourLocked(recipe, { kind: "layer", id: layer.id }) || !hasMaterial || (prior.metalness_override === metalness && !prior.finish_id)) return layer;
    const sourceId = prior.finish_id ?? prior.source_finish_id;
    const appearance: LayerAppearance = {
      ...prior,
      finish_id: null,
      ...(sourceId ? { source_finish_id: sourceId, source_finish_mode: prior.finish_id ? prior.mode : prior.source_finish_mode ?? prior.mode } : {}),
      metalness_override: metalness,
    };
    changed = true;
    return { ...layer, appearance };
  });
  return changed ? { ...recipe, layers } : recipe;
}

export function applyBulkLayerIor(recipe: DraftRecipe, assignments: readonly LayerIorAssignment[]): DraftRecipe {
  const targets = new Map(assignments.filter(item => Number.isFinite(item.ior) && item.ior >= 1 && item.ior <= 2.333).map(item => [item.id, item.ior]));
  if (!targets.size) return recipe;
  let changed = false;
  const layers = recipe.layers.map(layer => {
    const ior = targets.get(layer.id);
    const prior = layerAppearance(layer);
    const hasMaterial = prior.mode !== "part" && (!!prior.finish_id || !!prior.custom || prior.source_finish_mode === prior.mode && !!prior.source_finish_id);
    if (ior === undefined || !layer.visible || isColourLocked(recipe, { kind: "layer", id: layer.id }) || !hasMaterial || (prior.ior_override === ior && !prior.finish_id)) return layer;
    const sourceId = prior.finish_id ?? prior.source_finish_id;
    const appearance: LayerAppearance = {
      ...prior,
      finish_id: null,
      ...(sourceId ? { source_finish_id: sourceId, source_finish_mode: prior.finish_id ? prior.mode : prior.source_finish_mode ?? prior.mode } : {}),
      ior_override: ior,
    };
    changed = true;
    return { ...layer, appearance };
  });
  return changed ? { ...recipe, layers } : recipe;
}

function applyLayerScalarOverride<T extends "clearcoat_override" | "clearcoat_roughness_override">(
  recipe: DraftRecipe,
  assignments: readonly { id: string; value: number }[],
  key: T,
): DraftRecipe {
  const targets = new Map(assignments.filter(item => Number.isFinite(item.value) && item.value >= 0 && item.value <= 1).map(item => [item.id, item.value]));
  if (!targets.size) return recipe;
  let changed = false;
  const layers = recipe.layers.map(layer => {
    const value = targets.get(layer.id);
    const prior = layerAppearance(layer);
    const hasMaterial = prior.mode !== "part" && (!!prior.finish_id || !!prior.custom || prior.source_finish_mode === prior.mode && !!prior.source_finish_id);
    if (value === undefined || !layer.visible || isColourLocked(recipe, { kind: "layer", id: layer.id }) || !hasMaterial || (prior[key] === value && !prior.finish_id)) return layer;
    const sourceId = prior.finish_id ?? prior.source_finish_id;
    const appearance: LayerAppearance = {
      ...prior,
      finish_id: null,
      ...(sourceId ? { source_finish_id: sourceId, source_finish_mode: prior.finish_id ? prior.mode : prior.source_finish_mode ?? prior.mode } : {}),
      [key]: value,
    };
    changed = true;
    return { ...layer, appearance };
  });
  return changed ? { ...recipe, layers } : recipe;
}

export function applyBulkLayerClearcoat(recipe: DraftRecipe, assignments: readonly LayerClearcoatAssignment[]): DraftRecipe {
  return applyLayerScalarOverride(recipe, assignments.map(({ id, clearcoat }) => ({ id, value: clearcoat })), "clearcoat_override");
}

export function applyBulkLayerClearcoatRoughness(recipe: DraftRecipe, assignments: readonly LayerClearcoatRoughnessAssignment[]): DraftRecipe {
  return applyLayerScalarOverride(recipe, assignments.map(({ id, clearcoatRoughness }) => ({ id, value: clearcoatRoughness })), "clearcoat_roughness_override");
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

export function applyBulkLayerAppearanceGradient(recipe: DraftRecipe, colours: readonly LayerColourAssignment[], opacities: readonly LayerOpacityAssignment[] = [], roughness: readonly LayerRoughnessAssignment[] = [], metalness: readonly LayerMetalnessAssignment[] = [], ior: readonly LayerIorAssignment[] = [], clearcoat: readonly LayerClearcoatAssignment[] = [], clearcoatRoughness: readonly LayerClearcoatRoughnessAssignment[] = []): DraftRecipe {
  return applyBulkLayerClearcoatRoughness(applyBulkLayerClearcoat(applyBulkLayerIor(applyBulkLayerMetalness(applyBulkLayerRoughness(applyBulkLayerOpacity(applyBulkLayerColours(recipe, colours), opacities), roughness), metalness), ior), clearcoat), clearcoatRoughness);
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

/** Apply discrete scalar values to existing part/zone appearances in one recipe update. */
export function applyBulkScopedMaterialGradient(recipe: DraftRecipe, assignments: readonly ScopedMaterialGradientAssignment[]): DraftRecipe {
  const values = new Map<string, ScopedMaterialGradientAssignment>();
  for (const assignment of assignments) {
    if (assignment.target.kind !== "part" && assignment.target.kind !== "zone" && assignment.target.kind !== "layer") continue;
    if (assignment.opacity !== undefined && (!Number.isFinite(assignment.opacity) || assignment.opacity < 0 || assignment.opacity > 1)) continue;
    if (assignment.roughness !== undefined && (!Number.isFinite(assignment.roughness) || assignment.roughness < 0 || assignment.roughness > 1)) continue;
    if (assignment.metalness !== undefined && (!Number.isFinite(assignment.metalness) || assignment.metalness < 0 || assignment.metalness > 1)) continue;
    if (assignment.ior !== undefined && (!Number.isFinite(assignment.ior) || assignment.ior < 1 || assignment.ior > 2.333)) continue;
    if (assignment.clearcoat !== undefined && (!Number.isFinite(assignment.clearcoat) || assignment.clearcoat < 0 || assignment.clearcoat > 1)) continue;
    if (assignment.clearcoatRoughness !== undefined && (!Number.isFinite(assignment.clearcoatRoughness) || assignment.clearcoatRoughness < 0 || assignment.clearcoatRoughness > 1)) continue;
    if (assignment.opacity === undefined && assignment.roughness === undefined && assignment.metalness === undefined && assignment.ior === undefined && assignment.clearcoat === undefined && assignment.clearcoatRoughness === undefined) continue;
    values.set(`${assignment.target.kind}:${assignment.target.id}`, assignment);
  }
  if (!values.size) return recipe;

  const changedZones = [...(recipe.zones ?? [])];
  let changedLayers = recipe.layers;
  let changed = false;
  for (const assignment of values.values()) {
    if (assignment.target.kind === "layer") {
      const layer = changedLayers.find(item => item.id === assignment.target.id);
      if (!layer || !layer.visible || isColourLocked(recipe, assignment.target)) continue;
      const prior = layerAppearance(layer);
      if (!hasAssignedMaterial(prior)) continue;
      const changesAppearance = prior.finish_id != null
        || assignment.roughness !== undefined && prior.roughness_override !== assignment.roughness
        || assignment.metalness !== undefined && prior.metalness_override !== assignment.metalness
        || assignment.opacity !== undefined && prior.opacity_override !== assignment.opacity
        || assignment.ior !== undefined && prior.ior_override !== assignment.ior
        || assignment.clearcoat !== undefined && prior.clearcoat_override !== assignment.clearcoat
        || assignment.clearcoatRoughness !== undefined && prior.clearcoat_roughness_override !== assignment.clearcoatRoughness;
      if (!changesAppearance) continue;
      const sourceId = prior.finish_id ?? prior.source_finish_id;
      const sourceMode = prior.finish_id ? prior.mode : prior.source_finish_mode;
      const appearance: LayerAppearance = {
        ...prior,
        finish_id: null,
        ...(sourceId && sourceMode ? { source_finish_id: sourceId, source_finish_mode: sourceMode } : {}),
        ...(assignment.opacity !== undefined ? { opacity_override: assignment.opacity } : {}),
        ...(assignment.roughness !== undefined ? { roughness_override: assignment.roughness } : {}),
        ...(assignment.metalness !== undefined ? { metalness_override: assignment.metalness } : {}),
        ...(assignment.ior !== undefined ? { ior_override: assignment.ior } : {}),
        ...(assignment.clearcoat !== undefined ? { clearcoat_override: assignment.clearcoat } : {}),
        ...(assignment.clearcoatRoughness !== undefined ? { clearcoat_roughness_override: assignment.clearcoatRoughness } : {}),
      };
      changedLayers = changedLayers.map(item => item.id === layer.id ? { ...item, appearance } : item);
      changed = true;
      continue;
    }
    const zone = assignment.target.kind === "zone"
      ? changedZones.find(item => item.id === assignment.target.id)
      : exactPartZone({ ...recipe, zones: changedZones }, assignment.target.id);
    if (!zone || !hasAssignedMaterial(zone.appearance)) continue;
    const prior = zone.appearance;
    const changesAppearance = prior.finish_id !== null && prior.finish_id !== undefined
      || assignment.roughness !== undefined && prior.roughness_override !== assignment.roughness
      || assignment.metalness !== undefined && prior.metalness_override !== assignment.metalness
      || assignment.opacity !== undefined && prior.opacity_override !== assignment.opacity
      || assignment.ior !== undefined && prior.ior_override !== assignment.ior
      || assignment.clearcoat !== undefined && prior.clearcoat_override !== assignment.clearcoat
      || assignment.clearcoatRoughness !== undefined && prior.clearcoat_roughness_override !== assignment.clearcoatRoughness;
    if (!changesAppearance) continue;
    const sourceId = prior.finish_id ?? prior.source_finish_id;
    const sourceMode = prior.finish_id ? prior.mode : prior.source_finish_mode;
    const next: LayerAppearance = {
      ...prior,
      finish_id: null,
      ...(sourceId && sourceMode ? { source_finish_id: sourceId, source_finish_mode: sourceMode } : {}),
      ...(assignment.opacity !== undefined ? { opacity_override: assignment.opacity } : {}),
      ...(assignment.roughness !== undefined ? { roughness_override: assignment.roughness } : {}),
      ...(assignment.metalness !== undefined ? { metalness_override: assignment.metalness } : {}),
      ...(assignment.ior !== undefined ? { ior_override: assignment.ior } : {}),
      ...(assignment.clearcoat !== undefined ? { clearcoat_override: assignment.clearcoat } : {}),
      ...(assignment.clearcoatRoughness !== undefined ? { clearcoat_roughness_override: assignment.clearcoatRoughness } : {}),
    };
    const index = changedZones.findIndex(item => item.id === zone.id);
    if (index >= 0) {
      changedZones[index] = { ...zone, appearance: next };
      changed = true;
    }
  }
  return changed ? { ...recipe, zones: changedZones, layers: changedLayers } : recipe;
}

/** Validate a public finish against every selected target before an atomic apply. */
export function resolveBulkFinishTargets(
  selection: readonly BulkPartTarget[],
  finish: BulkFinish,
  parts: readonly (PartIdentity & { name?: string })[],
  hiddenIndices: readonly number[],
  recipe: DraftRecipe,
  rasterLayerIds: ReadonlySet<string> = new Set(),
  allowGroupCustomColour = false,
): BulkFinishResolution {
  const eligible: BulkPartTarget[] = [];
  const excluded: BulkFinishExclusion[] = [];
  const hidden = new Set(hiddenIndices);
  let zoneSlots = Math.max(0, MAX_ZONES - (recipe.zones?.length ?? 0));
  const seen = new Set<string>();
  const selectedKeys = new Set(selection.map(target => `${target.kind}:${target.id}`));

  for (const target of selection) {
    const key = `${target.kind}:${target.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (target.kind === "group") {
      const group = recipe.paint_groups?.find(item => item.id === target.id);
      const isCustomGroupFill = allowGroupCustomColour && finish.id === "" && finish.processCode === "PAINT";
      if (!group || !group.members.length) { excluded.push({ target, reason: "target_unavailable" }); continue; }
      if (!isCustomGroupFill && (!finish.id || !modeForFinish(finish.processCode, target, recipe))) { excluded.push({ target, reason: "unsupported_target" }); continue; }
      if (isColourLocked(recipe, target)) { excluded.push({ target, reason: "locked" }); continue; }
      if (group.members.some(member => selectedKeys.has(`${member.kind}:${member.id}`))) { excluded.push({ target, reason: "overlap" }); continue; }
      let unavailableMember = false;
      let hiddenMember = false;
      let lockedMember = false;
      let rasterMember = false;
      let unsupportedMember = false;
      let requiredZoneSlots = 0;
      for (const member of group.members) {
        if (member.kind === "part") {
          const part = parts.find(item => String(item.index) === member.id);
          const existingZone = exactPartZone(recipe, member.id);
          if (!part) unavailableMember = true;
          else if (matchesPart(part, hidden)) hiddenMember = true;
          if (!modeForFinish(finish.processCode, member, recipe) && !isCustomGroupFill) unsupportedMember = true;
          if (isColourLocked(recipe, member) || existingZone && isColourLocked(recipe, { kind: "zone", id: existingZone.id })) lockedMember = true;
          if (!existingZone) requiredZoneSlots += 1;
        } else if (member.kind === "layer") {
          const layer = recipe.layers.find(item => item.id === member.id);
          if (!layer) unavailableMember = true;
          else if (layer.visible === false) hiddenMember = true;
          if (!modeForFinish(finish.processCode, member, recipe) && !isCustomGroupFill) unsupportedMember = true;
          if (isColourLocked(recipe, member)) lockedMember = true;
          if (finish.processCode === "PAINT" && rasterLayerIds.has(member.id)) rasterMember = true;
        } else unavailableMember = true;
      }
      if (unavailableMember) excluded.push({ target, reason: "target_unavailable" });
      else if (hiddenMember) excluded.push({ target, reason: "hidden" });
      else if (lockedMember) excluded.push({ target, reason: "locked" });
      else if (rasterMember) excluded.push({ target, reason: "raster_ink" });
      else if (unsupportedMember) excluded.push({ target, reason: "unsupported_process" });
      else if (!isCustomGroupFill && requiredZoneSlots > zoneSlots) excluded.push({ target, reason: "zone_capacity" });
      else {
        if (!isCustomGroupFill) zoneSlots -= requiredZoneSlots;
        eligible.push(target);
      }
      continue;
    }
    if (!modeForFinish(finish.processCode, target, recipe)) {
      excluded.push({ target, reason: "unsupported_process" });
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
  delete next.opacity_override;
  delete next.roughness_override;
  delete next.metalness_override;
  delete next.ior_override;
  delete next.clearcoat_override;
  delete next.clearcoat_roughness_override;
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
  const groupIds = new Set<string>();
  const expandedTargets = targets.flatMap(target => {
    if (target.kind !== "group") return [target];
    const group = recipe.paint_groups?.find(item => item.id === target.id);
    if (!group) return [];
    groupIds.add(group.id);
    return group.members.map(member => ({ kind: member.kind, id: member.id }));
  });
  for (const target of expandedTargets) {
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
  let paintGroups = recipe.paint_groups;
  if (groupIds.size && paintGroups) {
    paintGroups = paintGroups.map(group => {
      if (!groupIds.has(group.id)) return group;
      const next = { ...group };
      delete next.colour_hex;
      delete next.gradient;
      delete next.gradient_mode;
      return next;
    });
  }
  if (layers === recipe.layers && zones === recipe.zones && paintGroups === recipe.paint_groups) return recipe;
  let next = { ...recipe, layers, zones, ...(paintGroups ? { paint_groups: paintGroups } : {}) };
  for (const groupId of groupIds) {
    const group = next.paint_groups?.find(item => item.id === groupId);
    if (group) next = clearMemberPaint(next, group);
  }
  return next;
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
  let paintGroups = [...(recipe.paint_groups ?? [])];
  const groupsToClearMemberPaint: string[] = [];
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
    } else if (target.kind === "group") {
      const group = paintGroups.find(item => item.id === target.id);
      if (!group) continue;
      paintGroups = paintGroups.map(item => {
        if (item.id !== target.id) return item;
        const next = { ...item, colour_hex: custom.hex };
        delete next.gradient;
        delete next.gradient_mode;
        return next;
      });
      groupsToClearMemberPaint.push(target.id);
    }
  }
  if (layers === recipe.layers && zones === recipe.zones && paintGroups === (recipe.paint_groups ?? [])) return recipe;
  let next = { ...recipe, layers, zones, ...(paintGroups.length ? { paint_groups: paintGroups } : {}) };
  for (const id of groupsToClearMemberPaint) {
    const group = next.paint_groups?.find(item => item.id === id);
    if (group) next = clearMemberPaint(next, group);
  }
  return next;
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
