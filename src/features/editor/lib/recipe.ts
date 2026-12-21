import { normalizePartFinishes } from "./partFinishes.ts";
/**
 * `draft_recipe` v2 (E1 §3.3) — also the anonymous draft's `recipe`.
 * Face frame: viewed from +Z after orientation, origin at the face centre,
 * mm. Angles: 0° = 12 o'clock, clockwise positive. Every length is stored
 * unrounded (C3); only the panel rounds for display.
 *
 * No path aliases and no React here: the node unit tests import this file.
 */

import { normalizeHex, normalizePantone, type BaseColour } from "./pantone.ts";
import type { ZoneMethod, ZonePlane } from "./zones.ts";
import { normalizeGradient, type ColourGradient } from "./gradient.ts";
import { normalizePaintGroups, type PaintGroup } from "./paintGroups.ts";
import { normalizePartNames, type PartNames } from "./partNames.ts";

/** `free` is a logo's placement: centre, width and rotation, no curve (4k R3). */
export type TextLayout = "straight" | "circle" | "free";
/** `cw` reads along the outside of the circle (top arc), `ccw` along the inside (bottom arc). */
export type TextDirection = "cw" | "ccw";

/** One placement shape for every layer kind; a logo uses `centre_mm`, `rotation_deg` and `conform` only. */
export interface LayerPlacement {
  layout: TextLayout;
  targetPart?: number;
  face?: import("./layoutFaces").LayoutFace;
  surfaceFit?: boolean;
  twoRows?: boolean;
  edge?: {x:number;y:number;angle:number}[];
  centre_mm: { x: number; y: number };
  /** Straight only. */
  rotation_deg: number;
  /** Circle only — the radius of the text's cap-height midline. */
  radius_mm: number;
  /** Circle only — the angle of the text's midpoint (C7); start, end and span are derived. */
  arc_position_deg: number;
  direction: TextDirection;
  /** Along the glyph's own up direction. */
  baseline_offset_mm: number;
  conform: boolean;
}

export type LayoutGroup={id:string;name:string;pinned:boolean};
interface LayerCommon {
  /** Separate from paint groups. Pinned groups stay in place during layout. */
  layoutGroup?:LayoutGroup;
  id: string;
  visible: boolean;
  /** 0–1. Absent means fully opaque, so older recipes stay unchanged. */
  opacity?: number;
  placement: LayerPlacement;
  /**
   * Phase 5 renders and edits it. 4j fills it only from a recovered
   * reference (the factory's own relief, physical mm — C10 never scales it).
   */
  relief: TextRelief | null;
  /** Phase 6a: what the layer is made of; absent on a v2 layer, read as the part's own finish. */
  appearance?: LayerAppearance | null;
  /** @deprecated superseded by `appearance` (Phase 6a R1); still written null so a v2 reader sees the shape it expects. */
  fill: null;
  /** §4.1 labels; an absent key means `user`. Keys are the field names (`radius_mm`, `depth_mm`, …). */
  provenance?: Record<string, Provenance>;
}

export interface TextLayer extends LayerCommon {
  kind: "text";
  content: { type: "text"; value: string; font: { source: "bundled"; key: string } };
  style: { text_size_mm: number; letter_spacing_mm: number };
}

/**
 * An uploaded SVG on the face (4k). `asset_id` is the `design_assets` row;
 * it is null only while an anonymous draft holds the file in sessionStorage,
 * until the claim uploads it. `aspect` is the artwork's width / height, so
 * the height follows from `width_mm`.
 */
export interface LogoLayer extends LayerCommon {
  kind: "logo";
  content: { type: "logo"; asset_id: string | null; width_mm: number; aspect: number };
  style: Record<string, never>;
}

export type Layer = TextLayer | LogoLayer;

export const isTextLayer = (layer: Layer): layer is TextLayer => layer.kind === "text";
export const isLogoLayer = (layer: Layer): layer is LogoLayer => layer.kind === "logo";

/** A logo's height follows from its width and the artwork's aspect. */
export const logoHeightMm = (layer: LogoLayer): number => (layer.content.aspect > 0 ? layer.content.width_mm / layer.content.aspect : layer.content.width_mm);

export type Provenance = "recovered" | "user";

/**
 * Raised or engraved, per layer (Phase 5 R1; E1 §3.3). `depth_mm` is the
 * magnitude along the local surface normal for both types — the UI labels it
 * "Emboss height" or "Engrave depth". `bevel_mm` is the chamfer on the top
 * edge of a raised layer / the opening edge of an engraved one.
 */
