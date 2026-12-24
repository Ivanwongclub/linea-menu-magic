import {enforce,expand,units} from "../lib/productionPolicy.ts";
import type {StructureGroup} from "../lib/structureLayout.ts";
import { validSet } from "../lib/artworkAlignment.ts";
import {arrange,disjoint} from "../lib/multiLayout.ts";
import { artworkScope, styleArtwork, type ArtworkStyle } from "../lib/artworkScope.ts";
import { assignPartFinish, finishTargets } from "../lib/partFinishes.ts";
import { moveZones } from "../lib/zones.ts";
import { withZoneDraft, type ZoneDraft } from "../lib/recipe.ts";
import type { FaceCheck } from "../lib/faceSafety.ts";
import { create } from "zustand";
import { applyLayerPatch, applyLayerStyle, copyLayerStyle, emptyRecipe, mirroredLayer, scaleLayers, type CustomColour, type DraftRecipe, type Layer, type LayerPatch, type Zone } from "../lib/recipe.ts";
import { renamePartName } from "../lib/partNames.ts";
import { expandPartIndices, matchesPart } from "../lib/modelParts.ts";
import type { FaceTransform } from "../lib/recoveredPlacement";
import type { PendingLogo } from "../hooks/useLogoAssets";
import type { PartsReport } from "../components/EditorModel";
import { applyDiscrete, applyDocumentDiscrete, canRedo, canUndo, commitHistory, redoHistory, startHistory, undoHistory, type History } from "../lib/recipeHistory.ts";
import { applyPartStyleClip, capturePartStyle, visiblePartHex, applyScopedColour, applyScopedGradient, applyGroupGradientMode, colourLockId, isColourLocked, type PartStyleClip } from "../lib/scopedColour.ts";
import type { ColourGradient } from "../lib/gradient.ts";
import type { VersionSnapshot } from "../lib/versionSnapshot.ts";
import { putPaintGroup, removePaintGroup as deletePaintGroup, pruneGroupLayer, moveGroupMember, type PaintGroup, type PaintGroupMember } from "../lib/paintGroups.ts";
import { normalizeHex } from "../lib/pantone.ts";
import { randomUUID } from "../../../lib/uuid.ts";
import { applyBulkCustomColour, applyBulkLayerAppearanceGradient, applyBulkLayerOpacity, applyBulkOfficialFinish, applyBulkPaintGroupStyle, applyBulkScopedMaterialGradient, planLayerOpacityGradient, resolveBulkFinishTargets, resolveBulkLayerOpacityTargets, resolveBulkLayerRoughnessTargets, resolveBulkLayerStyleTargets, resolveBulkPartStyleTargets, resolveBulkScopedMaterialTargets, resolveBulkZoneStyleTargets, resolveBulkPaintGroupStyleTargets, type BulkFinish, type LayerClearcoatAssignment, type LayerClearcoatRoughnessAssignment, type LayerColourAssignment, type LayerIorAssignment, type LayerMetalnessAssignment, type LayerRoughnessAssignment, type ScopedMaterialGradientAssignment } from "../lib/bulkAppearance.ts";

export type WireframeLineStyle = "solid" | "dashed" | "dotted";

/** View-only outline for one part or branding layer. Never part of the recipe. */
export interface OutlineSettings {
  enabled: boolean;
  hex: string;
  widthPx: number;
  style: WireframeLineStyle;
  /** Hide surface fill; keep crease edges only. */
  hideFill: boolean;
}

export const DEFAULT_OUTLINE: OutlineSettings = {
  enabled: false,
  hex: "#111111",
  widthPx: 1.5,
  style: "solid",
  hideFill: false,
};

function clampOutlineWidth(px: number) {
  return Math.min(8, Math.max(1, Math.round(px * 2) / 2));
}

function mergeOutline(current: OutlineSettings | undefined, patch: Partial<OutlineSettings>): OutlineSettings {
  const next = { ...DEFAULT_OUTLINE, ...current, ...patch };
  if (patch.hex != null) {
    const colour = normalizeHex(patch.hex);
    if (!colour) return { ...DEFAULT_OUTLINE, ...current };
    next.hex = colour;
  }
  if (patch.widthPx != null) next.widthPx = clampOutlineWidth(patch.widthPx);
  return next;
}

/**
 * Where the loaded model sits (4j): the raw → face transform `EditorModel`
 * applied and the face-frame centres of the marked branding glyphs. Runtime
 * only, never saved; null until a model is on screen.
 */
export interface ModelFrame {
  productKey: string;
  transform: FaceTransform;
  markedGlyphCentres: [number, number][];
}

/**
 * What the editor is pointed at (E2 U1): one selection, never three. A layer, a
 * zone or one of the model's parts — selecting any of them clears the others,
 * so a contextual panel has exactly one thing to show. A part's id is its OBJ
 * group index as a string: parts come from the model, not the recipe.
 */
export type SelectionKind = "layer" | "zone" | "part" | "group";

export interface Selection {
  kind: SelectionKind;
  id: string;
}

/** A temporary file and its preview controls, independent of the catalogue product. */
export interface LocalModel {
  url: string;
  name: string;
  materialText?: string;
  resourceUrls?: string[];
  hasSourceAppearance?: boolean;
  warnings?: string[];
  companionFiles?: File[];
  appearanceMode: "source" | "finish" | "colour";
}

/** Runtime material sidecars for the current model; never written to the catalogue. */
export interface ModelMaterialOverride {
  modelUrl: string;
  materialText: string;
  resourceUrls: string[];
  files: File[];
  warnings: string[];
}

interface CatalogueSnapshot {
  recipe: DraftRecipe;
  past: DraftRecipe[];
  future: DraftRecipe[];
  checkpoint: DraftRecipe;
  versionContext: VersionSnapshot | null;
  pastVersionContexts: (VersionSnapshot | null)[];
  futureVersionContexts: (VersionSnapshot | null)[];
  checkpointVersionContext: VersionSnapshot | null;
  selection: Selection | null;
  multiSelection: Selection[];
  pendingLogos: Record<string, PendingLogo>;
  flushSeq: number;
}

/**
 * Local editor state: one `DraftRecipe` (E1 collision 20) — the same shape
 * autosave writes and the anonymous draft stores — plus the selected layer.
 * The store is module-global, so `initialize` replaces everything
 * (collision 21): nothing from a previous design or product survives.
 *
 * History (4i R2): whole-recipe snapshots (`lib/recipeHistory`). Live edits
 * (typing, dragging) change `recipe` only; `commit` turns everything since
 * the last checkpoint into one undo entry — called on pointer-up and on a
 * committed field edit. Discrete actions (add, delete, reorder, switches,
 * variant/finish/colour, ruler) commit themselves. The numeric controls and
 * the on-model handles write through the same `updateLayer`, so there is one
 * state (rulings §3).
 */
