import {useStructure} from "../hooks/useStructure";
import { nextHit } from "../lib/partSelection";
import { useCanvasParts, pickCanvasPart } from "../store/canvasParts";
import { useFinishHover } from "../store/finishHover";
import {toModel} from "../lib/layoutFaces";
import { artworkDirection, artworkHome } from "../lib/artworkInspection";
import { displayBatches, visibleRuns } from "../lib/displayBatch";
import type { Rules } from "../lib/processingRules";
import { placementFixture } from "../lib/placementFixtures";
import { useFaceCheck, productGeometry } from "../hooks/useFaceCheck";
import { productRelief } from "../lib/materials/productRelief";
import { compilePreviewFinish, previewMetal, type FinishPreview } from "../lib/materials/approvedPreview";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useLoader, useThree, type ThreeEvent } from "@react-three/fiber";
import { ContactShadows } from "@react-three/drei";
import * as THREE from "three";
import { disposePreviewScene } from "../lib/localModelPreview";
import { MTLLoader } from "three/examples/jsm/loaders/MTLLoader.js";
import { ModelFileLoader } from "../lib/ModelFileLoader";
import { hasSourceMaterials, modelFormat } from "../lib/catalogueModel";
import { detectModelParts, matchesPart, sourceFace, type PartIdentity } from "../lib/modelParts";
import { describeSourceMaterials, hasSourceAppearance, sourcePhysicalMaterial } from "../lib/modelMaterials";
import { modelFormatFromName, type ModelFormat } from "../lib/modelFormat";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { EditorColour } from "../hooks/useEditorProduct";
import { decoratedFaceRotation, withSmoothNormals } from "../lib/prepareModel";
import { MeshBVH } from "three-mesh-bvh";
import { applyBakedOcclusion, bakeOcclusion, occlusionKey, type BakeStats } from "../lib/ambientOcclusion";
import { DEFAULT_OUTLINE, EMPTY_ZONES, outlineForLayer, outlineForPart, selectSelectedPartIndex, useEditorStore } from "../store/useEditorStore";
import { applyModelOpacity, colourMaterial, finishMaterial, materialWithColour, materialWithGradient, applyMaterialGradient, type FinishMaterialInput } from "../lib/finishMaterial";
import type { Layer, Zone } from "../lib/recipe";
import { decodeRuns, encodeRuns, facesForGroups, facesForPlane, resolveZones, totalFaces } from "../lib/zones";
import { zonePatch, applyShaderPatches, clonePatched, type ShaderPatchOptions, type ZoneStyle } from "../lib/shaderPatch";
import { gradientBoundsFor, type GradientPaint } from "../lib/gradient";
import { findMemberGroup, memberGradientColour, unionGradientBounds } from "../lib/paintGroups";
import type { LogoSource } from "../hooks/useLogoAssets";
import { BrandingMeshes, type TextSceneReport } from "./branding/BrandingMeshes";
import { cornersOf, fitDistance, homeDirection, type BoundsMm } from "../lib/framing";
import { SelectionOutlinePass } from "./SelectionOutlinePass";
import { WireframeOverlay, type OutlineMeshItem } from "./WireframeOverlay";
import { ZoneLasso } from "./branding/ZoneLasso";
import { ZonePlaneHandle, ZoneSelectionPreview } from "./branding/ZoneSelectionPreview";
import { brandingLayerId } from "../lib/wireframeMeshes";
import { boundedZonePlane } from "../lib/zones";
import { defaultPartName } from "../lib/partNames";
import type { MaterialRecipe } from "../lib/materials/recipe";
import type { MaterialSurface } from "../lib/materials/surfaceFrame";
import { DESIGN_EXPORT_ROOT_NAME, EXPORT_EXCLUDE_USER_DATA_KEY, EXPORT_PART_ID_USER_DATA_KEY } from "../lib/exportScene";

interface EditorModelProps {
  url: string;
  multiFace?: boolean;
  processingRules?: Rules | null;
  approvedFinish?: string;
  finishPreview?: FinishPreview;
  /** Original filename or storage path — blob URLs have no extension. */
  sourceName?: string | null;
  /** `products.model_scale_factor` — mm per raw OBJ unit at the reference variant (E1 collision 1). */
  scaleFactor: number;
  /** `variantMm / referenceMm` — a product-size change, not a unit reinterpretation (E1 collision 3). */
  variantScale: number;
  /** Real-world size of the selected variant. Kept for the ruler (Phase 4e) — not used for scaling. */
  sizePrimaryMm: number;
  isMetal: boolean;
  finish: FinishMaterialInput | null;
  colour: EditorColour | null;
  baseColourHex?: string;
  baseOpacity?: number;
  sourceMaterials: boolean;
  controlsRef: RefObject<OrbitControlsImpl>;
  /** The explicit model-plus-artwork subtree used by local export adapters. */
  exportContentRef?: RefObject<THREE.Group>;
  /** Reports the rendered primary dimension in mm, for the viewport's `data-model-size-mm`. */
  onModelSizeMm?: (mm: number) => void;
  /** Reports the model-local bounds (already × factor × variantScale, i.e. in mm) for the ruler (Phase 4e, C4). */
  onRulerMeasurements?: (measurements: RulerMeasurements) => void;
  /** The face top in the face frame, mm — the plane the on-model handles drag on (4i). */
  onFaceZ?: (z: number) => void;
  /** OBJ group indices (file order) of the product's marked branding (4d). */
  markedGroupIndices: number[];
  /** Hide the marked groups — the buyer view (4j); the Parts list toggles it (6b R1). */
  hideMarked: boolean;
  /** Phase 6b R1: OBJ groups the buyer hid in the Parts list. */
  hiddenGroups?: number[];
  /** Phase 6b R2: the zones to mask the part's material with, in order. */
  zones?: Zone[];
  zoneStyles?: ZoneStyle[];
  showRegionTools?: boolean;
  /** Hides view-only selection, wireframe and zone guides without changing selection state. */
  showEditingGuides?: boolean;
  /** Only the primary format may read or write recipe part indices; alternate parts remain inspectable. */
  primaryParts?: boolean;
  /** Phase 6b R1/R2: what the model is made of, and what the zones cover. */
  onPartsReport?: (report: PartsReport) => void;
  /** Phase 6b R4: whether the occlusion bake is running, and what it cost. */
  onOcclusionState?: (state: "idle" | "pending" | "ready") => void;
  onBakeStats?: (stats: BakeStats) => void;
  /** Reports how many of the model's meshes are drawn, and how many it has. */
  onMeshCount?: (drawn: number, total: number) => void;
  /** The recipe's layers, drawn on the face — siblings of the model, never inside its measured bounds. */
  layers: Layer[];
  /** The artwork behind each logo layer, by layer id (4k, 6a). */
  logoSources: Record<string, LogoSource>;
  /** Phase 6a R2: per-layer appearance materials, by layer id. */
  layerMaterials?: Record<string, THREE.MeshPhysicalMaterial>;
  onTextReport?: (report: TextSceneReport) => void;
}

interface CalibrationPass {
  recipe: MaterialRecipe | null;
  prepare: (geometry: THREE.BufferGeometry, meshToProductMm: THREE.Matrix4, frontZ: number) => MaterialSurface | null;
  compile: (recipe: MaterialRecipe, surface: MaterialSurface) => THREE.MeshPhysicalMaterial;
}

export function EditorModel(props: EditorModelProps) {
  const local = useEditorStore(s => s.localModel);
  const source = useLoader(ModelFileLoader, props.url, loader => {
    loader.formatHint = modelFormatFromName(props.sourceName) ?? "obj";
    loader.materialTextHint = local?.materialText ?? null;
    loader.coalesceGlbPrimitiveMeshes = !!local;
  });
  useEffect(() => () => {
    if (!props.url.startsWith("blob:") && !props.url.startsWith("display:")) return;
    useLoader.clear(ModelFileLoader, props.url);
    disposePreviewScene(source);
  }, [props.url, source]);
  return <EditorModelScene {...props} source={source} />;
}

/** What the Parts list and the strip read back (6b R1/R2/R7). */
export type PartBoundsMm = { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };

export interface PartsReport {
  inspection?: { rules?:Rules|null; key:string; meshes:THREE.Mesh[]; largest:number; gl:THREE.WebGLRenderer; studio:THREE.Scene };
  fixture?: ReturnType<typeof placementFixture>;
  groups: (PartIdentity & { name: string; faces: number; visible: boolean; bounds: PartBoundsMm; materials?: ReturnType<typeof describeSourceMaterials>; renderedMaterials?: ReturnType<typeof describeSourceMaterials> })[];
  hasSourceAppearance?: boolean;
  materialWarnings?: string[];
  /** The model's own extent, mm — the plane zone's slider range. */
  bounds: PartBoundsMm;
  /** Faces each zone actually covers, in zone order, and the pairs that overlap. */
  zoneFaces: number[];
  /** True only when every current model mesh has a safe per-face mask export map. */
  zoneExportSupported: boolean;
  overlaps: [number, number][];
  totalFaces: number;
}

function hasSafeZoneExportMap(meshes: THREE.Mesh[]) {
  return meshes.every(mesh => {
    const position = mesh.geometry.getAttribute("position");
    const zoneIndex = mesh.geometry.getAttribute("zoneIndex");
    const index = mesh.geometry.index;
    const elementCount = index?.count ?? position?.count ?? 0;
    if (!position || !zoneIndex || elementCount % 3 !== 0 || zoneIndex.count < position.count || mesh.geometry.getAttribute("skinIndex") || mesh.geometry.getAttribute("skinWeight") || Object.values(mesh.geometry.morphAttributes).some(attributes => attributes.length > 0)) return false;
    for (let element = 0; element < elementCount; element += 3) {
      const vertices = index
        ? [index.getX(element), index.getX(element + 1), index.getX(element + 2)]
        : [element, element + 1, element + 2];
      const slot = Math.round(zoneIndex.getComponent(vertices[0], 0));
      if (Math.round(zoneIndex.getComponent(vertices[1], 0)) !== slot || Math.round(zoneIndex.getComponent(vertices[2], 0)) !== slot) return false;
    }
    return true;
  });
}