export type ReliefType = "emboss" | "deboss" | "printed";

export interface LayerRelief {
  /** `printed` is flat by definition (Phase 6a R1): the depth is kept but not rendered. */
  type: ReliefType;
  depth_mm: number;
  bevel_mm: number;
}

/**
 * What the layer is made of (Phase 6a R1): the part's own finish, a plated
 * finish of its own, a paint colour (the fill of axis-design §3), or printed
 * ink. `finish_id` is the active official finishes row. A customized colour
 * may instead keep `source_finish_id` as provenance; that source BRDF is only
 * reused while `source_finish_mode` matches the edited assignment's mode.
 * `custom` is the buyer's colour, not an official finish identity.
 */
export type AppearanceMode = "part" | "plated" | "paint" | "printed";

export interface CustomColour {
  /** The Pantone code as typed, canonicalised; null when the buyer picked a hex directly. */
  pantone: string | null;
  hex: string;
}

export interface LayerAppearance {
  mode: AppearanceMode;
  finish_id: string | null;
  custom: CustomColour | null;
  /** Source material provenance for a customized assignment; never an active CYC identity. */
  source_finish_id?: string;
  /** Only reuse the source finish's BRDF while the custom assignment keeps this material family. */
  source_finish_mode?: Exclude<AppearanceMode, "part">;
  /** Colour tint independent of the layer/zone's material. */
  colour_hex?: string;
  gradient?: ColourGradient;
  /** Custom surface opacity (0–1); setting it clears active official finish identity. */
  opacity_override?: number;
  /** Custom linear-roughness value (0–1); setting it clears active official finish identity. */
  roughness_override?: number;
  /** Custom linear-metalness value (0–1); setting it clears active official finish identity. */
  metalness_override?: number;
  /** Custom dielectric index of refraction (1–2.333); setting it clears active official finish identity. */
  ior_override?: number;
  /** Custom clearcoat amount (0–1); setting it clears active official finish identity. */
  clearcoat_override?: number;
  /** Custom clearcoat roughness (0–1); meaningful only while clearcoat is above zero. */
  clearcoat_roughness_override?: number;
}

/** An inherited part is never the source of a custom material override. */
export function finishProvenance(appearance: LayerAppearance): Pick<LayerAppearance, "source_finish_id" | "source_finish_mode"> {
  const id = appearance.finish_id ?? appearance.source_finish_id;
  const mode = appearance.finish_id ? appearance.mode : appearance.source_finish_mode ?? appearance.mode;
  return id && mode !== "part" ? { source_finish_id: id, source_finish_mode: mode } : {};
}

export const DEFAULT_APPEARANCE: LayerAppearance = { mode: "part", finish_id: null, custom: null };

export function layerAppearance(layer: Layer): LayerAppearance {
  return layer.appearance ? { ...DEFAULT_APPEARANCE, ...layer.appearance } : { ...DEFAULT_APPEARANCE };
}

/** A printed layer is flat, whatever depth it carries. */
export const isPrinted = (relief: LayerRelief): boolean => relief.type === "printed";

/** 4d/4j wrote relief without a bevel; a stored layer may still be that shape. */
export type TextRelief = LayerRelief;

/** R1: the last fallback, when neither the model nor the finish's process says otherwise. */
export const DEFAULT_RELIEF_DEPTH_MM = 0.3;
export const DEFAULT_BEVEL_MM = 0.05;

/**
 * R1: recovered relief if the model carried one, else the finish's process
 * minimum, else 0.30 mm. A new layer is raised unless the factory's own
 * lettering was engraved.
 */
export function defaultRelief(recovered: RecoveredRelief | null, processMinDepthMm?: number | null): LayerRelief {
  if (recovered) return { bevel_mm: DEFAULT_BEVEL_MM, ...recovered };
  const depth = processMinDepthMm != null && processMinDepthMm > 0 ? processMinDepthMm : DEFAULT_RELIEF_DEPTH_MM;
  return { type: "emboss", depth_mm: depth, bevel_mm: DEFAULT_BEVEL_MM };
}

/** What a layer renders and quotes with: its own relief, with any missing bevel filled in. */
export function layerRelief(layer: Layer): LayerRelief {
  return layer.relief ? { bevel_mm: DEFAULT_BEVEL_MM, ...layer.relief } : defaultRelief(null);
}