interface EditorState {
  manufacturing?: {key:string; groups:StructureGroup[]};
  policyNotice?:boolean;
  installPolicy:(key:string,layout:StructureGroup[])=>void;
  partAdditive: boolean;
  setPartAdditive: (enabled:boolean)=>void;
  styleSelection: (style:ArtworkStyle, continuous?:boolean)=>void;
  recipe: DraftRecipe;
  /** The one selected thing, or nothing (E2 U1). */
  selection: Selection | null;
  /** Explicit additive selection. `selection` remains the active inspector target. */
  multiSelection: Selection[];
  /** Hover preview is transient: it never changes the selected item or the recipe. */
  hoveredPartIndex: number | null;
  /** The design id (or `new:<slug>`) `initialize` last ran for — autosave hydrates only after it matches (collision 24). */
  hydratedFor: string | null;
  past: DraftRecipe[];
  future: DraftRecipe[];
  /** The recipe as of the last commit. */
  checkpoint: DraftRecipe;
  versionContext: VersionSnapshot | null;
  pastVersionContexts: (VersionSnapshot | null)[];
  futureVersionContexts: (VersionSnapshot | null)[];
  checkpointVersionContext: VersionSnapshot | null;
  /** A drag is in progress: autosave holds its writes. */
  dragging: boolean;
  /** Bumped on pointer-up: autosave writes at once instead of debouncing. */
  flushSeq: number;
  modelFrame: ModelFrame | null;
  /**
   * The rendered primary dimension, mm. Runtime only, and in the store since
   * E2 U10 because the manufacturing strip left the viewport column for the
   * bottom of the workspace and still needs the edge-margin reference.
   */
  transformArtwork: (edits:Layer[],continuous?:boolean)=>boolean;
  applyLayout: (layers:Layer[])=>void;
  groupLayout:(ids:string[],name:string)=>void;
  editLayoutGroup:(id:string,change:"unpack"|"pin"|{name:string})=>void;
  copyLayoutGroup:(id:string,extent:number,rules:import("../lib/processingRules").Rules)=>boolean;
  applyPair: (pair:import("../lib/jointLayout").Pair) => void;
  layoutFonts: { fonts:Record<string,import("three/examples/jsm/loaders/FontLoader.js").Font>;
    getMap:(face:import("../lib/layoutFaces").LayoutFace)=>import("../lib/faceSafety").FaceMap; ready: string[]; failed: string[]; retry: () => void } | null;
  pendingPlacements: Layer[];
  guide: ((layer:Layer,ratio?:number)=>{minimum:number;map:import("../lib/faceSafety").FaceMap;margin:number;target?:number;boxes:ReturnType<typeof import("../lib/faceSafety").placementBoxes>}) | null;
  traceEdge: ((layer:Layer)=>Layer|null) | null;
  trialFit: ((layer:Layer,size:number)=>Layer|null)|null;
  fitArtwork: ((layer: Layer,smart?:boolean,choices?:Layer[],path?:"straight"|"circle"|"edge") => Layer | null) | null;
  suggestPlacement: ((layer: Layer) => { x: number; y: number } | null) | null;
  faceCheck: FaceCheck | null;
  faceBlocked: boolean;
  modelSizeMm: number | null;
  /** Phase 6b R1: the model's own parts, as the scene reports them. Runtime only. */
  partsReport: PartsReport | null;
  previewHiddenParts: number[];
  resetPreviewParts: () => void;
  /**
   * View-only solo: the one part drawn on the model. Not part of the recipe,
   * so it never autosaves as a hidden part on the spec sheet.
   */
  isolatedPartIndex: number | null;
  /** Runtime only. Copy remembers a part; paste writes it onto the part you pick. */
  copiedPartStyle: PartStyleClip | null;
  /** The part name last pasted, so the banner can say it landed. */
  partStylePastedOn: string | null;
  /** Number of selected parts changed by the last confirmed bulk paste. */
  partStylePastedCount: number | null;
  /** The next part click is sampled into the foreground colour. */
  eyedropperArmed: boolean;
  /** The next part click is painted with the foreground colour. */
  paintBucketArmed: boolean;
  /** The next part click clears that part's own colour. */
  eraserArmed: boolean;
  /** The next part click selects every part that shares its colour. */
  sameColourArmed: boolean;
  /** Parts gathered by the same-colour tool. Paint and erase write to all of them. */
  matchedPartIndices: number[];
  /** The next part click is shown on its own. */
  isolateToolArmed: boolean;
  /** Kept so older resets stay shaped the same. The bucket no longer blocks on a selection. */
  eyedropperNeedSelection: boolean;
  /** Foreground colour. The eyedropper sets it; the bucket paints it. */
  eyedropperNotice: { name: string; hex: string } | null;
  /** The part last painted, so the hint can say where the colour landed. */
  paintTargetName: string | null;
  /** View-only canvas colour behind the model. Never part of the recipe. */
  viewportBackgroundHex: string;
  /** Per-part outline. Key = part index string. Never part of the recipe. */
  outlineParts: Record<string, OutlineSettings>;
  /** Per branding-layer outline. Never part of the recipe. */
  outlineLayers: Record<string, OutlineSettings>;
  /** Phase 6b R2: the zone the brush is painting into, and how wide the brush is. */
  zoneTool: "brush" | "lasso" | "subtract" | "contour" | "edit";
  shiftZones: (ids: string[], direction: 1 | -1) => void;
  paintZoneId: string | null;
  /** An unconfirmed region is previewed on the model, never autosaved. */
  zoneDraft: ZoneDraft | null;
  zonePicking: boolean;
  zonePreviewVisible: boolean;
  brushRadiusMm: number;
  /**
   * An anonymous buyer's uploaded SVGs, by layer id (4k R2): they live in the
   * sessionStorage draft until a sign-in claims the design and uploads them.
   */
  pendingLogos: Record<string, PendingLogo>;
  /** Session-only OBJ/STL opened from disk — not saved to the product. */
  localModel: LocalModel | null;
  modelMaterialOverride: ModelMaterialOverride | null;
  /** Held only while a local file is open; never part of a saved recipe. */
  localCatalogueSnapshot: CatalogueSnapshot | null;
  initialize: (recipe: DraftRecipe, hydratedFor: string, versionContext?: VersionSnapshot | null) => void;
  /**
   * Phase 7: a saved version becomes the working draft. Unlike `initialize`
   * this keeps the design's history — reloading a version is an edit the buyer
   * can undo, not a new session — and autosave writes it to `draft_recipe`
   * like any other change.
   */
  loadRecipe: (recipe: DraftRecipe) => void;
  /** Restore a saved version's recipe and render bindings as one undoable document edit. */
  loadVersion: (recipe: DraftRecipe, snapshot: VersionSnapshot, versionId: string) => void;
  /** Return to the live product/finish binding; Undo restores the pinned version context. */
  clearVersionContext: () => void;
  /** `ratio` = new variant mm / old variant mm; layers scale with the product (C10). */
  setSizeVariantId: (id: string, ratio?: number, fitted?:Layer[]) => void;
  setPartFinish: (key: string, indices: number[], finish: string | null) => void;
  setFinishId: (id: string) => void;
  setColourId: (id: string) => void;
  /** Live colour edit, committed on blur; null restores the material's original colour. */
  setBaseColourHex: (hex: string | null) => void;
  /** Live whole-model opacity edit, committed by the slider's drag transaction. */
  setBaseOpacity: (opacity: number) => void;
  setColourForTarget: (target: Selection | null, hex: string | null) => void;
  setGradientForTarget: (target: Selection | null, gradient: ColourGradient | null) => void;
  /** One undo step. A locked target keeps its colour. */
  toggleColourLock: (target: Selection | null) => void;
  setGroupGradientMode: (id: string, mode: "continuous" | "members", gradient: ColourGradient) => void;
  savePaintGroup: (group: PaintGroup) => void;
  removePaintGroup: (id: string) => void;
  movePaintGroupMember: (member: PaintGroupMember, groupId: string | null, overLayerId?: string) => void;
  createPaintGroupForMember: (member: PaintGroupMember, id: string, name: string) => void;
  setBaseColour: (colour: BaseColour | null) => void;
  setRuler: (ruler: boolean) => void;
  /** Phase 6b R1: the factory's own lettering, as a Parts row rather than a staff toggle. */
  setOriginalLettering: (visible: boolean) => void;
  addLayer: (layer: Layer, pendingLogo?: PendingLogo) => void;
  /** One undo step: a copy of this layer, flipped across the face centre line. */
  mirrorLayer: (id: string) => void;
  /** A live edit; call `commit` when it is done. */
  updateLayer: (id: string, patch: LayerPatch) => void;
  /** One undo step: this layer's look goes onto every other layer. Raster ids stay printed. */
  applyLayerStyleToSelection: (id: string, rasterLayerIds: string[]) => void;
  applyZoneStyleToSelection: (id: string) => void;
  applyPaintGroupStyleToSelection: (id: string, rasterLayerIds: string[]) => void;
  /** Remember this part's colour and material. Does not change the model. */
  copyPartStyle: (index: number) => void;
  /** Write the copied look onto this part. */
  pastePartStyle: (index: number) => void;
  /** One undo step: apply the copied look to selected eligible parts. */
  applyCopiedPartStyleToSelection: () => void;
  /** One undo step: apply an official public finish to the selected compatible parts, layers and zones. */
  applyOfficialFinishToSelection: (finish: BulkFinish, rasterLayerIds: string[]) => void;
  /** One undo step: apply a custom Pantone/HEX colour, removing official finish identity. */
  applyCustomColourToSelection: (custom: CustomColour, rasterLayerIds: string[]) => void;
  applyLayerOpacityToSelection: (opacity: number) => void;
  applyLayerOpacityGradientToSelection: (from: number, to: number, reverse?: boolean) => void;
  applyLayerAppearanceAssignmentsToSelection: (colours: readonly LayerColourAssignment[], opacityFrom?: number, opacityTo?: number, reverseOpacity?: boolean, roughness?: readonly LayerRoughnessAssignment[], metalness?: readonly LayerMetalnessAssignment[], ior?: readonly LayerIorAssignment[], clearcoat?: readonly LayerClearcoatAssignment[], clearcoatRoughness?: readonly LayerClearcoatRoughnessAssignment[]) => void;
  /** One undo step for discrete roughness/metalness values on assigned part and zone targets. */
  applyScopedMaterialGradientToSelection: (assignments: readonly ScopedMaterialGradientAssignment[], availableFinishIds: readonly string[], rasterLayerIds?: readonly string[]) => void;
  /** Forget the copied look. Parts already pasted stay as they are. */
  clearCopiedPartStyle: () => void;
  /** View-only. Does not touch the recipe. */
  setViewportBackgroundHex: (hex: string) => void;
  /** View-only outline for one part. Does not touch the recipe. */
  patchOutlinePart: (index: number, patch: Partial<OutlineSettings>) => void;
  /** View-only outline for one branding layer. Does not touch the recipe. */
  patchOutlineLayer: (id: string, patch: Partial<OutlineSettings>) => void;
  toggleWireframePart: (index: number) => void;
  toggleWireframeLayer: (id: string) => void;
  /** One tool at a time. The foreground colour stays. */
  setEditorTool: (tool: "select" | "eyedropper" | "bucket" | "eraser" | "sameColour" | "isolate") => void;
  /** Read this part and paint it onto the other selected part. Stays the eyedropper. */
  sampleEyedropper: (index: number) => void;
  /** Paint the foreground colour onto this part. One undo step. */
  paintPart: (index: number) => void;
  /** Clear this part's own colour. One undo step. A lock keeps it. */
  erasePart: (index: number) => void;
  /** Select this part and every other part that shows the same colour. */
  selectSameColour: (index: number) => void;
  removeLayer: (id: string) => void;
  moveLayer: (from: number, to: number) => void;
  /** Selects a layer, a zone or a part — or nothing. */
  /** A modifier click toggles an item in the current selection. */
  select: (selection: Selection | null, additive?: boolean) => void;
  /** Add a contiguous same-kind range while keeping the current mixed selection. */
  selectRange: (range: Selection[]) => void;
  /** Preserve artwork layer selection while clearing targets bound to model geometry. */
  clearGeometrySelections: () => void;
  clearSelection: () => void;
  setHoveredPart: (index: number | null) => void;
  commit: () => void;
  beginDrag: () => void;
  endDrag: () => void;
  undo: () => void;
  redo: () => void;
  setModelFrame: (frame: ModelFrame | null) => void;
  setModelSizeMm: (mm: number | null) => void;
  setPartsReport: (report: PartsReport | null) => void;
  setPaintZone: (zoneId: string | null, tool?: "brush" | "lasso" | "subtract" | "contour" | "edit") => void;
  setBrushRadius: (mm: number) => void;
  /** Phase 6b R1: which OBJ groups the buyer has hidden. */
  setHiddenGroups: (indices: number[]) => void;
  toggleHiddenGroup: (index: number, preview?: boolean) => void;
  isolatePart: (index: number, preview?: boolean) => void;
  /** Show only this part. The same part again restores the recipe's visibility. */
  toggleIsolatePart: (index: number) => void;
  /** User labels are keyed by OBJ child index and persist with the recipe. */
  renamePart: (index: number, name: string) => void;
  /** Phase 6b R2: zones are edited like layers — live while dragging, one undo entry per change. */
  addZone: (zone: Zone) => void;
  startZoneDraft: (zone: Zone) => void;
  confirmZoneDraft: () => void;
  cancelZoneDraft: () => void;
  setZonePicking: (picking: boolean) => void;
  setZonePreviewVisible: (visible: boolean) => void;
  updateZone: (id: string, patch: Partial<ZoneDraft>) => void;
  removeZone: (id: string) => void;
  /** Replaces the pending files wholesale — used when a draft is read back. */
  setPendingLogos: (logos: Record<string, PendingLogo>) => void;
  setLocalModel: (file: Omit<LocalModel, "appearanceMode"> | null) => void;
  setModelMaterialOverride: (materials: ModelMaterialOverride) => void;
  setLocalAppearanceMode: (mode: LocalModel["appearanceMode"]) => void;
  setModelAppearanceMode: (mode: LocalModel["appearanceMode"]) => void;
}