export interface RulerMeasurements {
  diameterMm: number;
  thicknessMm: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/**
 * `MeshPhysicalMaterial` straight from the finish row: the database derives
 * base colour, metalness, roughness, anisotropy and clearcoat (3b/3c). An
 * antique finish (`two_tone`) mixes buffed metal and oxide by baked occlusion.
 * A non-metal product renders its colour as a plain dielectric.
 */
export function EditorModelScene({
  source,
  calibration,
  url,
  sourceName,
  multiFace,
  processingRules,
  approvedFinish,
  finishPreview,
  scaleFactor,
  variantScale,
  sizePrimaryMm,
  isMetal,
  finish,
  colour,
  baseColourHex,
  baseOpacity = 1,
  sourceMaterials: explicitSource,
  controlsRef,
  exportContentRef,
  onModelSizeMm,
  onRulerMeasurements,
  onFaceZ,
  markedGroupIndices,
  hideMarked,
  onMeshCount,
  layers,
  logoSources,
  layerMaterials,
  hiddenGroups,
  zones,
  zoneStyles,
  showRegionTools = true,
  showEditingGuides = true,
  primaryParts = true,
  onPartsReport,
  onOcclusionState,
  onBakeStats,
  onTextReport,
}: EditorModelProps & { source: THREE.Object3D; calibration?: CalibrationPass }) {
  const localModel = useEditorStore((s) => s.localModel);
  const materialOverride = useEditorStore((s) => s.modelMaterialOverride?.modelUrl === url ? s.modelMaterialOverride : null);
  const productionKey = url.startsWith("display:") && !calibration ? url.slice(8) : undefined;
  const partCount=useEditorStore(s=>s.partsReport?.inspection?.key===productionKey?s.partsReport?.groups.length??0:0);
  const layoutRules=useStructure(productionKey,partCount);
  const productionDesign=useEditorStore(s=>s.hydratedFor);
  useEffect(()=>{
    if(productionKey && partCount && layoutRules!==undefined)useEditorStore.getState().installPolicy(productionKey,layoutRules??[]);
  },[productionKey,partCount,layoutRules,productionDesign]);
  const selectedPartIndex = useEditorStore(selectSelectedPartIndex);
  const isolated = useEditorStore(s => url.startsWith("display:") ? s.isolatedPartIndex : null);
  const hoveredPartIndex = useEditorStore((s) => s.hoveredPartIndex);
  const pointIndex = hoveredPartIndex ?? isolated ?? selectedPartIndex;
  const setHoveredPart = useEditorStore((s) => s.setHoveredPart);
  const select = useEditorStore((s) => s.select);
  const modelAppearanceMode = useEditorStore((s) => s.recipe.view.model_appearance_mode);
  const partFinishes = useEditorStore(s => primaryParts && !calibration ? s.recipe.part_finishes : undefined);
  const partColours = useEditorStore((s) => primaryParts && !calibration ? s.recipe.part_colours : undefined);
  const baseGradient = useEditorStore(s => calibration ? undefined : s.recipe.base_gradient);
  const partGradients = useEditorStore(s => primaryParts && !calibration ? s.recipe.part_gradients : undefined);
  const paintGroups = useEditorStore(s => primaryParts && !calibration ? s.recipe.paint_groups : undefined);
  const selection = useEditorStore(s => s.selection);
  const zoneDraft = useEditorStore(s => s.zoneDraft);
  const zonePicking = useEditorStore(s => s.zonePicking);
  const editingZone = zoneDraft ?? (selection?.kind === "zone" ? zones?.find(zone => zone.id === selection.id) : null);
  const { camera, gl, scene:studio, raycaster, size: viewport } = useThree();

  const preserveSource = !calibration && (explicitSource || (localModel ? localModel.appearanceMode === "source" : (materialOverride || hasSourceAppearance(source)) && (!modelAppearanceMode || modelAppearanceMode === "source")));
  const twoTone = !preserveSource && !!(isMetal && finish?.two_tone);
  const fixture = import.meta.env.DEV ? calibration : undefined;
  const isCalibration = !!fixture;

  // Geometry prep is per loaded file: smooth normals where missing, then the
  // rotation that brings the decorated face to +Z.
  const { prepared, parts, placement } = useMemo(() => {
    const group = source.clone(true);
    const meshes = group.children.filter((child): child is THREE.Mesh => child instanceof THREE.Mesh);
    const display = url.startsWith("display:");
    for (const mesh of meshes) {
      if (display) {
        // Already oriented, non-indexed and supplied with factory normals.
        const geometry = new THREE.BufferGeometry();
        for (const key of ["position","normal"]) geometry.setAttribute(key,mesh.geometry.getAttribute(key));
        mesh.geometry = geometry;
        continue;
      }
      const original = mesh.geometry;
      const smoothed = withSmoothNormals(mesh.geometry);
      // Zones carry a slot per face (6b R2), which an indexed geometry cannot
      // hold: one shared vertex would have to be in two zones at once.
      mesh.geometry = smoothed.getIndex() ? smoothed.toNonIndexed() : smoothed.clone();
      if (smoothed !== original) smoothed.dispose();
    }
    if (!display) group.quaternion.copy(decoratedFaceRotation(group));
    const modelName = sourceName ?? localModel?.name ?? url;
    const detectedFormat = modelFormatFromName(modelName) ?? modelFormat(url);
    const detection = display ? null : detectedFormat === "stl" ? "stl" : hasSourceMaterials(modelName) || !!localModel?.hasSourceAppearance ? "materials" : null;
    const parts = detectModelParts(meshes, detection);
    if (parts.length !== meshes.length) {
      const retained = new Set(parts.map(({ mesh }) => mesh));
      for (const mesh of meshes) {
        group.remove(mesh);
        if (!retained.has(mesh)) mesh.geometry.dispose();
      }
      for (const { mesh } of parts) group.add(mesh);
    }
    return { prepared: group, parts, placement: display ? null : placementFixture(meshes.map(m => m.geometry)) } as const;
  }, [source, url, sourceName, localModel?.name, localModel?.hasSourceAppearance]);
  useEffect(() => () => prepared.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) (child as THREE.Mesh).geometry.dispose();
  }), [prepared]);
  // Material is assigned separately so changing the finish never rebuilds
  // the object — which would re-run framing and yank the camera.
  const { model, renderedSizeMm } = useMemo(() => {
    const clone = prepared.clone(true);

    // Stored scale, never a force-rescale (E1 collision 1): factor is mm per
    // raw unit at the reference variant, and variantScale carries any other
    // variant's product-size change (collision 3).
    const rawBox = new THREE.Box3().setFromObject(clone, !url.startsWith("display:"));
    const rawSize = rawBox.getSize(new THREE.Vector3());
    // These two bundled prototypes are unitless. Use the same demonstration
    // dimensions as the comparison page, without modifying the source OBJ.
    const demoSize = localModel && (placement === "button" ? 24 : placement === "plate" ? 32 : null);
    const scale = demoSize ? demoSize / Math.max(rawSize.x, rawSize.y) : scaleFactor * variantScale;
    clone.scale.setScalar(scale);

    const scaledBox = new THREE.Box3().setFromObject(clone, !url.startsWith("display:"));
    clone.position.sub(scaledBox.getCenter(new THREE.Vector3()));
    return { model: clone, renderedSizeMm: (url.startsWith("display:") ? 24 : Math.max(rawSize.x, rawSize.y)) * scale };
  }, [prepared, scaleFactor, variantScale, localModel, placement]);

  const gradientBounds = useMemo(() => gradientBoundsFor(new THREE.Box3().setFromObject(model)), [model]);
  const partGradientBounds = useMemo(() => model.children.map(child => gradientBoundsFor(new THREE.Box3().setFromObject(child))), [model]);
  const groupBounds = useMemo(() => Object.fromEntries((paintGroups ?? []).map(group => [group.id, unionGradientBounds(group.members.filter(member => member.kind === "part").map(member => partGradientBounds[Number(member.id)]), gradientBounds)])), [paintGroups, partGradientBounds, gradientBounds]);
  const groupPaints = useMemo<Record<string, GradientPaint>>(() => Object.fromEntries((paintGroups ?? []).filter(group => group.gradient && group.gradient_mode !== "members").map(group => [group.id, { colour: group.gradient!, bounds: groupBounds[group.id] }])), [paintGroups, groupBounds]);
  // Text edits do not change distribution order or rebuild the source-part materials.
  const layerOrderKey = JSON.stringify(layers.map(layer => layer.id));
  const memberLayerOrder = useMemo(() => (JSON.parse(layerOrderKey) as string[]).map(id => ({ id })), [layerOrderKey]);

  // One builder for the part and for every layer that carries its own finish
  // (Phase 6a R2, `lib/finishMaterial.ts`).
  // The zone styles are part of the program, so a new zone rebuilds the material.
  const zoneStyleKey = JSON.stringify(zoneStyles ?? []);
  const material = useMemo(() => {
    const styles = zoneStyles?.length ? zoneStyles : null;
    const base = isMetal && finish ? finishMaterial(finish, styles, baseColourHex) : colourMaterial(baseColourHex ?? colour?.hex, styles);
    return applyMaterialGradient(base, baseGradient ? { colour: baseGradient, bounds: gradientBounds } : undefined, gradientBounds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMetal, finish, colour, zoneStyleKey, baseColourHex, baseGradient, gradientBounds]);

  useEffect(() => () => material.dispose(), [material]);
  // Surface regions do not extend onto separately editable branding layers.
  const brandingMaterial = useMemo(() => {
    const clone = clonePatched(material);
    applyShaderPatches(clone, { ...(material.userData.shaderPatch as ShaderPatchOptions), zones: null });
    return clone;
  }, [material]);
  useEffect(() => () => brandingMaterial.dispose(), [brandingMaterial]);

  const materialCreator = useMemo(() => materialOverride ? new MTLLoader().parse(materialOverride.materialText, "") : null, [materialOverride]);
  useEffect(() => () => {
    if (!materialCreator) return;
    const textures = new Set<THREE.Texture>();
    for (const material of Object.values(materialCreator.materials)) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
      material.dispose();
    }
    textures.forEach((texture) => texture.dispose());
  }, [materialCreator]);
  const authoredMaterials = useMemo(() => prepared.children.map((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return null;
    const resolve = (source: THREE.Material) => materialCreator?.materialsInfo[source.name] ? materialCreator.create(source.name) : source;
    return Array.isArray(mesh.material) ? mesh.material.map(resolve) : resolve(mesh.material);
  }), [prepared, materialCreator]);
  const sourceMaterials = useMemo(() => authoredMaterials.map((authored, index) => {
    if (!authored) return null;
    const mesh = prepared.children[index] as THREE.Mesh;
    const create = (source: THREE.Material) => applyMaterialGradient(
      sourcePhysicalMaterial(source, !!mesh.geometry.getAttribute("color"), zoneStyles?.length ? zoneStyles : null, baseColourHex),
      baseGradient ? { colour: baseGradient, bounds: gradientBounds } : undefined, gradientBounds,
    );
    return Array.isArray(authored) ? authored.map(create) : create(authored);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [prepared, authoredMaterials, zoneStyleKey, baseColourHex, baseGradient, gradientBounds]);
  useEffect(() => () => sourceMaterials.flat().forEach((entry) => entry?.dispose()), [sourceMaterials]);

  const partMaterials = useMemo(() => prepared.children.map((_, index) => {
    const group = findMemberGroup(paintGroups, { kind: "part", id: String(index) });
    const ownHex = partColours?.[String(index)];
    const gradient = partGradients?.[String(index)];
    const paint = gradient ? { colour: gradient, bounds: partGradientBounds[index] } : !ownHex && group?.gradient ? groupPaints[group.id] : undefined;
    const hex = ownHex ?? memberGradientColour(group, { kind: "part", id: String(index) }, memberLayerOrder) ?? group?.colour_hex;
    if (!hex && !paint) return null;
    const source = preserveSource && sourceMaterials[index] ? sourceMaterials[index] : material;
    const fill = (entry: THREE.MeshPhysicalMaterial) => paint
      ? materialWithGradient(entry, paint)
      : materialWithColour(entry, hex!, false);
    return Array.isArray(source) ? source.map(fill) : fill(source);
  }), [prepared, partColours, partGradients, partGradientBounds, paintGroups, groupPaints, preserveSource, sourceMaterials, material, memberLayerOrder]);
  useEffect(() => () => partMaterials.flat().forEach(entry => entry?.dispose()), [partMaterials]);

  const colouredLayerMaterials = useMemo(() => {
    const coloured: Record<string, THREE.MeshPhysicalMaterial> = {};
    for (const layer of layers) {
      const group = findMemberGroup(paintGroups, { kind: "layer", id: layer.id });
      const ownHex = layer.appearance?.colour_hex;
      const memberHex = memberGradientColour(group, { kind: "layer", id: layer.id }, layers);
      const hex = ownHex ?? memberHex ?? group?.colour_hex ?? baseColourHex;
      const gradient = layer.appearance?.gradient ?? (!ownHex && !memberHex && !group?.colour_hex ? baseGradient : undefined);
      const paint = !layer.appearance?.gradient && !ownHex && group?.gradient ? groupPaints[group.id] : gradient ? { colour: gradient, bounds: [...gradientBounds] as typeof gradientBounds, fitToLayer: !!layer.appearance?.gradient } : undefined;
      if (paint) coloured[layer.id] = materialWithGradient(layerMaterials?.[layer.id] ?? brandingMaterial, paint, true);
      else if (hex) coloured[layer.id] = materialWithColour(layerMaterials?.[layer.id] ?? brandingMaterial, hex);
    }
    return coloured;
  }, [layers, baseColourHex, baseGradient, gradientBounds, layerMaterials, brandingMaterial, paintGroups, groupPaints]);
  useEffect(() => () => Object.values(colouredLayerMaterials).forEach(entry => entry.dispose()), [colouredLayerMaterials]);
  const renderedLayerMaterials = useMemo(() => ({ ...layerMaterials, ...colouredLayerMaterials }), [layerMaterials, colouredLayerMaterials]);

  const markedKey = [...markedGroupIndices].sort((a, b) => a - b).join(",");
  const partsKey = [...(hiddenGroups ?? [])].sort((a, b) => a - b).join(",");
  // The lettering bundle and the Parts list are one hidden set (6b R1).
  const hiddenIndices = useMemo(() => {
    const hidden = new Set(partsKey ? partsKey.split(",").map(Number) : []);
    if (hideMarked && markedKey) for (const index of markedKey.split(",").map(Number)) hidden.add(index);
    return parts.flatMap((part, meshIndex) => matchesPart(part, hidden) ? [meshIndex] : []);
  }, [hideMarked, markedKey, partsKey, parts]);

  useEffect(() => {
    onModelSizeMm?.(renderedSizeMm);
  }, [renderedSizeMm, onModelSizeMm]);

  useLayoutEffect(() => {
    model.children.forEach((child, index) => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) {
        const selected = partMaterials[index] ?? (preserveSource && sourceMaterials[index] ? sourceMaterials[index] : material);
        (Array.isArray(selected) ? selected : [selected]).forEach(entry => {
          if (url.startsWith("display:")) entry.side = THREE.DoubleSide;
          applyModelOpacity(entry, baseOpacity);
        });
        mesh.material = selected;
      }
    });
  }, [model, material, preserveSource, sourceMaterials, partMaterials, baseOpacity]);
  // Projection depends on geometry and scale, never on the chosen finish.
  const artworkSurface = useMemo(() => {
    if (!url.startsWith("display:") || !renderedSizeMm) return null;
    const meshes = model.children.filter((m): m is THREE.Mesh => m instanceof THREE.Mesh);
    const geometry = meshes.map(m => {
      if (model.scale.x === 1) return m.geometry;
      // Display coordinates were pre-oriented. Uniform scaling leaves normals intact.
      const g = new THREE.BufferGeometry();
      g.setAttribute("position",m.geometry.attributes.position.clone());
      g.scale(model.scale.x, model.scale.y, model.scale.z);
      g.setAttribute("normal",m.geometry.attributes.normal);
      return g;
    });
    return { meshes, geometry, relief:productRelief(geometry,renderedSizeMm) };
  }, [url, model, renderedSizeMm]);
  useEffect(() => () => {
    artworkSurface?.relief.texture.dispose();
    artworkSurface?.geometry.forEach((g,i) => { if(g !== artworkSurface.meshes[i].geometry) g.dispose(); });
  }, [artworkSurface]);
  const hover = useFinishHover(s=>primaryParts && !calibration && s.trial && url==="display:"+s.trial.artwork ? s.trial : undefined);
  const hoverParts = useMemo(()=>hover?.indices && new Set(hover.indices),[hover]);
  const baseFinish = hover && !hoverParts ? hover.id : approvedFinish;
  const useBase = (!!hover && !hoverParts || !baseColourHex && !baseGradient) &&
      !zoneStyles?.some(z => z.gradient || !z.preserveMaterial || (z.opacity ?? 1) !== 1);
  const palette = useMemo(() => {
    const finishes = new Map<string, THREE.Material>();
    if (!approvedFinish || !artworkSurface) return finishes;
    const names = new Set(Object.values(partFinishes ?? {}));
    if (useBase) names.add(baseFinish);
    if (hoverParts) names.add(hover.id);
    for (const name of names) {
      // Some factory sheets have only one side, others mix winding directions.
      // Show and pick the supplied triangles from either side without rebuilding them.
      const result = compilePreviewFinish(name,artworkSurface.relief);
      // Keep the calibrated metal underneath solid tints and relief.
      if (zoneStyles?.length) {
        const compile = result.onBeforeCompile.bind(result);
        const key = result.customProgramCacheKey();
        result.onBeforeCompile = (shader, renderer) => {
          compile(shader, renderer);
          zonePatch(shader, zoneStyles);
        };
        result.customProgramCacheKey = () => key + "-zones-" + zoneStyles.map(z => z.contour?.points.length ?? 0).join("-");
      }
      result.side = THREE.DoubleSide;
      finishes.set(name,result);
    }
    return finishes;
  }, [approvedFinish,artworkSurface,baseColourHex,baseGradient,zoneStyleKey,partFinishes,useBase,baseFinish,hover,hoverParts]);
  const materials = useMemo(()=>Array.from(palette.values()), [palette]);
  const slots = useMemo(()=>new Map(materials.map((m,i)=>[m,i])),[materials]);
  useEffect(() => () => materials.forEach(m=>m.dispose()), [materials]);
  useLayoutEffect(() => {
    if (!materials.length || !artworkSurface) return;
    const {meshes,geometry} = artworkSurface;
    materials.forEach(m=>applyModelOpacity(m,baseOpacity));
    const original = meshes.map(m=>m.material);
    meshes.forEach((m,i)=>{
      const trial = hoverParts?.has(i);
      if (partMaterials[i] && !trial) return;
      const selected = palette.get(trial ? hover.id : partFinishes?.[i] ?? (useBase ? baseFinish : ""));
      if (!selected) return;
      m.geometry.setAttribute("g1ProductMm",geometry[i].attributes.position);
      m.geometry.setAttribute("g1ProductNormal",geometry[i].attributes.normal);
      m.material = selected;
    });
    return () => {
      meshes.forEach((m,i)=>{
        if (!Array.isArray(m.material) && slots.has(m.material)) m.material=original[i];
        m.geometry.deleteAttribute("g1ProductMm");
        m.geometry.deleteAttribute("g1ProductNormal");
      });
    };
  }, [artworkSurface,approvedFinish,palette,slots,materials,partFinishes,partMaterials,baseOpacity,material,preserveSource,sourceMaterials,useBase,baseFinish,hover,hoverParts]);
  const surfaceMap=useFaceCheck(model, renderedSizeMm, hiddenIndices, layers, !calibration && primaryParts, placement, processingRules,multiFace);
  useLayoutEffect(() => {
    if (!finishPreview || finishPreview.url !== url || calibration || !primaryParts) return;
    const mesh = model.children[finishPreview.part];
    if (!(mesh instanceof THREE.Mesh) || !(renderedSizeMm > 0)) return;
    const geometry = productGeometry(model, mesh);
    if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
    const pass = previewMetal(finishPreview.name, [geometry], renderedSizeMm);
    const previous = mesh.material;
    mesh.geometry.setAttribute("g1ProductMm", geometry.getAttribute("position"));
    mesh.geometry.setAttribute("g1ProductNormal", geometry.getAttribute("normal"));
    applyModelOpacity(pass.material, baseOpacity);
    mesh.material = pass.material;
    return () => {
      if (mesh.material === pass.material) mesh.material = previous;
      mesh.geometry.deleteAttribute("g1ProductMm");
      mesh.geometry.deleteAttribute("g1ProductNormal");
      geometry.dispose();
      pass.dispose();
    };
  }, [finishPreview, url, calibration, primaryParts, model, renderedSizeMm, material, preserveSource, sourceMaterials, partMaterials, baseOpacity]);

  const prepareCalibration = fixture?.recipe && isMetal && !preserveSource && !baseColourHex
    && !zones?.length && !zoneStyles?.length && !layers.length ? fixture.prepare : undefined;
  const calibrationSurfaces = useMemo(() => {
    if (!prepareCalibration) return [];
    model.updateMatrixWorld(true);
    const frontZ = new THREE.Box3().setFromObject(model, true).max.z;
    return model.children.flatMap((child) => {
      if (!(child instanceof THREE.Mesh)) return [];
      const surface = prepareCalibration(child.geometry, child.matrixWorld, frontZ);
      return surface ? [{ mesh: child, surface }] : [];
    });
  }, [model, prepareCalibration]);

  useLayoutEffect(() => () => {
    calibrationSurfaces.forEach(({ surface }) => surface.geometry.dispose());
  }, [calibrationSurfaces]);

  useLayoutEffect(() => {
    if (!fixture?.recipe) return;
    const { recipe, compile } = fixture;
    const passes = calibrationSurfaces.map(({ mesh, surface }) => {
      const legacyGeometry = mesh.geometry;
      const compiled = compile(recipe, surface);
      mesh.geometry = surface.geometry;
      mesh.material = compiled;
      return { mesh, legacyGeometry, compiled };
    });
    return () => {
      passes.forEach(({ mesh, legacyGeometry, compiled }) => {
        mesh.geometry = legacyGeometry;
        if (mesh.material === compiled) mesh.material = material;
        compiled.dispose();
      });
    };
  }, [fixture, material, calibrationSurfaces]);

  // The buyer view (4j): marked branding groups are not drawn. The rotation
  // was already computed on the full model (collision 10), and the framing
  // and ruler bounds below stay the full model's, so showing the original
  // lettering never moves the camera.
  useLayoutEffect(() => {
    const hidden = new Set(hiddenIndices);
    const groups = model.children.filter((c) => (c as THREE.Mesh).isMesh);
    groups.forEach((mesh, index) => {
      mesh.visible = !hidden.has(index);
    });
    onMeshCount?.(groups.filter((m) => m.visible).length, groups.length);
  }, [model, hiddenIndices, onMeshCount]);

  /**
   * The model's faces, once per loaded file (6b R2): how many each group has,
   * and where each one's centroid sits in the mm frame — the plane zone
   * classifies against these, and a painted zone indexes into them.
   */
  const needCentroids = !!editingZone || !!zones?.some(z => z.method === "plane");
  const faceData = useMemo(() => {
    const meshes = model.children.filter((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh[];
    model.updateWorldMatrix(true, true);
    const counts = meshes.map((mesh) => Math.floor((mesh.geometry.getAttribute("position")?.count ?? 0) / 3));
    const total = totalFaces(counts);
    if (!needCentroids) return { meshes, counts, total, centroids:new Float32Array() };
    const centroids = new Float32Array(total * 3);
    const v = new THREE.Vector3();
    for (const [group, mesh] of meshes.entries()) {
      const position = mesh.geometry.getAttribute("position");
      if (!position) continue;
      for (let i = 0; i + 2 < position.count; i += 3) {
        let x = 0;
        let y = 0;
        let z = 0;
        for (let k = 0; k < 3; k++) {
          v.fromBufferAttribute(position, i + k).applyMatrix4(mesh.matrixWorld);
          x += v.x;
          y += v.y;
          z += v.z;
        }
        const face = sourceFace(parts[group], i / 3);
        centroids[face * 3] = x / 3;
        centroids[face * 3 + 1] = y / 3;
        centroids[face * 3 + 2] = z / 3;
      }
    }
    return { meshes, counts, centroids, total };
  }, [model, parts, needCentroids]);

  /** Each zone's faces, however it was defined (R2/R3). */
  const zoneRuns = useMemo(
    () =>
      (zones ?? EMPTY_ZONES).map((zone) => {
        if (zone.method === "plane" && zone.plane) return facesForPlane(faceData.centroids, zone.plane);
        if (zone.method === "groups") {
          const selected = new Set(zone.groups ?? []);
          const faces: number[] = [];
          parts.forEach((part, group) => {
            if (!matchesPart(part, selected)) return;
            for (let face = 0; face < faceData.counts[group]; face++) faces.push(sourceFace(part, face));
          });
          return encodeRuns(faces);
        }
        return encodeRuns(decodeRuns(zone.faces ?? []));
      }),
    [zones, faceData, parts],
  );

  // The slot each face renders in: a later zone wins where two overlap (R2).
  useLayoutEffect(() => {
    const { meshes, counts, total } = faceData;
    meshes.forEach((mesh, meshIndex) => {
      mesh.userData[EXPORT_PART_ID_USER_DATA_KEY] = parts[meshIndex]?.index;
    });
    const skipZones = url.startsWith("display:") && !zoneRuns.length;
    const { overlaps } = resolveZones(skipZones ? 0 : total, zoneRuns);
    // Part/brush masks remain face based; the shader evaluates plane masks precisely.
    const { slots } = resolveZones(skipZones ? 0 : total, zoneRuns.map((runs, index) => zones?.[index]?.method === "plane" ? [] : runs));
    // Contours can only cover part of a triangle. Retain all underlying
    // zone memberships so a lower colour survives outside a clipped stroke.
    const membership = zones?.some(z => z.method === "paint" && z.contour) ? new Uint8Array(total) : null;
    if (membership) zoneRuns.forEach((runs,i) => {
      if (zones?.[i].method !== "plane") for (const face of decodeRuns(runs)) membership[face] |= 1 << i;
    });
    let face = 0;
    meshes.forEach((mesh, group) => {
      if (skipZones) { mesh.geometry.deleteAttribute("zoneIndex"); return; }
      const count = counts[group];
      const attribute = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const slot = (membership ?? slots)[sourceFace(parts[group], i)];
        attribute[i * 3] = slot;
        attribute[i * 3 + 1] = slot;
        attribute[i * 3 + 2] = slot;
      }
      face += count;
      mesh.geometry.setAttribute("zoneIndex", new THREE.BufferAttribute(attribute, 1));
    });
    const box = new THREE.Box3().setFromObject(model);
    onPartsReport?.({
      inspection: url.startsWith("display:") ? {
        key:url.slice(8), meshes, gl, studio, rules:processingRules,
        largest:counts.reduce((best,n,i)=>n>counts[best]?i:best,0),
      } : undefined,
      fixture: placement,
      bounds: { minX: box.min.x, maxX: box.max.x, minY: box.min.y, maxY: box.max.y, minZ: box.min.z, maxZ: box.max.z },
      groups: meshes.map((mesh, index) => {
        const partBox = new THREE.Box3().setFromObject(mesh);
        return {
          index: parts[index].index,
          sourceIndex: parts[index].sourceIndex,
          region: parts[index].region,
          name: mesh.name || defaultPartName(index),
          faces: counts[index],
          visible: mesh.visible,
          bounds: { minX: partBox.min.x, maxX: partBox.max.x, minY: partBox.min.y, maxY: partBox.max.y, minZ: partBox.min.z, maxZ: partBox.max.z },
          materials: describeSourceMaterials(authoredMaterials[index]!),
          renderedMaterials: describeSourceMaterials(mesh.material),
        };
      }),
      hasSourceAppearance: !!materialOverride || hasSourceAppearance(source),
      materialWarnings: materialOverride?.warnings ?? localModel?.warnings ?? source.userData.materialWarnings ?? [],
      zoneFaces: zoneRuns.map((runs) => decodeRuns(runs).length),
      zoneExportSupported: !membership && !skipZones && hasSafeZoneExportMap(meshes),
      overlaps,
      totalFaces: total,
    });
  }, [processingRules, gl, studio, model, url, faceData, placement, parts, zoneRuns, zones, hiddenIndices, onPartsReport, authoredMaterials, source, material, sourceMaterials, preserveSource, localModel?.warnings, materialOverride, partMaterials]);

  /**
   * The occlusion bake, in its worker (6b R4): once per file, hidden set and
   * relief, and only where an antique finish needs it. The relief the editor
   * has carved is in the cast, so an engraved recess takes the oxide (5 Q3).
   */
  const [occlusionState, setOcclusionState] = useState<"idle" | "pending" | "ready">("idle");
  const reliefGroup = useRef<THREE.Object3D | null>(null);
  const [reliefKey, setReliefKey] = useState("");
  const needsLegacyOcclusion = twoTone && (!isCalibration || calibrationSurfaces.length !== faceData.meshes.length);

  useEffect(() => {
    if (!needsLegacyOcclusion) {
      setOcclusionState("idle");
      return;
    }
    const key = occlusionKey(url, hiddenIndices, reliefKey);
    if (applyBakedOcclusion(key)) {
      setOcclusionState("ready");
      return;
    }
    let live = true;
    setOcclusionState("pending");
    const groups = model.children.filter((c) => (c as THREE.Mesh).isMesh);
    void bakeOcclusion(key, {
      root: model,
      excluded: new Set(hiddenIndices.map((i) => groups[i]).filter(Boolean)),
      relief: reliefGroup.current,
    }).then((stats) => {
      if (!live) return;
      setOcclusionState("ready");
      onBakeStats?.(stats);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, url, needsLegacyOcclusion, hiddenIndices, reliefKey]);

  useEffect(() => {
    onOcclusionState?.(occlusionState);
  }, [occlusionState, onOcclusionState]);

  /**
   * The brush (6b R2): a pointer on the model adds every face within the
   * brush's radius of the hit — across parts, so a stroke over a seam paints
   * both sides of it. Faces, not geometry: the model is never cut.
   */
  const zoneTool = useEditorStore(s => s.zoneTool);
  const armedZone = useEditorStore(s => s.paintZoneId);
  const paintZoneId = zoneTool === "brush" ? armedZone : null;
  const brushRadiusMm = useEditorStore((s) => s.brushRadiusMm);
  const updateZone = useEditorStore((s) => s.updateZone);
  const commitZone = useEditorStore((s) => s.commit);
  const painting = useRef(false);
  const suppressSelect = useRef(false);
  useEffect(() => {
    const stop = () => { if (painting.current) { painting.current = false; useEditorStore.getState().endDrag(); } };
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => { window.removeEventListener("pointerup", stop); window.removeEventListener("pointercancel", stop); stop(); };
  }, []);
  const artworkPicking = primaryParts && !calibration && url.startsWith("display:");
  const contextStart = useRef<{x:number;y:number}|null>(null);
  // R3F still raycasts hidden meshes; only the nearest visible source part is pickable.
  const hitPartIndex = (event: ThreeEvent<PointerEvent | MouseEvent>): number | null => {
    for (const hit of event.intersections) {
      const index = partsByMesh.get(hit.object as THREE.Mesh)?.index ?? -1;
      if (index >= 0 && faceData.meshes[index].visible && !hiddenIndices.includes(index)) return index;
    }
    return null;
  };
  useEffect(() => () => setHoveredPart(null), [model, setHoveredPart]);
  useEffect(() => {
    if (hoveredPartIndex != null && (hiddenIndices.includes(hoveredPartIndex) || !faceData.meshes[hoveredPartIndex])) setHoveredPart(null);
  }, [hoveredPartIndex, hiddenIndices, faceData, setHoveredPart]);

  const paintAt = useCallback(
    (point: THREE.Vector3) => {
      if (!paintZoneId) return;
      const state = useEditorStore.getState();
      const zone = state.zoneDraft?.id === paintZoneId ? state.zoneDraft : (state.recipe.zones ?? EMPTY_ZONES).find((z) => z.id === paintZoneId);
      if (!zone || zone.contour) return;
      const faces = new Set(decodeRuns(zone.faces ?? []));
      faceData.meshes.forEach((mesh, group) => {
        if (!mesh.visible) return;
        const geometry = mesh.geometry as unknown as Omit<THREE.BufferGeometry, "boundsTree"> & { boundsTree?: MeshBVH };
        if (!geometry.boundsTree) geometry.boundsTree = new MeshBVH(mesh.geometry);
        // Building the tree indexes the geometry and sorts that index for the
        // tree's own use, so a hit's triangle number is in the tree's order,
        // not the file's. Only whole faces move, so the first vertex of the
        // hit triangle says which face of the file it is — which is the number
        // the zone stores and the slot attribute below is laid out in.
        const index = geometry.getIndex();
        const local = mesh.worldToLocal(point.clone());
        const radius = brushRadiusMm / (mesh.getWorldScale(new THREE.Vector3()).x || 1);
        const sphere = new THREE.Sphere(local, radius);
        geometry.boundsTree.shapecast({
          intersectsBounds: (box: THREE.Box3) => sphere.intersectsBox(box),
          intersectsTriangle: (triangle: THREE.Triangle, triangleIndex: number) => {
            const closest = triangle.closestPointToPoint(sphere.center, new THREE.Vector3());
            if (closest.distanceTo(sphere.center) > radius) return false;
            const face = index ? Math.floor(index.getX(triangleIndex * 3) / 3) : triangleIndex;
            faces.add(sourceFace(parts[group], face));
            return false;
          },
        });
      });
      updateZone(paintZoneId, { faces: encodeRuns(faces) });
    },
    [paintZoneId, faceData, parts, brushRadiusMm, updateZone],
  );
  const partsByMesh = useMemo(() => new Map(faceData.meshes.map((mesh, index) => [mesh, parts[index]])), [faceData, parts]);

  // Where the model sits, for Add text's recovered defaults (4j, C8): the
  // raw → face transform applied above and the marked glyphs' face-frame centres.
  const setModelFrame = useEditorStore((s) => s.setModelFrame);
  useEffect(() => {
    model.updateWorldMatrix(true, true);
    const groups = model.children.filter((c) => (c as THREE.Mesh).isMesh);
    const centre = new THREE.Vector3();
    const markedGlyphCentres = (markedKey ? markedKey.split(",").map(Number) : [])
      .map((i) => groups[i])
      .filter(Boolean)
      .map((mesh) => {
        new THREE.Box3().setFromObject(mesh).getCenter(centre);
        return [centre.x, centre.y] as [number, number];
      });
    const q = model.quaternion;
    setModelFrame({
      productKey: url,
      transform: { quaternion: [q.x, q.y, q.z, q.w], scale: model.scale.x, offset: [model.position.x, model.position.y, model.position.z] },
      markedGlyphCentres,
    });
    return () => setModelFrame(null);
  }, [model, url, markedKey, setModelFrame]);

  // C4: local-model bounds only (never the world-space, camera-attached
  // scene) — `model` has its own calibrated scale/orientation baked in and
  // no ancestor transform yet, so this is the same union of local mesh
  // bounds × factor × variantScale the ruling asks for, already in mm.
  // Camera rotation never touches it (spec §22): the camera is never an
  // ancestor of `model` when this runs.
  const bounds = useMemo(() => new THREE.Box3().setFromObject(model), [model]);

  useEffect(() => {
    onFaceZ?.(bounds.max.z);
  }, [bounds, onFaceZ]);

  useEffect(() => {
    if (!onRulerMeasurements) return;
    const size = bounds.getSize(new THREE.Vector3());
    onRulerMeasurements({
      diameterMm: Math.max(size.x, size.y),
      thicknessMm: size.z,
      minX: bounds.min.x,
      maxX: bounds.max.x,
      minY: bounds.min.y,
      maxY: bounds.max.y,
      minZ: bounds.min.z,
      maxZ: bounds.max.z,
    });
  }, [bounds, onRulerMeasurements]);

  const home = useMemo(() => url.startsWith("display:")
    ? artworkHome(faceData.meshes, url.slice(8)) : null, [faceData.meshes, url]);
  // A saved side inscription must not replace the catalogue home pose.
  // Exact processing views are requested explicitly by PlacementGuide.
  const inspectText = home ? undefined : layers.find(l=>l.visible && l.placement.surfaceFit)?.placement;
  const inspectFace = inspectText ? inspectText.face??"front":undefined;
  const previousFrame = useRef<{ model: typeof model; isolated: typeof isolated; bounds: THREE.Box3 }>();
  // Frame on load (R1, Phase 3): three-quarter view, distance solved so the
  // projected bounding box fills TARGET_VIEWPORT_FILL of the limiting
  // viewport dimension. saveState() makes this the double-click home.
  useEffect(() => {
    if (fixture) return;
    const perspective = camera as THREE.PerspectiveCamera;
    const previous = previousFrame.current;
    previousFrame.current = {model, isolated, bounds: bounds.clone()};
    const orbit = controlsRef.current;
    const keepView = home && orbit && previous?.model === model && previous.isolated === isolated &&
      previous.bounds.equals(bounds) &&
      (camera.position.distanceToSquared(orbit.position0) > 1e-7 || orbit.target.distanceToSquared(orbit.target0) > 1e-7);
    const focus = isolated == null ? undefined : model.children[isolated];
    const frame = focus ? new THREE.Box3().setFromObject(focus) : bounds;
    const center = frame.getCenter(new THREE.Vector3());
    // E2 U9: the same solve the cluster's zoom-to-fit runs (`lib/framing`), so
    // "fit" and "reset view" cannot drift apart.
    const box: BoundsMm = { minX: frame.min.x, maxX: frame.max.x, minY: frame.min.y, maxY: frame.max.y, minZ: frame.min.z, maxZ: frame.max.z };
    const direction = home
      ? focus ? artworkDirection([focus as THREE.Mesh], "") : home.direction.clone()
      : homeDirection();
    if (inspectFace && !focus) toModel(direction.set(0,0,1),inspectFace);
    const corners = cornersOf(box);

    const distance = home && !focus && !inspectFace
      ? home.distance * model.scale.x / Math.min(1, Math.max(0.001, perspective.aspect))
      : Math.max(0.001, fitDistance(perspective, center, corners, direction, Math.max(frame.getSize(new THREE.Vector3()).length(), 1) * 2));
    // Resizing the docks must not cancel a face view, detailed inspection or
    // manual orbit. Reset still uses the home distance for the new aspect.
    if (keepView) {
      orbit.position0.copy(center).addScaledVector(direction, distance);
      orbit.target0.copy(center);
      return;
    }
    camera.position.copy(center).addScaledVector(direction, distance);
    camera.lookAt(center);
    gl.domElement.dataset.cameraHome = `${direction.x.toFixed(3)},${direction.y.toFixed(3)},${direction.z.toFixed(3)}`;
    perspective.near = distance / 100;
    perspective.far = distance * 100;
    perspective.updateProjectionMatrix();

    const controls = controlsRef.current;
    if (controls) {
      controls.target.copy(center);
      controls.minDistance = distance * 0.35;
      controls.maxDistance = distance * 3;
      controls.update();
      controls.saveState();
    }
  }, [bounds, camera, gl, controlsRef, viewport.width, viewport.height, fixture, isolated, model, home, inspectFace]);

  const size = bounds.getSize(new THREE.Vector3());
  const footprint = Math.max(size.x, size.z) * 2.5;
  const multiSelection = useEditorStore((s) => s.multiSelection);
  const selectedPartIndices = multiSelection.filter(item => item.kind === "part").map(item => Number(item.id));
  const highlightedPartIndex = !calibration ? hoveredPartIndex ?? selectedPartIndex : null;
  const highlightedMesh = highlightedPartIndex != null && !hiddenIndices.includes(highlightedPartIndex)
    ? faceData.meshes[highlightedPartIndex] ?? null : null;
  const selectedMeshes = (!calibration ? selectedPartIndices : [])
    .filter((index) => index !== highlightedPartIndex && !hiddenIndices.includes(index))
    .map((index) => faceData.meshes[index])
    .filter((mesh): mesh is THREE.Mesh => !!mesh);
  const selectedOutlineObjects = useMemo(() => {
    const objects = new Set<THREE.Mesh>();
    if (highlightedMesh) objects.add(highlightedMesh);
    selectedMeshes.forEach(mesh => objects.add(mesh));
    if (hoveredPartIndex == null && selection?.kind === "group") {
      const group = paintGroups?.find(item => item.id === selection.id);
      group?.members.forEach(member => {
        if (member.kind !== "part") return;
        const mesh = faceData.meshes[Number(member.id)];
        if (mesh && mesh.visible && !hiddenIndices.includes(Number(member.id))) objects.add(mesh);
      });
    }
    return [...objects];
  }, [faceData.meshes, hiddenIndices, highlightedMesh, hoveredPartIndex, paintGroups, selectedMeshes, selection]);
  const outlineParts = useEditorStore((s) => s.outlineParts);
  const outlineLayers = useEditorStore((s) => s.outlineLayers);
  const outlineItems = useMemo(() => {
    const items: OutlineMeshItem[] = [];
    faceData.meshes.forEach((mesh, index) => {
      if (!primaryParts || calibration || !mesh.visible || hiddenIndices.includes(index)) return;
      const settings = outlineForPart({ outlineParts }, index);
      if (settings.enabled) items.push({ mesh, settings });
    });
    // `reliefKey` forces a re-read after BrandingMeshes rebuilds holders.
    const root = reliefKey ? reliefGroup.current : null;
    if (root) {
      const seen = new Set<THREE.Mesh>();
      root.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh || !mesh.visible || mesh.userData.recessHelper || seen.has(mesh)) return;
        const id = brandingLayerId(mesh);
        if (!id) return;
        const settings = outlineForLayer({ outlineLayers }, id);
        if (!settings.enabled) return;
        seen.add(mesh);
        items.push({ mesh, settings });
      });
    }
    return items;
  }, [faceData.meshes, hiddenIndices, outlineParts, outlineLayers, reliefKey, primaryParts, calibration]);

  useEffect(() => {
    const applyFill = (mesh: THREE.Mesh, hide: boolean) => {
      // Stencil and depth passes must stay colourless, including on cleanup.
      // Export Pro reads the mask before discarding these helper meshes.
      if (mesh.userData.recessHelper) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        if (material) material.colorWrite = !hide;
      }
    };
    faceData.meshes.forEach((mesh, index) => {
      const settings = outlineParts[String(index)] ?? DEFAULT_OUTLINE;
      applyFill(mesh, settings.enabled && settings.hideFill);
    });
    const root = reliefGroup.current;
    if (root) {
      root.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        const id = brandingLayerId(mesh);
        if (!id) return;
        const settings = outlineLayers[id] ?? DEFAULT_OUTLINE;
        applyFill(mesh, settings.enabled && settings.hideFill);
      });
    }
    return () => {
      faceData.meshes.forEach((mesh) => applyFill(mesh, false));
      root?.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh) applyFill(mesh, false);
      });
    };
  }, [faceData.meshes, outlineParts, outlineLayers, reliefKey]);

  const batches = useMemo(() => !zones?.length && artworkSurface && model.scale.x===1 && artworkSurface.meshes.length>=128
    ? displayBatches(artworkSurface.meshes) : [], [artworkSurface,model,zones?.length]);
  const proxy = useRef<THREE.Group>(null);
  useEffect(()=>()=>batches.forEach(b=>b.geometry.dispose()),[batches]);
  useLayoutEffect(()=>{
    if(!materials.length || !batches.length || !proxy.current || !artworkSurface) return;
    const {meshes}=artworkSurface;
    const previous = raycaster.layers.mask;
    raycaster.layers.enable(29);
    const selected=new Set(selectedOutlineObjects.filter((o): o is THREE.Mesh=>o instanceof THREE.Mesh));
    batches.forEach((batch,i)=>{
      visibleRuns(batch,meshes,selected,slots);
      proxy.current!.children[i].visible=!!batch.geometry.groups.length;
    });
    return ()=>{
      raycaster.layers.mask=previous;
      meshes.forEach(mesh=>mesh.layers.set(0));
    };
  },[materials,slots,artworkSurface,batches,raycaster,selectedOutlineObjects,hiddenIndices,partMaterials]);

  return (
    <>
      {materials.length>0 && batches.length>0 && <group ref={proxy} position={model.position} dispose={null}>
        {batches.map(batch=><mesh key={batch.first} geometry={batch.geometry} material={materials} raycast={()=>{}} />)}
      </group>}
      <group ref={exportContentRef} name={DESIGN_EXPORT_ROOT_NAME} userData={{ wincycExportContent: true }}>
        <primitive
          object={model}
          onContextMenu={(event: ThreeEvent<MouseEvent>) => {
            if (!artworkPicking || armedZone || zoneDraft || editingZone || paintZoneId) return;
            event.stopPropagation();
            event.nativeEvent.preventDefault();
            const {clientX:x,clientY:y}=event.nativeEvent;
            const start=contextStart.current;
            if (start && Math.hypot(x-start.x,y-start.y)>5) return;
            const hits=new Set<number>();
            for (const hit of event.intersections) {
              const part=partsByMesh.get(hit.object as THREE.Mesh);
              if (part && hit.object.visible && !hiddenIndices.includes(part.index) && !markedGroupIndices.includes(part.sourceIndex)) hits.add(part.index);
            }
            if (hits.size) useCanvasParts.setState({menu:{x,y,hits:[...hits]}});
          }}
          onClick={(event: ThreeEvent<MouseEvent>) => {
            if (artworkPicking && suppressSelect.current) {
              suppressSelect.current=false;
              event.stopPropagation();
              return;
            }
            if (calibration || armedZone || zoneDraft || event.delta > 4 || !(event.object instanceof THREE.Mesh) || !event.object.visible) return;
            const part = partsByMesh.get(event.object);
            if (!part || markedGroupIndices.includes(part.sourceIndex)) return;
            event.stopPropagation();
            if (!primaryParts) useEditorStore.getState().setEditorTool("select");
            const multi = primaryParts && url.startsWith("display:") && (event.nativeEvent.shiftKey || useEditorStore.getState().partAdditive);
            if (artworkPicking) {
              if (event.nativeEvent.altKey) {
                const hits=event.intersections.flatMap(hit=>{
                  const p=partsByMesh.get(hit.object as THREE.Mesh);
                  return p && hit.object.visible && !hiddenIndices.includes(p.index) && !markedGroupIndices.includes(p.sourceIndex) ? [p.index] : [];
                });
                const cycle=nextHit(hits,selectedPartIndex);
                if(cycle){
                  pickCanvasPart(cycle.index);
                  useCanvasParts.setState({cycle});
                }
                return;
              }
              if (!multi && !event.nativeEvent.metaKey && !event.nativeEvent.ctrlKey) {
                const near = new Set<number>([part.index]);
                for (const hit of event.intersections) {
                  const candidate=partsByMesh.get(hit.object as THREE.Mesh);
                  if (candidate && hit.object.visible && !hiddenIndices.includes(candidate.index)
                    && !markedGroupIndices.includes(candidate.sourceIndex)
                    && Math.abs(hit.distance-event.distance)<=Math.max(1e-7,event.distance*0.00001)) near.add(candidate.index);
                }
                if (near.size>1) {
                  useCanvasParts.setState({cycle:null,menu:{x:event.nativeEvent.clientX,y:event.nativeEvent.clientY,hits:[...near],chooseOnly:true}});
                  return;
                }
              }
              useCanvasParts.setState({cycle:null});
              pickCanvasPart(part.index, multi || event.nativeEvent.metaKey || event.nativeEvent.ctrlKey);
              return;
            }
            select({ kind: "part", id: String(part.index) }, multi || (primaryParts && (event.nativeEvent.metaKey || event.nativeEvent.ctrlKey)));
          }}
          onPointerOver={(event: ThreeEvent<PointerEvent>) => {
            if (calibration) return;
            if (editingZone || paintZoneId || event.buttons || event.pointerType === "touch") return;
            event.stopPropagation();
            setHoveredPart(hitPartIndex(event));
          }}
          onPointerOut={(event: ThreeEvent<PointerEvent>) => {
            if (calibration) return;
            const index = faceData.meshes.indexOf(event.object as THREE.Mesh);
            if (useEditorStore.getState().hoveredPartIndex === index) setHoveredPart(null);
          }}
          onPointerDown={(event: ThreeEvent<PointerEvent>) => {
            if (!primaryParts || calibration) return;
            if (artworkPicking) {
              suppressSelect.current=false;
              contextStart.current={x:event.clientX,y:event.clientY};
              if (event.button!==0) return;
            }
            if (armedZone && !paintZoneId) { event.stopPropagation(); return; }
            setHoveredPart(null);
            if (zonePicking) { event.stopPropagation(); return; }
            if (!paintZoneId) return;
            event.stopPropagation();
            painting.current = true;
            useEditorStore.getState().beginDrag();
            paintAt(event.point);
          }}
          onPointerMove={(event: ThreeEvent<PointerEvent>) => {
            if (calibration) return;
            if (primaryParts && paintZoneId) {
              if (!painting.current) return;
              event.stopPropagation();
              paintAt(event.point);
            } else if (!editingZone && !event.buttons && event.pointerType !== "touch") {
              event.stopPropagation();
              setHoveredPart(hitPartIndex(event));
            }
          }}
          onPointerUp={(event: ThreeEvent<PointerEvent>) => {
            if (!primaryParts || calibration) return;
            if (artworkPicking && event.button!==0) return;
            if (zonePicking && editingZone && event.delta <= 4) {
              event.stopPropagation();
              const index = hitPartIndex(event);
              const hit = index == null ? null : event.intersections.find(hit => hit.object === faceData.meshes[index]);
              if (!hit || index == null) return;
              if (editingZone.method === "plane" && editingZone.plane) {
                const frame = { minX: bounds.min.x, maxX: bounds.max.x, minY: bounds.min.y, maxY: bounds.max.y, minZ: bounds.min.z, maxZ: bounds.max.z };
                updateZone(editingZone.id, { plane: boundedZonePlane(editingZone.plane, frame, hit.point[editingZone.plane.axis]) });
                useEditorStore.getState().setZonePicking(false);
              } else if (editingZone.method === "groups") {
                const groups = new Set(editingZone.groups ?? []);
                if (groups.has(index)) groups.delete(index); else groups.add(index);
                updateZone(editingZone.id, { groups: [...groups].sort((a, b) => a - b) });
              }
              commitZone();
              return;
            }
            if (!painting.current) {
              const tool = useEditorStore.getState();
              if ((tool.eyedropperArmed || tool.paintBucketArmed || tool.eraserArmed || tool.sameColourArmed || tool.isolateToolArmed) && event.delta <= 4 && !paintZoneId) {
                event.stopPropagation();
                const index = hitPartIndex(event);
                if (index != null) {
                  suppressSelect.current = true;
                  if (tool.eyedropperArmed) tool.sampleEyedropper(index);
                  else if (tool.paintBucketArmed) tool.paintPart(index);
                  else if (tool.eraserArmed) tool.erasePart(index);
                  else if (tool.sameColourArmed) tool.selectSameColour(index);
                  else tool.toggleIsolatePart(index);
                }
                return;
              }
              if (!editingZone && !paintZoneId && event.delta <= 4 && event.pointerType !== "touch") setHoveredPart(hitPartIndex(event));
              return;
            }
            painting.current = false;
            useEditorStore.getState().endDrag();
          }}
          onDoubleClick={(event: ThreeEvent<MouseEvent>) => {
            if(artworkPicking && event.nativeEvent.altKey){event.stopPropagation();return;}
            if (calibration) return;
            if (suppressSelect.current) {
              suppressSelect.current = false;
              event.stopPropagation();
              event.nativeEvent.stopPropagation();
              return;
            }
            if (zoneDraft || zonePicking) { event.stopPropagation(); return; }
            if (event.delta > 4) return;
            const index = hitPartIndex(event);
            // Hidden source meshes may still be raycast hits: treat those as empty canvas.
            if (index == null) {
              event.stopPropagation();
              event.nativeEvent.stopPropagation();
              select(null);
              useEditorStore.getState().setPaintZone(null);
              return;
            }
            if (armedZone && primaryParts) return;
            event.stopPropagation();
            event.nativeEvent.stopPropagation();
            event.nativeEvent.preventDefault();
            if (!primaryParts) useEditorStore.getState().setEditorTool("select");
            const group = primaryParts ? findMemberGroup(paintGroups, { kind: "part", id: String(index) }) : undefined;
            select(group ? { kind: "group", id: group.id } : { kind: "part", id: String(index) });
          }}
        />
        <group name="editor-only-guides" userData={{ [EXPORT_EXCLUDE_USER_DATA_KEY]: true }}>
          {/* A small inset letter can be completely occluded by the base.
              Show its footprint as an editor-only guide, never a material override. */}
          {showEditingGuides && !editingZone && primaryParts && url.startsWith("display:") &&
            hoveredPartIndex!=null && !hover && highlightedMesh && !highlightedMesh.userData.pointLayer && isolated==null &&
            highlightedMesh.geometry.attributes.position.count < faceData.total*.45 &&
            <mesh geometry={highlightedMesh.geometry} position={model.position} scale={model.scale}
              raycast={()=>{}} renderOrder={998}>
              <meshBasicMaterial color="#ffbb55" transparent opacity={.23} depthTest={false}
                depthWrite={false} toneMapped={false} side={THREE.FrontSide}/>
            </mesh>}
          {pointIndex != null && model.children[pointIndex]?.userData.pointLayer && !hiddenIndices.includes(pointIndex) &&
            <points geometry={(model.children[pointIndex] as THREE.Mesh).geometry} position={model.position}
              scale={model.scale} renderOrder={999} dispose={null} raycast={()=>{}}>
              <pointsMaterial color="#dd6826" size={5} sizeAttenuation={false} depthTest={false} />
            </points>}
          {showEditingGuides && outlineItems.length > 0 && <WireframeOverlay items={outlineItems} />}
          {primaryParts && !calibration && editingZone?.method === "paint" && armedZone === editingZone.id && zoneTool !== "brush" &&
            <ZoneLasso key={editingZone.id + zoneTool} zone={editingZone} parts={parts} meshes={faceData.meshes} subtract={zoneTool === "subtract"} />}
          {zoneDraft?.method === "plane" && zoneDraft.reliefPreview && zoneDraft.plane &&
            <ZonePlaneHandle key={zoneDraft.id + zoneDraft.plane.axis} zoneId={zoneDraft.id} plane={zoneDraft.plane}
              bounds={{ minX: bounds.min.x, maxX: bounds.max.x, minY: bounds.min.y, maxY: bounds.max.y, minZ: bounds.min.z, maxZ: bounds.max.z }} />}
          {editingZone && !(zoneDraft?.method === "plane" && zoneDraft.reliefPreview) && ((showEditingGuides && showRegionTools) || zoneDraft) && <ZoneSelectionPreview parts={parts} zone={editingZone} meshes={faceData.meshes} counts={faceData.counts} centroids={faceData.centroids} bounds={{ minX: bounds.min.x, maxX: bounds.max.x, minY: bounds.min.y, maxY: bounds.max.y, minZ: bounds.min.z, maxZ: bounds.max.z }} />}
        </group>
        <SelectionOutlinePass
          selectedObjects={selectedOutlineObjects}
          artwork={url.startsWith("display:")}
          enabled={showEditingGuides && !editingZone && !calibration && !hover}
        />
        <BrandingMeshes
          editable={showEditingGuides && !calibration && !editingZone && primaryParts && url.startsWith("display:")}
          surfaceMap={surfaceMap}
          layers={layers}
          logoSources={logoSources}
          model={model}
          faceZ={bounds.max.z}
          material={brandingMaterial}
          layerMaterials={renderedLayerMaterials}
          baseColourHex={baseColourHex}
          baseGradient={baseGradient}
          gradientBounds={gradientBounds}
          paintGroups={paintGroups}
          groupPaints={groupPaints}
          groupBounds={groupBounds}
          partGradientBounds={partGradientBounds}
          onGroupReady={(group, key) => {
            reliefGroup.current = group;
            setReliefKey(key);
          }}
          onReport={onTextReport}
        />
      </group>
      {!fixture && !home && <ContactShadows
        key={`${renderedSizeMm}-${url}`}
        position={[0, bounds.min.y - 0.01, 0]}
        scale={footprint}
        far={size.y}
        blur={2.4}
        opacity={0.45}
        resolution={512}
        frames={1}
      />}
    </>
  );
}