/**
 * Relief type and appearance mode are two faces of one decision (R1):
 * Printed is a relief type *and* an appearance, so setting either sets the
 * other. Leaving Printed falls back to raised, and leaving a colour behind
 * falls back to the part's own finish.
 */
export function reconcileAppearance(relief: LayerRelief, appearance: LayerAppearance, changed: "relief" | "appearance"): { relief: LayerRelief; appearance: LayerAppearance } {
  if (changed === "relief") {
    if (relief.type === "printed") return { relief, appearance: { ...appearance, mode: "printed" } };
    if (appearance.mode === "printed") {
      const mode: AppearanceMode = appearance.finish_id || appearance.custom ? "paint" : "part";
      return { relief, appearance: { ...appearance, mode } };
    }
    return { relief, appearance };
  }
  if (appearance.mode === "printed") return { relief: { ...relief, type: "printed" }, appearance };
  if (relief.type === "printed") return { relief: { ...relief, type: "emboss" }, appearance };
  return { relief, appearance };
}

/** Phase 6a R5: appearance per layer. A v2 recipe reads forward (`normalizeRecipe`). */
export const RECIPE_VERSION = 3;

/**
 * A named region of the part with its own appearance (Phase 6b R2/R3). The
 * method says which fields carry the definition: a plane along an axis, a set
 * of OBJ groups, or painted faces as a run list. Appearance reuses 6a's
 * control, limited to a plated finish or a paint colour.
 */
export interface ZoneDraft extends Zone {
  textAction?: { id: string; type: "emboss" | "deboss" };
}

export function zoneTextPreview(layers: Layer[], draft?: ZoneDraft | null) {
  const action = draft?.method === "plane" && draft.textAction;
  if (!action) return layers;
  return layers.map(layer => layer.id === action.id && layer.visible && !isLogoLayer(layer)
    ? applyLayerPatch(layer, { relief: { type: action.type } }) : layer);
}

export function withZoneDraft(recipe: DraftRecipe, draft: ZoneDraft): DraftRecipe {
  const { textAction, ...zone } = draft;
  const layers = zoneTextPreview(recipe.layers, draft);
  if (textAction && !layers.some((layer, i) => layer !== recipe.layers[i])) return recipe;
  return { ...recipe, layers, zones: [...(recipe.zones ?? []), zone] };
}

export interface Zone {
  /** Visual only. Never exported as a physical depth. */
  reliefPreview?: "emboss" | "deboss" | "split";
  id: string;
  name: string;
  method: ZoneMethod;
  contour?: import("./zones.ts").ZoneContour;
  plane?: ZonePlane | null;
  groups?: number[] | null;
  /** `[start, length, …]` over the model's global face order. */
  faces?: number[] | null;
  appearance: LayerAppearance;
}

export interface DraftRecipe {
  artwork_key?: string;
  recipe_version: 3;
  /** Immutable named version whose render snapshot currently backs this draft, if any. */
  source_version_id?: string;
  size_variant_id: string | null;
  finish_id: string | null;
  colour_id: string | null;
  base_colour?: BaseColour;
  /** Independent model colour; absent keeps the selected material's authored colour. */
  base_colour_hex?: string;
  /** Uniform opacity multiplier for the complete product model; absent means fully opaque. */
  base_opacity?: number;
  /** Independent colour per source mesh index; shared MTLs remain untouched. */
  part_finishes?: Record<string, string>;
  part_colours?: Record<string, string>;
  /** Targets whose colour the eyedropper, bucket, and sliders must not change. `all` is the whole model. */
  colour_locks?: string[];
  base_gradient?: ColourGradient;
  part_gradients?: Record<string, ColourGradient>;
  /** Colour groups share one fill over their combined footprint; meshes stay separate. */
  paint_groups?: PaintGroup[];
  view: { original_materials?: boolean; ruler: boolean; original_lettering?: boolean; model_appearance_mode?: "source" | "finish" | "colour"; /** Temporary imports only; never written to catalogue drafts. */ local_appearance_mode?: "source" | "finish" | "colour" };
  layers: Layer[];
  /** Phase 6b R1: OBJ groups the buyer has hidden; hiding never deletes geometry. */
  hidden_groups?: number[];
  /** User labels for model parts, keyed by stable OBJ child index. */
  part_names?: PartNames;
  /** Phase 6b R2: optional, so a recipe without zones stays exactly as v3 wrote it. */
  zones?: Zone[];
}