const history = (s: EditorState): History<VersionSnapshot | null> => ({
  recipe: s.recipe,
  past: s.past,
  future: s.future,
  checkpoint: s.checkpoint,
  context: s.versionContext,
  pastContexts: s.pastVersionContexts,
  futureContexts: s.futureVersionContexts,
  checkpointContext: s.checkpointVersionContext,
});
const editorHistoryFields = (value: History<VersionSnapshot | null>) => ({
  recipe: value.recipe,
  past: value.past,
  future: value.future,
  checkpoint: value.checkpoint,
  versionContext: value.context,
  pastVersionContexts: value.pastContexts,
  futureVersionContexts: value.futureContexts,
  checkpointVersionContext: value.checkpointContext,
});
const startEditorHistory = (recipe: DraftRecipe, context: VersionSnapshot | null = null) => editorHistoryFields(startHistory(recipe, context));
const discrete = (s: EditorState, next: (recipe: DraftRecipe) => DraftRecipe) => editorHistoryFields(applyDiscrete(history(s), next));

function partColourAt(s: EditorState, index: number): { name: string; hex: string } | null {
  const group = s.partsReport?.groups.find((part) => part.index === index);
  const fallback = group?.renderedMaterials?.[0]?.colour ?? group?.materials?.[0]?.colour ?? null;
  const hex = visiblePartHex(s.recipe, index, fallback);
  return hex ? { name: group?.name ?? String(index), hex } : null;
}

/** Artwork samples once across the selection. Legacy colour tools stay armed. */
function eyedropperPick(s: EditorState, index: number): EditorState | Partial<EditorState> {
  if (!s.eyedropperArmed) return s;
  if (s.recipe.artwork_key && !s.localModel && s.partsReport?.inspection?.key===s.recipe.artwork_key) {
    const parts=s.partsReport.groups;
    const source=parts.find(p=>p.index===index);
    if (!source) return s;
    const clip=capturePartStyle(s.recipe,index,source.name,null);
    const scope=artworkScope(s.recipe,parts,s.selection,s.multiSelection);
    const targets=scope.whole ? [] : scope.indices.filter(i=>i!==index);
    const next=targets.length ? applyPartStyleClip(s.recipe,clip,targets) : s.recipe;
    const applied=next===s.recipe ? {} : discrete(s,()=>next);
    return {...applied,copiedPartStyle:clip,partStylePastedCount:next===s.recipe ? 0 : targets.length,partStylePastedOn:null,
      eyedropperArmed:false,eyedropperNotice:partColourAt(s,index),hoveredPartIndex:null};
  }
  const colour = partColourAt(s, index);
  if (!colour) return s;
  const selectedId = s.selection?.kind === "part" ? s.selection.id : null;
  const paint = !!selectedId && selectedId !== String(index) && !isColourLocked(s.recipe, { kind: "part", id: selectedId });
  const painted = paint ? discrete(s, (recipe) => applyScopedColour(recipe, { kind: "part", id: selectedId }, colour.hex)) : {};
  const name = paint ? s.partsReport?.groups.find((part) => String(part.index) === selectedId)?.name ?? selectedId : null;
  return { ...painted, eyedropperNotice: colour, paintTargetName: name };
}

function partsMatchingColour(s: EditorState, index: number): number[] {
  const colour = partColourAt(s, index);
  if (!colour) return [index];
  const hex = colour.hex.toUpperCase();
  return (s.partsReport?.groups ?? [])
    .filter((part) => partColourAt(s, part.index)?.hex.toUpperCase() === hex)
    .map((part) => part.index);
}

function paintIndices(s: EditorState, indices: number[], hex: string | null): EditorState | Partial<EditorState> {
  const targets = [...new Set(indices)].filter((index) => Number.isInteger(index) && index >= 0 && !isColourLocked(s.recipe, { kind: "part", id: String(index) }));
  if (!targets.length) return s;
  const name = s.partsReport?.groups.find((part) => part.index === targets[0])?.name ?? String(targets[0]);
  return {
    ...discrete(s, (recipe) => {
      let next = recipe;
      for (const index of targets) next = applyScopedColour(next, { kind: "part", id: String(index) }, hex);
      return next;
    }),
    paintTargetName: hex ? name : null,
  };
}
const syncLocalAppearance = (s: EditorState, recipe: DraftRecipe) =>
  s.localModel ? { localModel: { ...s.localModel, appearanceMode: recipe.view.local_appearance_mode ?? (s.localModel.hasSourceAppearance ? "source" : "finish") } } : {};
function releaseLocalModel(model: LocalModel | null) {
  if (!model) return;
  for (const url of new Set([model.url, ...(model.resourceUrls ?? [])])) URL.revokeObjectURL(url);
}
function releaseMaterialOverride(materials: ModelMaterialOverride | null) {
  materials?.resourceUrls.forEach((url) => URL.revokeObjectURL(url));
}
const resetModelState = {
  modelFrame: null,
  layoutFonts:null, guide:null, trialFit:null, traceEdge:null, fitArtwork: null,
  suggestPlacement: null,
  pendingPlacements: [],
  faceCheck: null,
  faceBlocked: false,
  modelSizeMm: null,
  partsReport: null,
  previewHiddenParts: [],
  selection: null,
  multiSelection: [],
  partAdditive: false,
  hoveredPartIndex: null,
  isolatedPartIndex: null,
  copiedPartStyle: null,
  partStylePastedOn: null,
  partStylePastedCount: null,
  eyedropperArmed: false,
  paintBucketArmed: false,
  eraserArmed: false,
  sameColourArmed: false,
  matchedPartIndices: [],
  isolateToolArmed: false,
  eyedropperNeedSelection: false,
  eyedropperNotice: null,
  paintTargetName: null,
  zoneTool: "brush" as const,
  paintZoneId: null,
  zoneDraft: null,
  zonePicking: false,
  zonePreviewVisible: true,
  dragging: false,
  flushSeq: 0,
};
/**
 * Keeps the selection only if the restored recipe still holds it. A part is
 * the model's, not the recipe's, so an undo never deselects one.
 */
function keepSelection(s: EditorState, recipe: DraftRecipe): Selection | null {
  const selection = s.selection;
  if (!selection) return null;
  if (selection.kind === "layer") return recipe.layers.some((l) => l.id === selection.id) ? selection : null;
  if (selection.kind === "zone") return (recipe.zones ?? []).some((z) => z.id === selection.id) ? selection : null;
  if (selection.kind === "group") return recipe.paint_groups?.some(group => group.id === selection.id) ? selection : null;
  return selection;
}

function keepSelections(s: EditorState, recipe: DraftRecipe): Selection[] {
  return s.multiSelection.filter(item => {
    if (item.kind === "layer") return recipe.layers.some(layer => layer.id === item.id);
    if (item.kind === "zone") return (recipe.zones ?? []).some(zone => zone.id === item.id);
    if (item.kind === "group") return recipe.paint_groups?.some(group => group.id === item.id) ?? false;
    return true;
  });
}

function activeAfterFilter(s: EditorState, recipe: DraftRecipe, selections: Selection[]): Selection | null {
  return keepSelection(s, recipe) ?? selections.at(-1) ?? null;
}

function withoutSourceVersion(recipe: DraftRecipe): DraftRecipe {
  const next = { ...recipe };
  delete next.source_version_id;
  return next;
}

/** Clears the selection when the thing it points at is the one being removed. */
const withoutSelected = (s: EditorState, kind: SelectionKind, id: string): Selection | null =>
  s.selection && s.selection.kind === kind && s.selection.id === id ? null : s.selection;

export const useEditorStore = create<EditorState>((write) => {
  // Guard the common mutation path, including paste, history, box and quick actions.
  const set=(update:Partial<EditorState>|((s:EditorState)=>Partial<EditorState>))=>write(s=>{
    const patch=typeof update==="function"?update(s):update;
    if(patch===s)return s;
    if(patch.hydratedFor!==undefined && patch.hydratedFor!==s.hydratedFor)
      return {...patch,policyNotice:false,manufacturing:undefined};
    const model=patch.manufacturing??s.manufacturing;
    if(s.recipe.artwork_key && s.partsReport?.inspection?.key===s.recipe.artwork_key &&
       model?.key!==s.recipe.artwork_key && patch.recipe && patch.recipe.artwork_key===s.recipe.artwork_key)
      return {policyNotice:true};
    if(!model || model.key!==s.recipe.artwork_key || patch.recipe && patch.recipe.artwork_key!==model.key)return patch;
    const groups=model.groups;
    const next={...patch};
    if(patch.recipe && patch.recipe!==s.recipe){
      const safe=enforce(s.recipe,patch.recipe,groups);
      if(!safe)return {policyNotice:true};
      next.recipe=safe;
      next.policyNotice=false;
    }
    const selected=patch.multiSelection??(patch.manufacturing?s.multiSelection:undefined);
    if(selected?.length && selected.every(m=>m.kind==="part")){
      next.multiSelection=expand(groups,selected.map(m=>Number(m.id))).map(i=>({kind:"part",id:String(i)}));
    }
    if(patch.selection!==undefined)next.policyNotice=false;
    return next;
  });
  return ({
  installPolicy:(key,layout)=>set({manufacturing:{key,groups:units(layout)}}),
  ...startEditorHistory(emptyRecipe()),
  selection: null,
  multiSelection: [],
  partAdditive: false,
  hoveredPartIndex: null,
  isolatedPartIndex: null,
  copiedPartStyle: null,
  partStylePastedOn: null,
  partStylePastedCount: null,
  eyedropperArmed: false,
  paintBucketArmed: false,
  eraserArmed: false,
  sameColourArmed: false,
  matchedPartIndices: [],
  isolateToolArmed: false,
  eyedropperNeedSelection: false,
  eyedropperNotice: null,
  paintTargetName: null,
  viewportBackgroundHex: "#F4F4F5",
  outlineParts: {},
  outlineLayers: {},
  hydratedFor: null,
  dragging: false,
  flushSeq: 0,
  modelFrame: null,
  layoutFonts:null, guide:null, trialFit:null, traceEdge:null, fitArtwork: null,
  suggestPlacement: null,
  pendingPlacements: [],
  faceCheck: null,
  faceBlocked: false,
  modelSizeMm: null,
  partsReport: null,
  previewHiddenParts: [],
  zoneTool: "brush",
  resetPreviewParts: () => set({ previewHiddenParts: [], partsReport: null }),
  paintZoneId: null,
  zoneDraft: null,
  zonePicking: false,
  zonePreviewVisible: true,
  brushRadiusMm: 1,
  pendingLogos: {},
  localModel: null,
  modelMaterialOverride: null,
  localCatalogueSnapshot: null,
  initialize: (recipe, hydratedFor, versionContext = null) =>
    set((s) => {
      releaseLocalModel(s.localModel);
      releaseMaterialOverride(s.modelMaterialOverride);
      return {
        ...startEditorHistory(recipe, versionContext),
        ...resetModelState,
        previewHiddenParts: [],
        localModel: null,
        modelMaterialOverride: null,
        localCatalogueSnapshot: null,
        hydratedFor,
        // Files an anonymous draft is still holding belong to the layers it is
        // being initialised with; anything else is from a previous product.
        pendingLogos: Object.fromEntries(Object.entries(s.pendingLogos).filter(([layerId]) => recipe.layers.some((l) => l.id === layerId))),
      };
    }),
  // The selection goes: a reloaded version's layers are not the ones that were
  // on screen, even where an id happens to survive.
  loadRecipe: (recipe) => set((s) => ({ ...discrete(s, () => recipe), ...syncLocalAppearance(s, recipe), selection: null, multiSelection: [], hoveredPartIndex: null, paintZoneId: null, zoneDraft: null, zonePicking: false })),
  loadVersion: (recipe, snapshot, versionId) => {
    const versionRecipe = { ...recipe, source_version_id: versionId };
    set((s) => ({ ...editorHistoryFields(applyDocumentDiscrete(history(s), versionRecipe, snapshot)), ...syncLocalAppearance(s, versionRecipe), selection: null, multiSelection: [], hoveredPartIndex: null, paintZoneId: null, zoneDraft: null, zonePicking: false }));
  },
  clearVersionContext: () => set((s) => editorHistoryFields(applyDocumentDiscrete(history(s), withoutSourceVersion(s.recipe), null))),
  setSizeVariantId: (id, ratio = 1, fitted) =>
    set((s) => ({ ...discrete(s, (r) => ({ ...r, size_variant_id: id, layers: fitted ?? scaleLayers(r.layers, ratio) })), zoneDraft: null, zonePicking: false, paintZoneId: null })),
  setPartAdditive: partAdditive => set({partAdditive}),
  styleSelection: (style,continuous=false) => set(s=>{
    const report = s.partsReport;
    if (!report?.inspection || s.localModel || report.inspection.key!==s.recipe.artwork_key) return s;
    const scope = artworkScope(s.recipe,report.groups,s.selection,s.multiSelection);
    const recipe = styleArtwork(s.recipe,scope,style);
    if (recipe===s.recipe) return s;
    return continuous ? {recipe} : discrete(s,()=>recipe);
  }),
  setPartFinish: (key, indices, finish) => set(s => {
    if (s.localModel || s.recipe.artwork_key !== key || s.partsReport?.inspection?.key !== key) return s;
    const targets = finishTargets(s.recipe, s.partsReport.groups, indices);
    return discrete(s, r => assignPartFinish(r, targets, finish));
  }),
  setFinishId: (id) => set((s) => {
    const next = discrete(s, (r) => r.finish_id === id && !(r.artwork_key && (r.base_colour_hex || r.base_colour || r.base_gradient)) && !r.view.original_materials && r.view.model_appearance_mode !== "source" && (!s.localModel || r.view.local_appearance_mode === "finish") ? r : {
      ...r,
      finish_id: id,
      ...(r.artwork_key && !s.localModel ? { base_colour_hex:undefined, base_colour:undefined, base_gradient:undefined } : {}),
      view: { ...r.view, original_materials: undefined, ...(s.localModel ? { local_appearance_mode: "finish" as const } : { model_appearance_mode: "finish" as const }) },
    });
    return { ...next, ...syncLocalAppearance(s, next.recipe) };
  }),
  setColourId: (id) => set((s) => {
    const next = discrete(s, (r) => r.colour_id === id && !r.base_colour_hex && !r.view.original_materials && r.view.model_appearance_mode !== "source" && (!s.localModel || r.view.local_appearance_mode === "colour") ? r : {
      ...r,
      colour_id: id, base_colour: undefined, base_colour_hex: undefined,
      view: { ...r.view, original_materials: undefined, ...(s.localModel ? { local_appearance_mode: "colour" as const } : { model_appearance_mode: "colour" as const }) },
    });
    return { ...next, ...syncLocalAppearance(s, next.recipe) };
  }),
  setBaseColour: (colour) => set((s) => isColourLocked(s.recipe, null) ? s : discrete(s, (r) => ({
    ...applyScopedColour(r, null, colour?.hex ?? null), base_colour: colour ?? undefined, view: { ...r.view, original_materials: undefined },
  }))),
  setRuler: (ruler) => set((s) => discrete(s, (r) => ({ ...r, view: { ...r.view, ruler } }))),
  setBaseColourHex: (hex) => set((s) => isColourLocked(s.recipe, null) ? s : { recipe: applyScopedColour(s.recipe, null, hex) }),
  setBaseOpacity: (opacity) => set((s) => {
    if (!Number.isFinite(opacity)) return s;
    const value = Math.max(0, Math.min(1, opacity));
    const recipe = { ...s.recipe };
    if (value < 1) recipe.base_opacity = value;
    else delete recipe.base_opacity;
    return { recipe };
  }),
  setColourForTarget: (target, hex) => set((s) => {
    if (isColourLocked(s.recipe, target)) return s;
    if (target?.kind === "part" && s.matchedPartIndices.includes(Number(target.id))) {
      return paintIndices(s, s.matchedPartIndices, hex);
    }
    return { recipe: applyScopedColour(s.recipe, target, hex) };
  }),
  setGradientForTarget: (target, gradient) => set((s) => isColourLocked(s.recipe, target) ? s : { recipe: applyScopedGradient(s.recipe, target, gradient) }),
  toggleColourLock: (target) => set((s) => discrete(s, (recipe) => {
    const id = colourLockId(target);
    const locks = recipe.colour_locks ?? [];
    const next = locks.includes(id) ? locks.filter((item) => item !== id) : [...locks, id];
    const copy = { ...recipe };
    if (next.length) copy.colour_locks = next;
    else delete copy.colour_locks;
    return copy;
  })),
  setGroupGradientMode: (id, mode, gradient) => set(s => isColourLocked(s.recipe, { kind: "group", id }) ? s : discrete(s, recipe => applyGroupGradientMode(recipe, id, mode, gradient))),
  savePaintGroup: group => set(s => {
    const next = discrete(s, recipe => putPaintGroup(recipe, group));
    const selection = next.recipe.paint_groups?.some(candidate => candidate.id === group.id) ? { kind: "group" as const, id: group.id } : s.selection;
    return { ...next, selection, multiSelection: selection ? [selection] : s.multiSelection, hoveredPartIndex: null };
  }),
  removePaintGroup: id => set(s => {
    const next = discrete(s, recipe => deletePaintGroup(recipe, id));
    const multiSelection = s.multiSelection.filter(item => !(item.kind === "group" && item.id === id));
    return { ...next, selection: withoutSelected(s, "group", id) ?? multiSelection.at(-1) ?? null, multiSelection };
  }),
  movePaintGroupMember: (member, groupId, overLayerId) => set(s => {
    const next = discrete(s, recipe => moveGroupMember(recipe, member, groupId, overLayerId));
    const selection = next.recipe === s.recipe ? s.selection : groupId === null ? { ...member } : { kind: "group" as const, id: groupId };
    return { ...next, selection, multiSelection: selection ? [selection] : [], hoveredPartIndex: null };
  }),
  createPaintGroupForMember: (member, id, name) => set(s => {
    const next = discrete(s, recipe => moveGroupMember(putPaintGroup(recipe, { id, name, members: [] }), member, id));
    const selection = { kind: "group" as const, id };
    return { ...next, selection, multiSelection: [selection], hoveredPartIndex: null };
  }),
  setOriginalLettering: (visible) => set((s) => discrete(s, (r) => ({ ...r, view: { ...r.view, original_lettering: visible } }))),
  addLayer: (layer, pendingLogo) =>
    set((s) => ({
      ...discrete(s, (r) => ({ ...r, layers: [...r.layers, layer] })),
      selection: { kind: "layer", id: layer.id },
      multiSelection: [{ kind: "layer", id: layer.id }],
      pendingPlacements: s.recipe.artwork_key && layer.kind==="logo" ? [...s.pendingPlacements,layer] : s.pendingPlacements,
      ...(pendingLogo ? { pendingLogos: { ...s.pendingLogos, [layer.id]: pendingLogo } } : {}),
    })),
  mirrorLayer: (id) =>
    set((s) => {
      const layer = s.recipe.layers.find((item) => item.id === id);
      if (!layer) return s;
      const copy = mirroredLayer(layer, randomUUID());
      const pending = s.pendingLogos[id];
      return {
        ...discrete(s, (r) => ({ ...r, layers: [...r.layers, copy] })),
        selection: { kind: "layer", id: copy.id },
        multiSelection: [{ kind: "layer", id: copy.id }],
        ...(pending ? { pendingLogos: { ...s.pendingLogos, [copy.id]: pending } } : {}),
      };
    }),
  groupLayout:(ids,name)=>set(s=>{
    const members=s.recipe.layers.filter(l=>ids.includes(l.id));
    if(members.length<2||members.some(l=>l.layoutGroup||!l.visible)||!name.trim())return s;
    const layoutGroup={id:randomUUID(),name:name.trim().slice(0,40),pinned:false};
    return discrete(s,r=>({...r,layers:r.layers.map(l=>ids.includes(l.id)?{...l,layoutGroup}:l)}));
  }),
  editLayoutGroup:(id,change)=>set(s=>{
    const g=s.recipe.layers.find(l=>l.layoutGroup?.id===id)?.layoutGroup;
    if(!g||(typeof change==="object"&&!change.name.trim()))return s;
    const layoutGroup=change==="unpack"?undefined:change==="pin"?{...g,pinned:!g.pinned}:{...g,name:change.name.trim().slice(0,40)};
    return discrete(s,r=>({...r,layers:r.layers.map(l=>l.layoutGroup?.id===id?{...l,layoutGroup}:l)}));
  }),
  copyLayoutGroup:(id,extent,rules)=>{
    let copied=false;
    set(s=>{
      const source=s.recipe.layers.filter(l=>l.layoutGroup?.id===id);
      if(!source.length||source.some(l=>!l.visible)||!s.layoutFonts)return s;
      const group={id:randomUUID(),name:source[0].layoutGroup!.name.slice(0,36)+" (2)",pinned:false};
      const pendingLogos={...s.pendingLogos};
      const copies=source.map(l=>{
        const key=randomUUID();
        if(pendingLogos[l.id])pendingLogos[key]=pendingLogos[l.id];
        return {...l,id:key,layoutGroup:group};
      });
      const fit=arrange(s.layoutFonts.getMap,rules,[...s.recipe.layers,...copies],s.layoutFonts.fonts,extent,extent,group.id);
      if(!fit||!fit.every(l=>s.faceCheck?.(l)===true))return s;
      const added=copies.map(c=>fit.find(l=>l.id===c.id)!);
      copied=true;
      return {...discrete(s,r=>({...r,layers:[...r.layers,...added]})),pendingLogos};
    });
    return copied;
  },
  transformArtwork: (edits,continuous=false) => {
    let accepted=false;
    set(s=>{
      const {guide,faceCheck,recipe,multiSelection}=s;
      const byId=new Map(edits.map(l=>[l.id,l]));
      if (!recipe.artwork_key || !guide || !faceCheck || multiSelection.length!==byId.size ||
          !multiSelection.every(item=>item.kind==="layer" && byId.has(item.id)) ||
          !validSet(recipe.layers,edits,l=>guide(l).boxes,faceCheck)) return s;
      accepted=true;
      const next={...recipe,layers:recipe.layers.map(l=>byId.get(l.id)??l)};
      return {...(continuous?{recipe:next}:discrete(s,()=>next)),faceBlocked:false};
    });
    return accepted;
  },
  applyLayout: layers=>set(s=>{
    const byId=new Map(layers.map(l=>[l.id,l]));
    const visible=s.recipe.layers.filter(l=>l.visible);
    if(!s.layoutFonts||visible.length!==byId.size||!visible.every(l=>byId.get(l.id)?.kind===l.kind)
      ||visible.some(l=>l.layoutGroup?.pinned&&byId.get(l.id)!==l)
      ||!layers.every(l=>l.visible&&s.faceCheck?.(l)===true)||!disjoint(layers,s.layoutFonts.fonts))return s;
    return discrete(s,r=>({...r,layers:r.layers.map(l=>byId.get(l.id)??l)}));
  }),
  applyPair: ({text,logo})=>set(s=>{
    if(s.faceCheck?.(text)!==true||s.faceCheck(logo)!==true)return s;
    return discrete(s,r=>({...r,layers:r.layers.map(l=>l.id===text.id?text:l.id===logo.id?logo:l)}));
  }),
  updateLayer: (id, patch) =>
    set((s) => {
      const old = s.recipe.layers.find(l => l.id === id);
      if (!old) return s;
      const next = applyLayerPatch(old, patch);
      // Keep text editable and let invalid imported drafts be repaired. Once
      // fitted, movement, rotation and size edits must remain on the face.
      if (s.faceCheck && (patch.placement || patch.style || patch.content || patch.relief || patch.appearance)
          && s.faceCheck(next) === false) {
        if (patch.placement || patch.content || s.faceCheck(old) === true) {
          // Content edits may require a different centre. Do not silently
          // move a drag across a hole or accept an out-of-bounds result.
          const centre = !old.layoutGroup?.pinned && !patch.placement && patch.content && s.suggestPlacement?.(next);
          // Keep the buyer's typed value, but never draw invalid artwork.
          if (!centre && !(s.recipe.artwork_key && patch.content && "value" in patch.content && !patch.placement))
            return { faceBlocked: true };
          if (centre) next.placement = { ...next.placement, centre_mm: centre };
        }
      }
      const typing = s.recipe.artwork_key && patch.content && "value" in patch.content && !patch.placement;
      return { faceBlocked: false, pendingPlacements: typing ? [...s.pendingPlacements.filter(l=>l.id!==id),next] : s.pendingPlacements,
        recipe: { ...s.recipe, layers: s.recipe.layers.map(l => l === old ? next : l) } };
    }),
  copyPartStyle: (index) =>
    set((s) => {
      const group = s.partsReport?.groups.find((part) => part.index === index);
      const fallback = group?.renderedMaterials?.[0]?.colour ?? group?.materials?.[0]?.colour ?? null;
      return { copiedPartStyle: capturePartStyle(s.recipe, index, group?.name ?? String(index), fallback), partStylePastedOn: null, partStylePastedCount: null };
    }),
  pastePartStyle: (index) =>
    set((s) => {
      const clip = s.copiedPartStyle;
      if (!clip || clip.sourceIndex === index) return s;
      if (clip.artworkFinish && !finishTargets(s.recipe,s.partsReport?.groups ?? [],[index]).length) return s;
      const name = s.partsReport?.groups.find((part) => part.index === index)?.name ?? String(index);
      return { ...discrete(s, (recipe) => applyPartStyleClip(recipe, clip, [index])), partStylePastedOn: name, partStylePastedCount: null };
    }),
  applyCopiedPartStyleToSelection: () => set(s => {
    const clip = s.copiedPartStyle;
    if (!clip) return s;
    const selection = s.multiSelection.length ? s.multiSelection : s.selection ? [s.selection] : [];
    const resolution = resolveBulkPartStyleTargets(selection, clip, s.partsReport?.groups ?? [], s.recipe.hidden_groups ?? [], s.recipe);
    if (clip.artworkFinish) resolution.eligibleIndices=finishTargets(s.recipe,s.partsReport?.groups ?? [],resolution.eligibleIndices);
    if (!resolution.eligibleIndices.length) return s;
    const next=applyPartStyleClip(s.recipe,clip,resolution.eligibleIndices);
    return next===s.recipe ? {partStylePastedCount:0} : { ...discrete(s,()=>next), partStylePastedOn:null, partStylePastedCount:resolution.eligibleIndices.length };
  }),
  applyOfficialFinishToSelection: (finish, rasterLayerIds) => set(s => {
    const selection = s.multiSelection.length ? s.multiSelection : s.selection ? [s.selection] : [];
    const resolution = resolveBulkFinishTargets(selection, finish, s.partsReport?.groups ?? [], s.recipe.hidden_groups ?? [], s.recipe, new Set(rasterLayerIds));
    if (!resolution.eligible.length) return s;
    return discrete(s, recipe => applyBulkOfficialFinish(recipe, finish, resolution.eligible, randomUUID));
  }),
  applyCustomColourToSelection: (custom, rasterLayerIds) => set(s => {
    const selection = s.multiSelection.length ? s.multiSelection : s.selection ? [s.selection] : [];
    const resolution = resolveBulkFinishTargets(selection, { id: "", processCode: "PAINT" }, s.partsReport?.groups ?? [], s.recipe.hidden_groups ?? [], s.recipe, new Set(rasterLayerIds), true);
    if (!resolution.eligible.length) return s;
    return discrete(s, recipe => applyBulkCustomColour(recipe, custom, resolution.eligible, randomUUID));
  }),
  applyLayerOpacityToSelection: opacity => set(s => {
    const selection = s.multiSelection.length ? s.multiSelection : s.selection ? [s.selection] : [];
    const targets = resolveBulkLayerOpacityTargets(selection, s.recipe).eligibleLayerIds;
    if (!targets.length) return s;
    const assignments = planLayerOpacityGradient(targets, opacity, opacity);
    return discrete(s, recipe => applyBulkLayerOpacity(recipe, assignments));
  }),
  applyLayerOpacityGradientToSelection: (from, to, reverse = false) => set(s => {
    const selection = s.multiSelection.length ? s.multiSelection : s.selection ? [s.selection] : [];
    const targets = resolveBulkLayerOpacityTargets(selection, s.recipe).eligibleLayerIds;
    if (targets.length < 2) return s;
    const assignments = planLayerOpacityGradient(targets, from, to, reverse);
    return discrete(s, recipe => applyBulkLayerOpacity(recipe, assignments));
  }),
  applyLayerAppearanceAssignmentsToSelection: (colours, opacityFrom, opacityTo, reverseOpacity = false, roughness = [], metalness = [], ior = [], clearcoat = [], clearcoatRoughness = []) => set(s => {
    const selection = s.multiSelection.length ? s.multiSelection : s.selection ? [s.selection] : [];
    const targets = resolveBulkLayerOpacityTargets(selection, s.recipe).eligibleLayerIds;
    if (targets.length < 2 || colours.length !== targets.length) return s;
    const targetSet = new Set(targets);
    const assignmentIds = new Set(colours.map(item => item.id));
    if (assignmentIds.size !== colours.length || [...assignmentIds].some(id => !targetSet.has(id))) return s;
    const roughnessTargets = resolveBulkLayerRoughnessTargets(selection, s.recipe).eligibleLayerIds;
    if (roughness.length && (roughness.length !== roughnessTargets.length || roughnessTargets.length < 2 || new Set(roughness.map(item => item.id)).size !== roughness.length || roughness.some(item => !roughnessTargets.includes(item.id)))) return s;
    if (metalness.length && (metalness.length !== roughnessTargets.length || roughnessTargets.length < 2 || new Set(metalness.map(item => item.id)).size !== metalness.length || metalness.some(item => !roughnessTargets.includes(item.id)))) return s;
    if (ior.length && (ior.length < 2 || new Set(ior.map(item => item.id)).size !== ior.length || ior.some(item => !roughnessTargets.includes(item.id)))) return s;
    const opacities = opacityFrom !== undefined && opacityTo !== undefined
      ? planLayerOpacityGradient(targets, opacityFrom, opacityTo, reverseOpacity)
      : [];
    if (clearcoat.length && (clearcoat.length !== roughnessTargets.length || roughnessTargets.length < 2 || new Set(clearcoat.map(item => item.id)).size !== clearcoat.length || clearcoat.some(item => !roughnessTargets.includes(item.id)))) return s;
    if (clearcoatRoughness.length && (clearcoatRoughness.length !== roughnessTargets.length || roughnessTargets.length < 2 || new Set(clearcoatRoughness.map(item => item.id)).size !== clearcoatRoughness.length || clearcoatRoughness.some(item => !roughnessTargets.includes(item.id)))) return s;
    return discrete(s, recipe => applyBulkLayerAppearanceGradient(recipe, colours, opacities, roughness, metalness, ior, clearcoat, clearcoatRoughness));
  }),
  applyScopedMaterialGradientToSelection: (assignments, availableFinishIds, rasterLayerIds = []) => set(s => {
    const selection = s.multiSelection.length ? s.multiSelection : s.selection ? [s.selection] : [];
    const resolution = resolveBulkScopedMaterialTargets(selection, s.recipe, s.partsReport?.groups ?? [], s.recipe.hidden_groups ?? [], new Set(availableFinishIds), new Set(rasterLayerIds));
    if (resolution.eligible.length < 2) return s;
    const eligibleKeys = new Set(resolution.eligible.map(item => `${item.kind}:${item.id}`));
    const assignmentKeys = new Set(assignments.map(item => `${item.target.kind}:${item.target.id}`));
    if (assignmentKeys.size !== assignments.length || assignmentKeys.size !== eligibleKeys.size || [...assignmentKeys].some(key => !eligibleKeys.has(key))) return s;
    if (assignments.some(item => (item.opacity === undefined && item.roughness === undefined && item.metalness === undefined && item.ior === undefined && item.clearcoat === undefined && item.clearcoatRoughness === undefined)
      || item.opacity !== undefined && (!Number.isFinite(item.opacity) || item.opacity < 0 || item.opacity > 1)
      || item.roughness !== undefined && (!Number.isFinite(item.roughness) || item.roughness < 0 || item.roughness > 1)
      || item.metalness !== undefined && (!Number.isFinite(item.metalness) || item.metalness < 0 || item.metalness > 1)
      || item.ior !== undefined && (!Number.isFinite(item.ior) || item.ior < 1 || item.ior > 2.333)
      || item.clearcoat !== undefined && (!Number.isFinite(item.clearcoat) || item.clearcoat < 0 || item.clearcoat > 1)
      || item.clearcoatRoughness !== undefined && (!Number.isFinite(item.clearcoatRoughness) || item.clearcoatRoughness < 0 || item.clearcoatRoughness > 1))) return s;
    return discrete(s, recipe => applyBulkScopedMaterialGradient(recipe, assignments));
  }),
  clearCopiedPartStyle: () => set({ copiedPartStyle: null, partStylePastedOn: null, partStylePastedCount: null }),
  setViewportBackgroundHex: (hex) => set((s) => {
    const colour = normalizeHex(hex);
    return colour && colour !== s.viewportBackgroundHex ? { viewportBackgroundHex: colour } : s;
  }),
  patchOutlinePart: (index, patch) => set((s) => {
    const key = String(index);
    return { outlineParts: { ...s.outlineParts, [key]: mergeOutline(s.outlineParts[key], patch) } };
  }),
  patchOutlineLayer: (id, patch) => set((s) => {
    return { outlineLayers: { ...s.outlineLayers, [id]: mergeOutline(s.outlineLayers[id], patch) } };
  }),
  toggleWireframePart: (index) => set((s) => {
    const key = String(index);
    const current = s.outlineParts[key];
    return { outlineParts: { ...s.outlineParts, [key]: mergeOutline(current, { enabled: !(current?.enabled ?? false) }) } };
  }),
  toggleWireframeLayer: (id) => set((s) => {
    const current = s.outlineLayers[id];
    return { outlineLayers: { ...s.outlineLayers, [id]: mergeOutline(current, { enabled: !(current?.enabled ?? false) }) } };
  }),
  setEditorTool: (tool) => set((s) => ({
    eyedropperArmed: tool === "eyedropper",
    paintBucketArmed: tool === "bucket",
    eraserArmed: tool === "eraser",
    sameColourArmed: tool === "sameColour",
    isolateToolArmed: tool === "isolate",
    paintTargetName: null,
    matchedPartIndices: tool === "bucket" || tool === "eraser" || tool === "sameColour" ? s.matchedPartIndices : [],
  })),
  sampleEyedropper: (index) => set((s) => eyedropperPick(s, index)),
  paintPart: (index) => set((s) => {
    const hex = s.eyedropperNotice?.hex;
    if (!s.paintBucketArmed || !hex) return s;
    const targets = s.matchedPartIndices.includes(index) ? s.matchedPartIndices : [index];
    return paintIndices(s, targets, hex);
  }),
  erasePart: (index) => set((s) => {
    if (!s.eraserArmed) return s;
    const targets = s.matchedPartIndices.includes(index) ? s.matchedPartIndices : [index];
    return paintIndices(s, targets, null);
  }),
  selectSameColour: (index) => set((s) => {
    if (!s.sameColourArmed) return s;
    const matched = partsMatchingColour(s, index);
    const multiSelection = matched.map(partIndex => ({ kind: "part" as const, id: String(partIndex) }));
    return { selection: { kind: "part", id: String(index) }, multiSelection, matchedPartIndices: matched, hoveredPartIndex: null, paintTargetName: null };
  }),
  applyLayerStyleToSelection: (id, rasterLayerIds) =>
    set((s) => {
      const raster = new Set(rasterLayerIds);
      const selection = s.multiSelection.length ? s.multiSelection : s.selection ? [s.selection] : [];
      const resolution = resolveBulkLayerStyleTargets(id, selection, s.recipe);
      if (!resolution.eligibleLayerIds.length) return s;
      return discrete(s, (recipe) => {
        const source = recipe.layers.find((layer) => layer.id === id);
        if (!source) return recipe;
        const style = copyLayerStyle(source);
        const targets = new Set(resolution.eligibleLayerIds);
        return { ...recipe, layers: recipe.layers.map((layer) => (targets.has(layer.id) ? applyLayerStyle(layer, style, raster.has(layer.id)) : layer)) };
      });
    }),
  applyZoneStyleToSelection: (id) =>
    set((s) => {
      const selection = s.multiSelection.length ? s.multiSelection : s.selection ? [s.selection] : [];
      const resolution = resolveBulkZoneStyleTargets(id, selection, s.recipe);
      if (!resolution.eligibleZoneIds.length) return s;
      return discrete(s, (recipe) => {
        const source = recipe.zones?.find((zone) => zone.id === id);
        if (!source) return recipe;
        const appearance = {
          ...source.appearance,
          ...(source.appearance.custom ? { custom: { ...source.appearance.custom } } : {}),
          ...(source.appearance.gradient ? { gradient: { ...source.appearance.gradient, ...(source.appearance.gradient.brightness ? { brightness: { ...source.appearance.gradient.brightness } } : {}) } } : {}),
        };
        const targets = new Set(resolution.eligibleZoneIds);
        return { ...recipe, zones: recipe.zones?.map((zone) => targets.has(zone.id) ? { ...zone, appearance: { ...appearance } } : zone) };
      });
    }),
  applyPaintGroupStyleToSelection: (id, rasterLayerIds) =>
    set((s) => {
      const selection = s.multiSelection.length ? s.multiSelection : s.selection ? [s.selection] : [];
      const resolution = resolveBulkPaintGroupStyleTargets(id, selection, s.recipe, s.partsReport?.groups ?? [], s.recipe.hidden_groups ?? [], new Set(rasterLayerIds));
      if (!resolution.eligibleGroupIds.length) return s;
      return discrete(s, recipe => applyBulkPaintGroupStyle(recipe, id, resolution.eligibleGroupIds));
    }),
  removeLayer: (id) =>
    set((s) => {
      const next = discrete(s, r => pruneGroupLayer({ ...r, layers: r.layers.filter(layer => layer.id !== id) }, id));
      const multiSelection = keepSelections(s, next.recipe);
      return { ...next, selection: activeAfterFilter(s, next.recipe, multiSelection), multiSelection };
    }),
  moveLayer: (from, to) =>
    set((s) =>
      discrete(s, (r) => {
        const layers = [...r.layers];
        if (from < 0 || from >= layers.length || to < 0 || to >= layers.length || from === to) return r;
        const [moved] = layers.splice(from, 1);
        layers.splice(to, 0, moved);
        return { ...r, layers };
      }),
    ),
  select: (selection, additive = false) => set(s => {
    if (s.eyedropperArmed && selection?.kind === "part") return eyedropperPick(s, Number(selection.id));
    if (s.sameColourArmed && selection?.kind === "part") {
      const matched = partsMatchingColour(s, Number(selection.id));
      return { selection, multiSelection: matched.map(index => ({ kind: "part" as const, id: String(index) })), matchedPartIndices: matched, hoveredPartIndex: null, paintTargetName: null };
    }
    if (s.isolateToolArmed && selection?.kind === "part") {
      const index = Number(selection.id);
      return { isolatedPartIndex: s.isolatedPartIndex === index ? null : index, hoveredPartIndex: null };
    }
    if (s.paintBucketArmed && selection?.kind === "part") {
      const hex = s.eyedropperNotice?.hex;
      if (!hex) return s;
      const index = Number(selection.id);
      const targets = s.matchedPartIndices.includes(index) ? s.matchedPartIndices : [index];
      return paintIndices(s, targets, hex);
    }
    if (s.eraserArmed && selection?.kind === "part") {
      const index = Number(selection.id);
      const targets = s.matchedPartIndices.includes(index) ? s.matchedPartIndices : [index];
      return paintIndices(s, targets, null);
    }
    if (s.eyedropperArmed || s.paintBucketArmed || s.eraserArmed || s.sameColourArmed || s.isolateToolArmed) return s;
    if (!additive) return { selection, multiSelection: selection ? [selection] : [], matchedPartIndices: [], hoveredPartIndex: null, zoneDraft: null, zonePicking: false, zonePreviewVisible: true, paintZoneId: selection?.kind === "zone" && selection.id === s.paintZoneId ? s.paintZoneId : null, eyedropperNeedSelection: false };
    if (!selection) return { selection: null, multiSelection: [], matchedPartIndices: [], hoveredPartIndex: null };
    const key = (item: Selection) => `${item.kind}:${item.id}`;
    const existing = s.multiSelection.length ? s.multiSelection : s.selection ? [s.selection] : [];
    const alreadySelected = existing.some(item => key(item) === key(selection));
    const multiSelection = alreadySelected ? existing.filter(item => key(item) !== key(selection)) : [...existing, selection];
    const active = alreadySelected ? multiSelection.at(-1) ?? null : selection;
    return { selection: active, multiSelection, matchedPartIndices: [], hoveredPartIndex: null, zoneDraft: null, zonePicking: false, zonePreviewVisible: true, paintZoneId: active?.kind === "zone" && active.id === s.paintZoneId ? s.paintZoneId : null, eyedropperNeedSelection: false };
  }),
  selectRange: range => set(s => {
    if (!range.length || range.some(item => item.kind !== range[0].kind)) return s;
    const current = s.multiSelection.length ? s.multiSelection : s.selection ? [s.selection] : [];
    const key = (item: Selection) => `${item.kind}:${item.id}`;
    const merged = [...current];
    const ids = new Set(current.map(key));
    for (const item of range) if (!ids.has(key(item))) { ids.add(key(item)); merged.push(item); }
    const active = range[range.length - 1];
    return { selection: active, multiSelection: merged, matchedPartIndices: [], hoveredPartIndex: null, zoneDraft: null, zonePicking: false, zonePreviewVisible: true, paintZoneId: active.kind === "zone" && active.id === s.paintZoneId ? s.paintZoneId : null };
  }),
  clearGeometrySelections: () => set(s => {
    const layers = s.multiSelection.filter(item => item.kind === "layer");
    const current = s.selection;
    const active = current?.kind === "layer" && layers.some(item => item.id === current.id)
      ? current
      : layers.at(-1) ?? null;
    return {
      selection: active,
      multiSelection: layers,
      matchedPartIndices: [],
      hoveredPartIndex: null,
      zoneDraft: null,
      zonePicking: false,
      paintZoneId: null,
      zonePreviewVisible: true,
      copiedPartStyle: null,
      partStylePastedOn: null,
      partStylePastedCount: null,
    };
  }),
  clearSelection: () => set({ selection: null, multiSelection: [], matchedPartIndices: [], hoveredPartIndex: null }),
  setHoveredPart: (index) => set((s) => s.hoveredPartIndex === index ? s : { hoveredPartIndex: index }),
  commit: () => set((s) => editorHistoryFields(commitHistory(history(s)))),
  beginDrag: () => set({ dragging: true }),
  endDrag: () => set((s) => ({ ...editorHistoryFields(commitHistory(history(s))), dragging: false, flushSeq: s.flushSeq + 1 })),
  undo: () =>
    set((s) => {
      if (s.zoneDraft) return { zoneDraft: null, zonePicking: false, paintZoneId: null, dragging: false };
      const h = undoHistory(history(s));
      const multiSelection = keepSelections(s, h.recipe);
      return { ...editorHistoryFields(h), ...syncLocalAppearance(s, h.recipe), selection: activeAfterFilter(s, h.recipe, multiSelection), multiSelection, zonePicking: false, paintZoneId: null };
    }),
  redo: () =>
    set((s) => {
      const h = redoHistory(history(s));
      const multiSelection = keepSelections(s, h.recipe);
      return { ...editorHistoryFields(h), ...syncLocalAppearance(s, h.recipe), selection: activeAfterFilter(s, h.recipe, multiSelection), multiSelection, zonePicking: false, paintZoneId: null };
    }),
  setHiddenGroups: (indices) =>
    set((s) => ({
      ...discrete(s, (r) => ({ ...r, hidden_groups: [...new Set(indices)].sort((a, b) => a - b) })),
      hoveredPartIndex: s.hoveredPartIndex != null && indices.includes(s.hoveredPartIndex) ? null : s.hoveredPartIndex,
    })),
  toggleHiddenGroup: (index, preview = false) =>
    set((s) => {
      const hidden = expandPartIndices(preview ? s.previewHiddenParts : s.recipe.hidden_groups ?? [], s.partsReport?.groups ?? []);
      if (hidden.has(index)) hidden.delete(index);
      else hidden.add(index);
      const indices = [...expandPartIndices([...hidden], s.partsReport?.groups ?? [])].sort((a, b) => a - b);
      if (preview) return { previewHiddenParts: indices };
      const next = discrete(s, (r) => {
        return { ...r, hidden_groups: indices };
      });
      return { ...next, hoveredPartIndex: indices.includes(s.hoveredPartIndex ?? -1) ? null : s.hoveredPartIndex };
    }),
  isolatePart: (index, preview = false) => set((s) => {
    const parts = s.partsReport?.groups ?? [];
    if (parts.length <= 1 || !parts.some((part) => part.index === index)) return s;
    const hidden = preview ? s.previewHiddenParts : s.recipe.hidden_groups ?? [];
    const hiddenSet = new Set(hidden);
    const alreadyIsolated = parts.every((part) => matchesPart(part, hiddenSet) === (part.index !== index));
    const next = alreadyIsolated ? [] : parts.filter((part) => part.index !== index).map((part) => part.index).sort((a, b) => a - b);
    return preview ? { previewHiddenParts: next } : { ...discrete(s, (recipe) => ({ ...recipe, hidden_groups: next })) };
  }),
  toggleIsolatePart: (index) => set((s) => ({ isolatedPartIndex: s.isolatedPartIndex === index ? null : index, hoveredPartIndex: null })),
  renamePart: (index, name) =>
    set((s) =>
      discrete(s, (r) => {
        const names = renamePartName(r.part_names ?? {}, index, name);
        return Object.keys(names).length > 0 ? { ...r, part_names: names } : { ...r, part_names: undefined };
      }),
    ),
  addZone: (zone) =>
    set((s) => ({ ...discrete(s, (r) => ({ ...r, zones: [...(r.zones ?? []), zone] })), paintZoneId: null, zonePicking: false, zonePreviewVisible: false, selection: { kind: "zone", id: zone.id }, multiSelection: [{ kind: "zone", id: zone.id }] })),
  startZoneDraft: zone => set({ zoneTool: "brush", zoneDraft: zone, selection: null, multiSelection: [], hoveredPartIndex: null, zonePreviewVisible: true, zonePicking: zone.method === "groups", paintZoneId: zone.method === "paint" ? zone.id : null }),
  confirmZoneDraft: () => set(s => s.zoneDraft ? {
    ...discrete(s, recipe => withZoneDraft(recipe, s.zoneDraft!)),
    selection: { kind: "zone" as const, id: s.zoneDraft.id }, multiSelection: [{ kind: "zone" as const, id: s.zoneDraft.id }], zoneDraft: null, zonePicking: false, zonePreviewVisible: false, paintZoneId: null,
  } : s),
  cancelZoneDraft: () => set({ zoneDraft: null, zonePicking: false, paintZoneId: null, dragging: false }),
  setZonePicking: zonePicking => set({ zonePicking, hoveredPartIndex: null }),
  setZonePreviewVisible: zonePreviewVisible => set({ zonePreviewVisible }),
  // A zone's plane and brush are live edits, like a layer's placement: the
  // pointer-up commits one undo entry.
  updateZone: (id, patch) =>
    set((s) => s.zoneDraft?.id === id ? { zoneDraft: { ...s.zoneDraft, ...patch } } : ({ recipe: { ...s.recipe, zones: (s.recipe.zones ?? []).map((z) => (z.id === id ? { ...z, ...patch } : z)) } })),
  removeZone: (id) =>
    set((s) => ({
      ...discrete(s, (r) => ({ ...r, zones: (r.zones ?? []).filter((z) => z.id !== id) })),
      selection: withoutSelected(s, "zone", id) ?? s.multiSelection.filter(item => !(item.kind === "zone" && item.id === id)).at(-1) ?? null,
      multiSelection: s.multiSelection.filter(item => !(item.kind === "zone" && item.id === id)),
      paintZoneId: s.paintZoneId === id ? null : s.paintZoneId,
      zonePicking: s.selection?.kind === "zone" && s.selection.id === id ? false : s.zonePicking,
    })),
  setModelFrame: (modelFrame) => set({ modelFrame }),
  setModelSizeMm: (modelSizeMm) => set({ modelSizeMm }),
  setPartsReport: (partsReport) => set({ partsReport }),
  shiftZones: (ids, direction) => set(s => {
    if (s.zoneDraft) return s;
    const zones = s.recipe.zones ?? [];
    const next = moveZones(zones, ids, direction);
    if (next.every((zone, i) => zone === zones[i])) return s;
    return { ...discrete(s, recipe => ({ ...recipe, zones: next })), zonePreviewVisible: false, paintZoneId: null, zonePicking: false };
  }),
  // Arming a surface tool selects its zone.
  setPaintZone: (paintZoneId, zoneTool = "brush") => set((s) => {
    const selection = paintZoneId && s.zoneDraft?.id !== paintZoneId ? { kind: "zone" as const, id: paintZoneId } : s.selection;
    return { paintZoneId, zoneTool, ...(paintZoneId ? {zonePreviewVisible:true} : {}), hoveredPartIndex: null, zonePicking: false, selection, multiSelection: selection ? [selection] : [] };
  }),
  setBrushRadius: (brushRadiusMm) => set({ brushRadiusMm }),
  setPendingLogos: (pendingLogos) => set({ pendingLogos }),
  setLocalModel: (localModel) =>
    set((s) => {
      releaseMaterialOverride(s.modelMaterialOverride);
      if (s.localModel?.url !== localModel?.url) releaseLocalModel(s.localModel);
      if (!localModel) {
        return {
          ...resetModelState,
          // Restore the catalogue's selection, not a part/layer selected in
          // the temporary file. Its full undo/redo history comes back too.
          ...(s.localCatalogueSnapshot ?? {}),
          localModel: null,
          modelMaterialOverride: null,
          localCatalogueSnapshot: null,
        };
      }
      const localCatalogueSnapshot = s.localCatalogueSnapshot ?? {
        ...editorHistoryFields(history(s)),
        selection: s.selection,
        multiSelection: s.multiSelection,
        pendingLogos: s.pendingLogos,
        flushSeq: s.flushSeq,
      };
      const recipe = emptyRecipe();
      recipe.view.ruler = s.recipe.view.ruler;
      return {
        ...startEditorHistory(recipe),
        ...resetModelState,
        pendingLogos: {},
        localModel: { ...localModel, appearanceMode: localModel.hasSourceAppearance ? "source" : "finish" },
        modelMaterialOverride: null,
        localCatalogueSnapshot,
      };
    }),
  setModelMaterialOverride: (modelMaterialOverride) => set((s) => {
    releaseMaterialOverride(s.modelMaterialOverride);
    const key = s.localModel ? "local_appearance_mode" : "model_appearance_mode";
    const next = discrete(s, (r) => r.view[key] === "source" ? r : { ...r, view: { ...r.view, [key]: "source" as const } });
    return { ...next, ...syncLocalAppearance(s, next.recipe), modelMaterialOverride };
  }),
  setLocalAppearanceMode: (appearanceMode) =>
    set((s) => {
      if (!s.localModel) return s;
      const next = discrete(s, (r) => (r.view.local_appearance_mode ?? (s.localModel.hasSourceAppearance ? "source" : "finish")) === appearanceMode ? r : {
        ...r,
        view: { ...r.view, local_appearance_mode: appearanceMode },
      });
      return { ...next, ...syncLocalAppearance(s, next.recipe) };
    }),
  setModelAppearanceMode: (mode) => set((s) => discrete(s, (r) => ({ ...r, view: { ...r.view, original_materials: mode === "source" || undefined, model_appearance_mode: mode } }))),
});
});