/** A second layer on the other side of the face centre line. X and rotation flip; the words and the artwork stay. */
export function mirroredLayer(layer: Layer, id: string): Layer {
  const copy = JSON.parse(JSON.stringify(layer)) as Layer;
  copy.id = id;
  copy.placement = {
    ...copy.placement,
    centre_mm: { x: -layer.placement.centre_mm.x, y: layer.placement.centre_mm.y },
    rotation_deg: -layer.placement.rotation_deg,
    arc_position_deg: -layer.placement.arc_position_deg,
  };
  return copy;
}

export function layerOpacity(layer: { opacity?: number }): number {
  const value = layer.opacity;
  if (typeof value !== "number" || !Number.isFinite(value)) return 1;
  return Math.min(1, Math.max(0, value));
}

export interface LayerPatch {
  visible?: boolean;
  opacity?: number;
  content?: (Partial<Omit<TextLayer["content"], "font">> & { font?: TextLayer["content"]["font"] }) | Partial<LogoLayer["content"]>;
  style?: Partial<TextLayer["style"]>;
  placement?: Partial<Omit<LayerPlacement, "centre_mm">> & { centre_mm?: LayerPlacement["centre_mm"] };
  /** Phase 5: type, depth or bevel; the layer's other relief fields are kept. */
  relief?: Partial<LayerRelief>;
  /** Phase 6a: mode, finish or custom colour; the layer's other appearance fields are kept. */
  appearance?: Partial<LayerAppearance>;
}

const han=/\p{Script=Han}/u;
export const DEFAULT_FONT_KEY = "poppins-semibold";

export function emptyRecipe(): DraftRecipe {
  return {
    recipe_version: RECIPE_VERSION,
    size_variant_id: null,
    finish_id: null,
    colour_id: null,
    view: { ruler: false, original_lettering: false },
    layers: [],
    hidden_groups: [],
    zones: [],
  };
}