/**
 * Stable empties for the optional recipe fields: a selector that returns a new
 * `[]` every call re-renders for ever (zustand compares by reference).
 */
export const EMPTY_NUMBERS: number[] = [];
export const EMPTY_ZONES: Zone[] = [];
export const EMPTY_OVERLAPS: [number, number][] = [];

export const selectZones = (s: EditorState): Zone[] => s.recipe.zones ?? EMPTY_ZONES;
export const selectHiddenGroups = (s: EditorState): number[] => s.recipe.hidden_groups ?? EMPTY_NUMBERS;

/** Recipe hides, unless one part is soloed. Solo never writes `hidden_groups`. */
export function hiddenGroupsForView(groupIndices: number[], recipeHidden: number[], isolatedPartIndex: number | null): number[] {
  if (isolatedPartIndex == null || !groupIndices.includes(isolatedPartIndex)) return recipeHidden;
  return groupIndices.filter((index) => index !== isolatedPartIndex);
}
export const selectZoneOverlaps = (s: EditorState): [number, number][] => s.partsReport?.overlaps ?? EMPTY_OVERLAPS;

/** The selected layer / zone / part, or null when something else is selected. */
export const selectSelectedLayerId = (s: EditorState): string | null => (s.selection?.kind === "layer" ? s.selection.id : null);
export const selectSelectedZoneId = (s: EditorState): string | null => (s.selection?.kind === "zone" ? s.selection.id : null);
export const selectSelectedPartIndex = (s: EditorState): number | null => (s.selection?.kind === "part" ? Number(s.selection.id) : null);

export function outlineForPart(s: Pick<EditorState, "outlineParts">, index: number): OutlineSettings {
  return s.outlineParts[String(index)] ?? DEFAULT_OUTLINE;
}

export function outlineForLayer(s: Pick<EditorState, "outlineLayers">, id: string): OutlineSettings {
  return s.outlineLayers[id] ?? DEFAULT_OUTLINE;
}

export const selectCanUndo = (s: EditorState) => canUndo(history(s));
export const selectCanRedo = (s: EditorState) => canRedo(history(s));
import type { BaseColour } from "../lib/pantone";