/** A new zone: named for the way it was made, in the part's own finish until one is picked. */
export function newZone(id: string, name: string, method: ZoneMethod): Zone {
  return {
    id,
    name,
    method,
    // Height is the face frame's Y: axis-design §2's "nickel top, copper
    // bottom" is a plane the buyer drags up and down the part.
    plane: method === "plane" ? { axis: "y", at_mm: 0, side: "above" } : null,
    groups: method === "groups" ? [] : null,
    faces: method === "paint" ? [] : null,
    appearance: { mode: "plated", finish_id: null, custom: null },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Any stored shape → v3 (collision 27; Phase 6a R5). An absent
 * `recipe_version` is v1: its three ids carry over, `layers` is `[]` and the
 * ruler is off. A v2 row's layers are read forward — every one of them gets
 * the appearance it implied, the part's own finish — and a v3 row is taken as
 * stored, with only missing containers filled.
 */
export function normalizeRecipe(raw: unknown): DraftRecipe {
  const base = emptyRecipe();
  if (!isRecord(raw)) return base;
  const id = (v: unknown) => (typeof v === "string" ? v : null);
  const view = isRecord(raw.view) ? raw.view : {};
  const colour = isRecord(raw.base_colour) ? raw.base_colour : {};
  const colourHex = typeof colour.hex === "string" ? normalizeHex(colour.hex) : null;
  const baseHex = (typeof raw.base_colour_hex === "string" ? normalizeHex(raw.base_colour_hex) : null) ?? colourHex;
  const version = raw.recipe_version;
  const stored = (version === 2 || version === 3) && Array.isArray(raw.layers) ? (raw.layers as Layer[]) : [];
  const finishes = normalizePartFinishes(raw.part_finishes);
  const paintGroups = normalizePaintGroups(raw.paint_groups, new Set(stored.map(layer => layer.id)));
  return {
    recipe_version: RECIPE_VERSION,
    ...(typeof raw.source_version_id === "string" && raw.source_version_id.length > 0 && raw.source_version_id.length <= 80 ? { source_version_id: raw.source_version_id } : {}),
    ...(typeof raw.artwork_key === "string" && /^(?:[a-f0-9]{16}|example-(?:button|plate|pull))$/.test(raw.artwork_key)
      ? {artwork_key:raw.artwork_key} : {}),
    size_variant_id: id(raw.size_variant_id),
    finish_id: id(raw.finish_id),
    colour_id: id(raw.colour_id),
    ...(baseHex ? { base_colour_hex: baseHex } : {}),
    ...(typeof raw.base_opacity === "number" && Number.isFinite(raw.base_opacity) && raw.base_opacity >= 0 && raw.base_opacity < 1 ? { base_opacity: raw.base_opacity } : {}),
    ...(raw.artwork_key && Object.keys(finishes).length ? { part_finishes: finishes } : {}),
    ...(isRecord(raw.part_colours) ? { part_colours: Object.fromEntries(Object.entries(raw.part_colours).flatMap(([index, value]) => /^(0|[1-9]\d*)$/.test(index) && typeof value === "string" && normalizeHex(value) ? [[index, normalizeHex(value)!]] : [])) } : {}),
    ...(() => { const locks = Array.isArray(raw.colour_locks) ? [...new Set((raw.colour_locks as unknown[]).filter((item): item is string => typeof item === "string" && /^(all|(part|layer|zone|group):[\w-]+)$/.test(item)))].slice(0, 64) : []; return locks.length ? { colour_locks: locks } : {}; })(),
    ...(normalizeGradient(raw.base_gradient) ? { base_gradient: normalizeGradient(raw.base_gradient)! } : {}),
    ...(isRecord(raw.part_gradients) ? { part_gradients: Object.fromEntries(Object.entries(raw.part_gradients).flatMap(([index, value]) => /^(0|[1-9]\d*)$/.test(index) && normalizeGradient(value) ? [[index, normalizeGradient(value)!]] : [])) } : {}),
    ...(paintGroups.length ? { paint_groups: paintGroups } : {}),
    ...(colourHex && baseHex === colourHex ? { base_colour: {
      hex: colourHex,
      pantone: typeof colour.pantone === "string" ? normalizePantone(colour.pantone) : null,
    } } : {}),
    // 6b R1: the factory's own lettering is a row in the Parts list now; it
    // stays hidden unless a design says otherwise, as it was before.
    view: {
      ruler: view.ruler === true,
      original_lettering: view.original_lettering === true,
      ...(view.original_materials === true ? { original_materials: true, model_appearance_mode: "source" as const } : {}),
      ...(["source", "finish", "colour"].includes(String(view.model_appearance_mode)) ? { model_appearance_mode: view.model_appearance_mode as "source" | "finish" | "colour" } : {}),
      ...(["source", "finish", "colour"].includes(String(view.local_appearance_mode)) ? { local_appearance_mode: view.local_appearance_mode as "source" | "finish" | "colour" } : {}),
    },
    layers: stored.map(upgradeLayer),
    hidden_groups: Array.isArray(raw.hidden_groups) ? (raw.hidden_groups as unknown[]).map(Number).filter((n) => Number.isInteger(n) && n >= 0) : [],
    zones: Array.isArray(raw.zones) ? (raw.zones as Zone[]).map(zone => zone?.appearance ? { ...zone, appearance: normalizeAppearanceColour(zone.appearance) } : zone) : [],
    ...(Object.keys(normalizePartNames(raw.part_names)).length > 0 ? { part_names: normalizePartNames(raw.part_names) } : {}),
  };
}

/** A layer as v3 stores it: relief and appearance both present and agreeing. */
export function upgradeLayer(layer: Layer): Layer {
  const { relief, appearance } = reconcileAppearance(layerRelief(layer), layerAppearance(layer), "relief");
  const opacity = layerOpacity(layer);
  const normalizedAppearance = normalizeAppearanceColour(appearance);
  // Material opacity is a part/zone property; layer opacity remains the
  // existing independent layer-level field.
  delete normalizedAppearance.opacity_override;
  const next: Layer = { ...layer, relief, appearance: normalizedAppearance, fill: null };
  const group=layer.layoutGroup;
  if(group&&typeof group.id==="string"&&group.id&&typeof group.name==="string"&&group.name.trim()){
    next.layoutGroup={id:group.id,name:group.name.trim().slice(0,40),pinned:group.pinned===true};
  }else delete next.layoutGroup;
  if (opacity < 1) next.opacity = opacity;
  else delete next.opacity;
  return next;
}

function normalizeAppearanceColour(appearance: LayerAppearance): LayerAppearance {
  const next = { ...appearance };
  const opacity = appearance.opacity_override;
  if (typeof opacity === "number" && Number.isFinite(opacity) && opacity >= 0 && opacity <= 1) next.opacity_override = opacity;
  else delete next.opacity_override;
  const roughness = appearance.roughness_override;
  if (typeof roughness === "number" && Number.isFinite(roughness) && roughness >= 0 && roughness <= 1) next.roughness_override = roughness;
  else delete next.roughness_override;
  const metalness = appearance.metalness_override;
  if (typeof metalness === "number" && Number.isFinite(metalness) && metalness >= 0 && metalness <= 1) next.metalness_override = metalness;
  else delete next.metalness_override;
  const ior = appearance.ior_override;
  if (typeof ior === "number" && Number.isFinite(ior) && ior >= 1 && ior <= 2.333) next.ior_override = ior;
  else delete next.ior_override;
  const clearcoat = appearance.clearcoat_override;
  if (typeof clearcoat === "number" && Number.isFinite(clearcoat) && clearcoat >= 0 && clearcoat <= 1) next.clearcoat_override = clearcoat;
  else delete next.clearcoat_override;
  const clearcoatRoughness = appearance.clearcoat_roughness_override;
  if (typeof clearcoatRoughness === "number" && Number.isFinite(clearcoatRoughness) && clearcoatRoughness >= 0 && clearcoatRoughness <= 1) next.clearcoat_roughness_override = clearcoatRoughness;
  else delete next.clearcoat_roughness_override;
  if ((next.opacity_override !== undefined || next.roughness_override !== undefined || next.metalness_override !== undefined || next.ior_override !== undefined || next.clearcoat_override !== undefined || next.clearcoat_roughness_override !== undefined) && next.finish_id && next.mode !== "part") {
    next.source_finish_id = next.finish_id;
    next.source_finish_mode = next.mode;
    next.finish_id = null;
  }
  const sourceId = typeof next.source_finish_id === "string" && next.source_finish_id.trim().length > 0 && next.source_finish_id.length <= 200
    ? next.source_finish_id.trim()
    : null;
  const sourceMode = next.source_finish_mode;
  if (!next.finish_id && sourceId && (sourceMode === "plated" || sourceMode === "paint" || sourceMode === "printed")) {
    next.source_finish_id = sourceId;
    next.source_finish_mode = sourceMode;
  } else {
    delete next.source_finish_id;
    delete next.source_finish_mode;
  }
  if (!("colour_hex" in appearance) && !("gradient" in appearance)) return next;
  const colour = typeof appearance.colour_hex === "string" ? normalizeHex(appearance.colour_hex) : null;
  if (colour) next.colour_hex = colour;
  else delete next.colour_hex;
  const gradient = normalizeGradient(appearance.gradient);
  if (gradient) { next.gradient = gradient; delete next.colour_hex; }
  else delete next.gradient;
  return next;
}

/** The recovered placement a new layer starts from (4j, C8); every field it sets is labelled `recovered`. */
export interface LayerDefaults {
  centre_mm: { x: number; y: number };
  radius_mm: number;
  arc_position_deg: number;
  direction: TextDirection;
  text_size_mm: number | null;
  relief: RecoveredRelief | null;
}

/** What 4d/4j recovered from the model: a type and a depth, no bevel. */
export type RecoveredRelief = Omit<LayerRelief, "bevel_mm"> & { bevel_mm?: number };

/**
 * Fallback defaults (E1 §3.3 table) — straight, centred, 12% cap height —
 * or, given recovered `defaults`, a circle where the factory lettering was.
 * `processMinDepthMm` is the selected finish's `min_deboss_depth_mm` (R1).
 */
export function newTextLayer(
  id: string,
  faceDiameterMm: number,
  value = "",
  defaults: LayerDefaults | null = null,
  processMinDepthMm: number | null = null,
): TextLayer {
  const layer: TextLayer = {
    id,
    kind: "text",
    visible: true,
    content: { type: "text", value, font: { source: "bundled", key: han.test(value)?"noto-hk":DEFAULT_FONT_KEY } },
    style: { text_size_mm: 0.12 * faceDiameterMm, letter_spacing_mm: 0 },
    placement: {
      layout: "straight",
      centre_mm: { x: 0, y: 0 },
      rotation_deg: 0,
      radius_mm: 0.35 * faceDiameterMm,
      arc_position_deg: 0,
      direction: "cw",
      baseline_offset_mm: 0,
      conform: true,
    },
    relief: defaultRelief(null, processMinDepthMm),
    appearance: { ...DEFAULT_APPEARANCE },
    fill: null,
  };
  if (!defaults) return layer;
  const provenance: Record<string, Provenance> = {
    centre_mm: "recovered",
    radius_mm: "recovered",
    arc_position_deg: "recovered",
    direction: "recovered",
  };
  layer.placement = {
    ...layer.placement,
    layout: "circle",
    centre_mm: defaults.centre_mm,
    radius_mm: defaults.radius_mm,
    arc_position_deg: defaults.arc_position_deg,
    direction: defaults.direction,
  };
  if (defaults.text_size_mm != null && defaults.text_size_mm > 0) {
    layer.style = { ...layer.style, text_size_mm: defaults.text_size_mm };
    provenance.text_size_mm = "recovered";
  }
  layer.relief = defaultRelief(defaults.relief, processMinDepthMm);
  if (defaults.relief) provenance.depth_mm = "recovered";
  layer.provenance = provenance;
  return layer;
}

/** A recovered field the buyer changes becomes `user` (§4.1); untouched ones keep their label. */
function markEdited(layer: Layer, patch: LayerPatch): Layer["provenance"] {
  if (!layer.provenance) return layer.provenance;
  let next = layer.provenance;
  const edited = (key: string, before: unknown, after: unknown) => {
    if (after === undefined || next[key] !== "recovered" || JSON.stringify(before) === JSON.stringify(after)) return;
    next = { ...next, [key]: "user" };
  };
  for (const [key, value] of Object.entries(patch.placement ?? {})) {
    edited(key, layer.placement[key as keyof LayerPlacement], value);
  }
  if (isTextLayer(layer)) {
    for (const [key, value] of Object.entries(patch.style ?? {})) {
      edited(key, layer.style[key as keyof TextLayer["style"]], value);
    }
  }
  // A recovered depth the buyer retypes becomes theirs (§4.1).
  for (const [key, value] of Object.entries(patch.relief ?? {})) {
    edited(key, layerRelief(layer)[key as keyof LayerRelief], value);
  }
  return next;
}

/** What 「複製樣式」 carries: look and relief, never the words or the position. */
export interface LayerStyleCopy {
  appearance: LayerAppearance;
  relief: LayerRelief;
  opacity: number;
  /** Present only when the source is text, and applied only onto other text. */
  text?: { style: TextLayer["style"]; fontKey: string };
}

function cloneAppearance(appearance: LayerAppearance): LayerAppearance {
  return {
    mode: appearance.mode,
    finish_id: appearance.finish_id,
    custom: appearance.custom ? { ...appearance.custom } : null,
    ...(appearance.source_finish_id ? { source_finish_id: appearance.source_finish_id } : {}),
    ...(appearance.source_finish_mode ? { source_finish_mode: appearance.source_finish_mode } : {}),
    ...(appearance.colour_hex ? { colour_hex: appearance.colour_hex } : {}),
    ...(appearance.gradient ? { gradient: { ...appearance.gradient, ...(appearance.gradient.brightness ? { brightness: { ...appearance.gradient.brightness } } : {}) } } : {}),
    ...(appearance.opacity_override !== undefined ? { opacity_override: appearance.opacity_override } : {}),
    ...(appearance.roughness_override !== undefined ? { roughness_override: appearance.roughness_override } : {}),
    ...(appearance.metalness_override !== undefined ? { metalness_override: appearance.metalness_override } : {}),
    ...(appearance.ior_override !== undefined ? { ior_override: appearance.ior_override } : {}),
    ...(appearance.clearcoat_override !== undefined ? { clearcoat_override: appearance.clearcoat_override } : {}),
    ...(appearance.clearcoat_roughness_override !== undefined ? { clearcoat_roughness_override: appearance.clearcoat_roughness_override } : {}),
  };
}

export function copyLayerStyle(layer: Layer): LayerStyleCopy {
  return {
    appearance: cloneAppearance(layerAppearance(layer)),
    relief: { ...layerRelief(layer) },
    opacity: layerOpacity(layer),
    ...(isTextLayer(layer) ? { text: { style: { ...layer.style }, fontKey: layer.content.font.key } } : {}),
  };
}

/**
 * Replace the target's look with the copied one. A raster logo stays printed:
 * it has no outline to emboss. Text size and font move only between text layers.
 */
export function applyLayerStyle(layer: Layer, style: LayerStyleCopy, raster: boolean): Layer {
  const appearance = cloneAppearance(style.appearance);
  const relief = { ...style.relief };
  if (raster) {
    appearance.mode = "printed";
    relief.type = "printed";
  }
  const reconciled = reconcileAppearance(relief, appearance, "appearance");
  const next = applyLayerPatch(layer, {
    opacity: style.opacity,
    relief: reconciled.relief,
    appearance: reconciled.appearance,
    ...(style.text && isTextLayer(layer) ? { style: { ...style.text.style }, content: { font: { source: "bundled", key: style.text.fontKey } } } : {}),
  });
  return { ...next, appearance: reconciled.appearance, relief: reconciled.relief };
}

export function applyLayerPatch<T extends Layer>(layer: T, patch: LayerPatch): T {
  // Relief and appearance are reconciled together (R1): Printed is both.
  const changed = patch.appearance ? "appearance" : "relief";
  const { relief, appearance } = reconcileAppearance(
    { ...layerRelief(layer), ...patch.relief },
    { ...layerAppearance(layer), ...patch.appearance },
    changed,
  );
  return {
    ...layer,
    ...(patch.visible !== undefined ? { visible: patch.visible } : {}),
    ...(patch.opacity !== undefined ? { opacity: layerOpacity({ opacity: patch.opacity }) } : {}),
    content: { ...layer.content, ...patch.content,
      ...(layer.kind==="text" && patch.content && "value" in patch.content && !patch.content.font &&
        han.test(patch.content.value??"") ? {font:{source:"bundled",key:"noto-hk"}}:{}) },
    style: { ...layer.style, ...patch.style },
    placement: { ...layer.placement,
      ...(patch.placement?.layout==="circle" || patch.placement?.edge ? {twoRows:undefined} : {}),
      ...(layer.placement.edge && (patch.style || patch.content || patch.placement?.layout) ? {edge:undefined} : {}),
      ...patch.placement },
    ...(patch.relief || patch.appearance ? { relief, appearance } : {}),
    ...(layer.provenance ? { provenance: markEdited(layer, patch) } : {}),
  } as T;
}

/**
 * Variant switch (C10): placement and text size scale with the product;
 * relief depth and bevel stay physical (none exist before Phase 5). Angles
 * are scale-free and untouched.
 */
export function scaleLayers(layers: Layer[], ratio: number): Layer[] {
  if (!(ratio > 0) || ratio === 1) return layers;
  const placement = (layer: Layer): LayerPlacement => ({
    ...layer.placement,
    centre_mm: { x: layer.placement.centre_mm.x * ratio, y: layer.placement.centre_mm.y * ratio },
    ...(layer.placement.edge?{edge:layer.placement.edge.map(p=>({...p,x:p.x*ratio,y:p.y*ratio}))}:{}),
    radius_mm: layer.placement.radius_mm * ratio,
    baseline_offset_mm: layer.placement.baseline_offset_mm * ratio,
  });
  return layers.map((layer) =>
    isTextLayer(layer)
      ? {
          ...layer,
          style: { text_size_mm: layer.style.text_size_mm * ratio, letter_spacing_mm: layer.style.letter_spacing_mm * ratio },
          placement: placement(layer),
        }
      : { ...layer, content: { ...layer.content, width_mm: layer.content.width_mm * ratio }, placement: placement(layer) },
  );
}

/** A logo's default width (4k R3): 40% of the face diameter, centred, unrotated. */
export const LOGO_WIDTH_FRACTION = 0.4;

export function newLogoLayer(
  id: string,
  faceDiameterMm: number,
  aspect: number,
  assetId: string | null = null,
  processMinDepthMm: number | null = null,
): LogoLayer {
  return {
    id,
    kind: "logo",
    visible: true,
    content: { type: "logo", asset_id: assetId, width_mm: LOGO_WIDTH_FRACTION * faceDiameterMm, aspect },
    style: {},
    placement: {
      layout: "free",
      centre_mm: { x: 0, y: 0 },
      rotation_deg: 0,
      radius_mm: 0,
      arc_position_deg: 0,
      direction: "cw",
      baseline_offset_mm: 0,
      conform: true,
    },
    relief: defaultRelief(null, processMinDepthMm),
    appearance: { ...DEFAULT_APPEARANCE },
    fill: null,
  };
}
