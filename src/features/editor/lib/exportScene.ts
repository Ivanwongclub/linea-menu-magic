import { Box3, BufferAttribute, BufferGeometry, Color, Group, Matrix3, OrthographicCamera, PerspectiveCamera, PMREMGenerator, Scene, Sphere, Vector3, WebGLRenderer, type Material, type Mesh, type Object3D, type Texture } from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { Zip, ZipDeflate } from "fflate";
import type { ShaderPatchOptions } from "./shaderPatch.ts";
import { brandingLayerId } from "./wireframeMeshes.ts";
import type { PaintGroup } from "./paintGroups.ts";
import { GL_SETTINGS } from "./renderSettings.ts";
import { buildStudioScene, disposeScene, STUDIO, type StudioConfig } from "./studioEnvironment.ts";

export const DESIGN_EXPORT_ROOT_NAME = "wincyc-design-export-content";
export const EXPORT_EXCLUDE_USER_DATA_KEY = "wincycExportExclude";
export const EXPORT_PART_ID_USER_DATA_KEY = "wincycExportPartId";
const MILLIMETRES_TO_METRES = 0.001;

export type DesignExportSelection = { kind: "part" | "layer"; id: string } | { kind: "zone"; id: string; zoneIndex: number };
export type DesignExportSelectionInput = { kind: "part" | "layer" | "group" | "zone"; id: string };

export interface ResolvedDesignExportSelection {
  selection: DesignExportSelection[];
  unsupported: boolean;
}

/** Expand selected Paint Groups into their current model-part and artwork members. */
export function resolveDesignExportSelection(
  selected: readonly DesignExportSelectionInput[],
  groups: readonly PaintGroup[],
  partIds: ReadonlySet<string>,
  layerIds: ReadonlySet<string>,
  exportableZoneIndices: ReadonlyMap<string, number> = new Map(),
): ResolvedDesignExportSelection {
  if (!selected.length) return { selection: [], unsupported: true };
  if (selected.some(item => item.kind === "zone")) {
    if (selected.length !== 1 || selected[0].kind !== "zone") return { selection: [], unsupported: true };
    const zoneIndex = exportableZoneIndices.get(selected[0].id);
    return zoneIndex === undefined || !Number.isInteger(zoneIndex) || zoneIndex < 0
      ? { selection: [], unsupported: true }
      : { selection: [{ kind: "zone", id: selected[0].id, zoneIndex }], unsupported: false };
  }
  const result = new Map<string, DesignExportSelection>();
  for (const item of selected) {
    if (item.kind === "part" || item.kind === "layer") {
      const exists = item.kind === "part" ? partIds.has(item.id) : layerIds.has(item.id);
      if (!exists) return { selection: [], unsupported: true };
      result.set(`${item.kind}:${item.id}`, {kind:item.kind,id:item.id});
      continue;
    }
    if (item.kind !== "group") return { selection: [], unsupported: true };
    const group = groups.find(candidate => candidate.id === item.id);
    if (!group?.members.length) return { selection: [], unsupported: true };
    for (const member of group.members) {
      const exists = member.kind === "part" ? partIds.has(member.id) : layerIds.has(member.id);
      if (!exists) return { selection: [], unsupported: true };
      result.set(`${member.kind}:${member.id}`, { kind: member.kind, id: member.id });
    }
  }
  return { selection: [...result.values()], unsupported: result.size === 0 };
}

export interface ExportCapabilityReport {
  unsupported: { code: string; message: string; objectName?: string; materialName?: string }[];
  excludedObjects: string[];
  meshCount: number;
}

export type DesignExportFormat = "glb" | "obj" | "stl";
export interface DesignExportResult {
  blob: Blob;
  filename: string;
  warnings: string[];
}

export type ViewportImageFormat = "png" | "jpeg";
export type PreviewImageMode = "front" | "current-view" | "studio-render";
export const FIXED_PREVIEW_IMAGE_SIZE = 1200;
export interface ViewportImageExportResult {
  blob: Blob;
  filename: string;
  width: number;
  height: number;
}

/** Capture the current on-screen 3D viewport without changing its camera or recipe. */
export async function exportViewportImage(canvas: HTMLCanvasElement, baseName: string, format: ViewportImageFormat): Promise<ViewportImageExportResult> {
  if (!Number.isInteger(canvas.width) || !Number.isInteger(canvas.height) || canvas.width <= 0 || canvas.height <= 0) {
    throw new Error("The 3D preview is not ready to capture.");
  }
  const mime = format === "png" ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob>((resolve, reject) => {
    try {
      canvas.toBlob((value) => value ? resolve(value) : reject(new Error("The 3D preview image could not be created.")), mime, format === "jpeg" ? 0.92 : undefined);
    } catch {
      reject(new Error("The 3D preview cannot be exported. Check that its model textures are readable, then try again."));
    }
  });
  if (blob.type !== mime || blob.size === 0) throw new Error("The browser could not encode the requested preview image format.");
  const name = cleanName(baseName.replace(/\.(?:obj\.zip|glb|stl|obj)$/i, ""), "wincyc-preview");
  return { blob, filename: `${name}-3d-preview.${format === "jpeg" ? "jpg" : "png"}`, width: canvas.width, height: canvas.height };
}

/** Render the live design content with a stable camera, studio and square output. */
export async function exportFixedSceneImage(root: Group, baseName: string, format: ViewportImageFormat, mode: Exclude<PreviewImageMode,"current-view">|"back"|"side" = "front", studioConfig: StudioConfig = STUDIO): Promise<ViewportImageExportResult> {
  if (typeof document === "undefined" || typeof WebGLRenderer === "undefined") {
    throw new Error("A browser WebGL renderer is required for a studio image.");
  }
  const canvas = document.createElement("canvas");
  let renderer: WebGLRenderer | null = null;
  let studio: Scene | null = null;
  let environment: ReturnType<PMREMGenerator["fromScene"]> | null = null;
  let pmrem: PMREMGenerator | null = null;
  const clone = root.clone(true);
  const clonedMaterials = new Set<Material>();
  const excludedObjects: Object3D[] = [];
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true, stencil: GL_SETTINGS.stencil });
    renderer.setPixelRatio(1);
    renderer.setSize(FIXED_PREVIEW_IMAGE_SIZE, FIXED_PREVIEW_IMAGE_SIZE, false);
    renderer.outputColorSpace = GL_SETTINGS.outputColorSpace;
    renderer.toneMapping = GL_SETTINGS.toneMapping;
    renderer.toneMappingExposure = GL_SETTINGS.toneMappingExposure;

    clone.traverse((object) => {
      if (!object.visible || object.userData[EXPORT_EXCLUDE_USER_DATA_KEY] || object.userData.wincycExportExclude) {
        excludedObjects.push(object);
        return;
      }
      const mesh = object as Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const cloneMaterial = (material: Material) => {
        const result = material.clone();
        // Editor-only selected-fill hiding is a viewport affordance, not part of the design.
        result.onBeforeCompile = material.onBeforeCompile.bind(material);
        result.customProgramCacheKey = material.customProgramCacheKey.bind(material);
        // Mask and depth passes must remain colourless for recessed lettering.
        result.colorWrite = material.stencilWrite ? material.colorWrite : true;
        clonedMaterials.add(result);
        return result;
      };
      mesh.layers.set(0);
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(cloneMaterial) : cloneMaterial(mesh.material);
    });
    excludedObjects.forEach((object) => object.parent?.remove(object));

    const bounds = new Box3().setFromObject(clone);
    if (bounds.isEmpty()) throw new Error("The design has no visible geometry to render.");
    const center = bounds.getCenter(new Vector3());
    const sphere = bounds.getBoundingSphere(new Sphere());
    if (!Number.isFinite(sphere.radius) || sphere.radius <= 0) throw new Error("The design geometry cannot be framed for a studio image.");
    // Keep world coordinates unchanged for projected Zone and gradient shaders.
    clone.updateMatrixWorld(true);

    const scene = new Scene();
    scene.background = new Color("#f1f1ef");
    scene.add(clone);
    const extent = bounds.getSize(new Vector3());
    const half = .59 * Math.max(mode==="side"?extent.z:extent.x, extent.y, sphere.radius / 100);
    const camera = mode !== "studio-render"
      ? new OrthographicCamera(-half,half,half,-half,.001,sphere.radius*100)
      : new PerspectiveCamera(32, 1, Math.max(sphere.radius / 1000, 0.001), sphere.radius * 100);
    const elevation = Math.PI / 6;
    const azimuth = -25 * Math.PI / 180;
    const distance = sphere.radius * 1.2 / Math.sin(32 * Math.PI / 360);
    if(mode==="side")camera.position.set(distance,0,0);
    else if(mode==="back")camera.position.set(0,0,-distance);
    else if (mode === "front") camera.position.set(0,0,distance);
    else camera.position.set(distance * Math.cos(elevation) * Math.sin(azimuth), distance * Math.sin(elevation), distance * Math.cos(elevation) * Math.cos(azimuth));
    camera.position.add(center);
    camera.lookAt(center);
    camera.updateProjectionMatrix();

    pmrem = new PMREMGenerator(renderer);
    studio = buildStudioScene(studioConfig);
    environment = pmrem.fromScene(studio, 0.02, 0.1, 500);
    scene.environment = environment.texture;
    await renderer.compileAsync(scene, camera);
    renderer.render(scene, camera);
    const mime = format === "png" ? "image/png" : "image/jpeg";
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((value) => value ? resolve(value) : reject(new Error("The studio preview image could not be created.")), mime, format === "jpeg" ? 0.92 : undefined);
    });
    if (blob.type !== mime || blob.size === 0) throw new Error("The browser could not encode the requested studio image format.");
    const name = cleanName(baseName.replace(/\.(?:obj\.zip|glb|stl|obj)$/i, ""), "wincyc-design");
    return { blob, filename: `${name}-${mode==="studio-render"?"studio":mode}-preview.${format === "jpeg" ? "jpg" : "png"}`, width: FIXED_PREVIEW_IMAGE_SIZE, height: FIXED_PREVIEW_IMAGE_SIZE };
  } catch (error) {
    if (error instanceof Error && /design has no visible|cannot be framed|browser WebGL/.test(error.message)) throw error;
    throw new Error(`The fixed-scene studio render failed: ${error instanceof Error ? error.message : "unknown rendering error"}`);
  } finally {
    environment?.dispose();
    if (pmrem) pmrem.dispose();
    if (studio) disposeScene(studio);
    clonedMaterials.forEach((material) => material.dispose());
    clone.clear();
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
}

function materialsOf(object: Object3D): Material[] {
  const material = (object as Object3D & { material?: Material | Material[] }).material;
  return material ? (Array.isArray(material) ? material : [material]) : [];
}

function isExportHelper(object: Object3D) {
  if (object.userData[EXPORT_EXCLUDE_USER_DATA_KEY]) return true;
  const mesh = object as Object3D & { isMesh?: boolean };
  return !!mesh.isMesh && materialsOf(object).length > 0 && materialsOf(object).every((material) => material.colorWrite === false);
}

/** Summarizes content the stock glTF PBR exporter cannot reproduce from the live WebGL material. */
export function inspectExportContent(root: Group): ExportCapabilityReport {
  const unsupported: ExportCapabilityReport["unsupported"] = [];
  const excludedObjects: string[] = [];
  const seen = new Set<string>();
  let meshCount = 0;

  const add = (code: string, message: string, objectName?: string, materialName?: string) => {
    const key = `${code}:${objectName ?? ""}:${materialName ?? ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    unsupported.push({ code, message, ...(objectName ? { objectName } : {}), ...(materialName ? { materialName } : {}) });
  };

  const inspect = (object: Object3D) => {
    if (!object.visible) return;
    if (isExportHelper(object)) {
      excludedObjects.push(object.name || object.type);
      return;
    }
    if ((object as Object3D & { isMesh?: boolean }).isMesh) {
      meshCount++;

      for (const material of materialsOf(object)) {
        if ((material as Material & { isShaderMaterial?: boolean }).isShaderMaterial) {
          add("custom-material", "A custom ShaderMaterial is not represented by standard glTF PBR.", object.name, material.name);
        }
        const patch = material.userData?.shaderPatch as ShaderPatchOptions | undefined;
        if (patch?.brush) add("procedural-brushing", "Procedural brushing is not baked into standard export material data.", object.name, material.name);
        if (patch?.twoTone) add("procedural-oxidation", "Two-tone oxidation is not baked into standard export material data.", object.name, material.name);
        if (patch?.zones?.length) add("material-zones", "Shader-based material zones are not baked into exported geometry or standard material data.", object.name, material.name);
        if (patch?.gradient) add("shader-gradient", "Shader-based gradients are not baked into standard export material data.", object.name, material.name);
      }
    }
    for (const child of object.children) inspect(child);
  };
  inspect(root);

  return { unsupported, excludedObjects, meshCount };
}

function cloneExportContent(root: Group, metres = false): Group {
  const clone = root.clone(true);
  clone.name = DESIGN_EXPORT_ROOT_NAME;
  if (metres) clone.scale.multiplyScalar(MILLIMETRES_TO_METRES);
  const excluded: Object3D[] = [];
  clone.traverse((object) => {
    if (object !== clone && (!object.visible || isExportHelper(object))) excluded.push(object);
  });
  for (const object of excluded) object.removeFromParent();
  clone.updateMatrixWorld(true);
  return clone;
}

/** Clone only the explicitly tagged design-content root and convert its mm coordinates to glTF metres. */
export function createGlbExportScene(root: Group): Group {
  return cloneExportContent(root, true);
}

function geometryForZoneFaces(source: BufferGeometry, zoneSlot: number): BufferGeometry | null {
  const position = source.getAttribute("position");
  const zoneIndex = source.getAttribute("zoneIndex");
  const index = source.index;
  const elementCount = index?.count ?? position?.count ?? 0;
  if (!position || !zoneIndex || elementCount % 3 !== 0 || zoneIndex.count < position.count || source.getAttribute("skinIndex") || source.getAttribute("skinWeight") || Object.values(source.morphAttributes).some(attributes => attributes.length > 0)) {
    throw new Error("This model geometry cannot be split safely for a selected zone export.");
  }

  const selectedVertices: number[] = [];
  const materialRuns: { start: number; count: number; materialIndex: number }[] = [];
  const faceCount = elementCount / 3;
  const originalGroups = source.groups.length ? source.groups : [{ start: 0, count: elementCount, materialIndex: 0 }];
  for (let face = 0; face < faceCount; face++) {
    const elementStart = face * 3;
    const vertices = index
      ? [index.getX(elementStart), index.getX(elementStart + 1), index.getX(elementStart + 2)]
      : [elementStart, elementStart + 1, elementStart + 2];
    const firstSlot = Math.round(zoneIndex.getComponent(vertices[0], 0));
    const secondSlot = Math.round(zoneIndex.getComponent(vertices[1], 0));
    const thirdSlot = Math.round(zoneIndex.getComponent(vertices[2], 0));
    if (index && (secondSlot !== firstSlot || thirdSlot !== firstSlot)) {
      throw new Error("This indexed model shares vertices across different zone faces and cannot be split safely.");
    }
    const matches = firstSlot === zoneSlot + 1 && secondSlot === firstSlot && thirdSlot === firstSlot;
    if (!matches) continue;

    const materialIndex = originalGroups.find(group => elementStart >= group.start && elementStart + 3 <= group.start + group.count)?.materialIndex ?? 0;
    const outputStart = selectedVertices.length;
    selectedVertices.push(...vertices);
    const last = materialRuns.at(-1);
    if (last && last.materialIndex === materialIndex && last.start + last.count === outputStart) last.count += 3;
    else materialRuns.push({ start: outputStart, count: 3, materialIndex });
  }
  if (!selectedVertices.length) return null;

  const geometry = new BufferGeometry();
  geometry.name = source.name;
  geometry.userData = { ...source.userData, wincycExportOwned: true };
  for (const [name, attribute] of Object.entries(source.attributes)) {
    if (name === "zoneIndex") continue;
    const values: number[] = [];
    for (const vertex of selectedVertices) {
      for (let component = 0; component < attribute.itemSize; component++) values.push(attribute.getComponent(vertex, component));
    }
    // Decoding normalized integer attributes to floats preserves their shader-space values.
    geometry.setAttribute(name, new BufferAttribute(new Float32Array(values), attribute.itemSize));
  }
  for (const run of materialRuns) geometry.addGroup(run.start, run.count, run.materialIndex);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function disposeOwnedExportGeometries(root: Group) {
  root.traverse(object => {
    const mesh = object as Mesh;
    if (mesh.isMesh && mesh.geometry.userData.wincycExportOwned) mesh.geometry.dispose();
  });
}

/** Clone selected parts/layers or extract the selected zone's current face geometry. */
export function createSelectedExportScene(root: Group, selection: readonly DesignExportSelection[], metres = false): Group {
  const zone = selection.length === 1 && selection[0].kind === "zone" ? selection[0] : null;
  if (zone) {
    if (!Number.isInteger(zone.zoneIndex) || zone.zoneIndex < 0) throw new Error("Selected zone export has an invalid face slot.");
    const clone = root.clone(true);
    clone.name = DESIGN_EXPORT_ROOT_NAME;
    if (metres) clone.scale.multiplyScalar(MILLIMETRES_TO_METRES);
    const excluded: Object3D[] = [];
    let selectedMeshCount = 0;
    try {
      clone.traverse(object => {
        if (object === clone || !(object as Mesh).isMesh) return;
        const mesh = object as Mesh;
        const partId = mesh.userData[EXPORT_PART_ID_USER_DATA_KEY];
        if (typeof partId !== "number" || !mesh.visible || isExportHelper(mesh)) {
          excluded.push(mesh);
          return;
        }
        if (!mesh.geometry.getAttribute("zoneIndex")) throw new Error("The selected zone has no current face map for this model.");
        const geometry = geometryForZoneFaces(mesh.geometry, zone.zoneIndex);
        if (!geometry) excluded.push(mesh);
        else {
          mesh.geometry = geometry;
          selectedMeshCount++;
        }
      });
    } catch (error) {
      disposeOwnedExportGeometries(clone);
      throw error;
    }
    for (const object of excluded) object.removeFromParent();
    if (!selectedMeshCount) throw new Error("The selected zone contains no currently visible model faces to export.");
    clone.updateMatrixWorld(true);
    return clone;
  }
  if (selection.length === 0 || selection.some((item) => item.kind !== "part" && item.kind !== "layer")) {
    throw new Error("Selected export requires at least one model part or branding layer.");
  }
  const partIds = new Set(selection.filter((item) => item.kind === "part").map((item) => item.id));
  const layerIds = new Set(selection.filter((item) => item.kind === "layer").map((item) => item.id));
  const clone = root.clone(true);
  clone.name = DESIGN_EXPORT_ROOT_NAME;
  if (metres) clone.scale.multiplyScalar(MILLIMETRES_TO_METRES);
  const excluded: Object3D[] = [];
  clone.traverse((object) => {
    if (object === clone) return;
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const partId = object.userData[EXPORT_PART_ID_USER_DATA_KEY];
    const layerId = brandingLayerId(object);
    const selected = (typeof partId === "number" && partIds.has(String(partId))) || (layerId !== null && layerIds.has(layerId));
    if (!selected || !object.visible || isExportHelper(object)) excluded.push(object);
  });
  for (const object of excluded) object.removeFromParent();
  clone.updateMatrixWorld(true);
  return clone;
}

function cleanName(value: string, fallback: string) {
  const cleaned = value.trim().replace(/[^\w.-]+/g, "_").replace(/^\.+|\.+$/g, "");
  return cleaned || fallback;
}

function materialEntries(material: Material | Material[], mesh: Mesh) {
  const materials = Array.isArray(material) ? material : [material];
  const groups = mesh.geometry.groups.length ? mesh.geometry.groups : [{ start: 0, count: mesh.geometry.getIndex()?.count ?? mesh.geometry.getAttribute("position")?.count ?? 0, materialIndex: 0 }];
  return { materials, groups };
}

interface EncodedTextureMaps {
  diffuse: Uint8Array;
  opacity?: Uint8Array;
}

async function canvasPng(canvas: HTMLCanvasElement): Promise<Uint8Array | null> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}

async function encodeTextureMaps(texture: Texture): Promise<EncodedTextureMaps | null> {
  const image = texture.image as CanvasImageSource & { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number } | undefined;
  const width = image?.naturalWidth || image?.width || 0;
  const height = image?.naturalHeight || image?.height || 0;
  if (!image || !width || !height || typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  try {
    context.drawImage(image, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height);
    let hasTransparency = false;
    for (let i = 3; i < pixels.data.length; i += 4) {
      if (pixels.data[i] < 255) {
        hasTransparency = true;
        break;
      }
    }
    if (!hasTransparency) {
      const diffuse = await canvasPng(canvas);
      return diffuse ? { diffuse } : null;
    }

    const opacityCanvas = document.createElement("canvas");
    opacityCanvas.width = width;
    opacityCanvas.height = height;
    const opacityContext = opacityCanvas.getContext("2d");
    if (!opacityContext) return null;
    const opacityPixels = opacityContext.createImageData(width, height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const alpha = pixels.data[i + 3];
      // Three.js MTLLoader reads the green channel of map_d as opacity.
      opacityPixels.data[i] = alpha;
      opacityPixels.data[i + 1] = alpha;
      opacityPixels.data[i + 2] = alpha;
      opacityPixels.data[i + 3] = 255;
      // Keep diffuse colour independent from opacity; MTL combines map_Kd and map_d.
      pixels.data[i + 3] = 255;
    }
    context.putImageData(pixels, 0, 0);
    opacityContext.putImageData(opacityPixels, 0, 0);
    const [diffuse, opacity] = await Promise.all([canvasPng(canvas), canvasPng(opacityCanvas)]);
    return diffuse && opacity ? { diffuse, opacity } : null;
  } catch {
    // Cross-origin or otherwise non-serializable images must not break geometry export.
    return null;
  }
}

/** Writes geometry, MTL diffuse maps and image sidecars. PBR/custom shader effects remain approximations. */
async function createObjMtl(root: Group) {
  const clone = cloneExportContent(root);
  // Bound transient memory independently of the number of source triangles.
  const chunks: BlobPart[] = [];
  const archive = new Zip((error, bytes) => {
    if (error) throw error;
    chunks.push(new Blob([new Uint8Array(bytes)]));
  });
  const geometryFile = new ZipDeflate("design.obj", { level: 1 });
  archive.add(geometryFile);
  const encoder = new TextEncoder();
  const lines = ["# WIN-CYC design export; coordinates are millimetres", "mtllib design.mtl"];
  function flush(final: boolean) {
    geometryFile.push(encoder.encode(lines.length ? lines.join("\n") + "\n" : ""), final);
    lines.length = 0;
  }
  function writeLine(line: string) {
    if (lines.push(line) >= 8192) flush(false);
  }
  const mtl: string[] = ["# Diffuse approximation; metallic/roughness PBR is not representable in MTL"];
  const warnings = new Set<string>([
    "OBJ/MTL approximates colour and opacity only; metalness, roughness, clearcoat, anisotropy and custom shader appearance are not preserved.",
    "Generated logo/text may be flattened into mesh geometry and will not remain editable layers in the OBJ archive.",
  ]);
  const files: Record<string, Uint8Array> = {};
  const texturePaths = new Map<Texture, { diffuse: string; opacity?: string } | null>();
  const maps = new Set<Texture>();
  clone.traverse((candidate) => {
    const mesh = candidate as Mesh;
    if (!mesh.isMesh) return;
    const { materials } = materialEntries(mesh.material, mesh);
    for (const material of materials) {
      const map = (material as Material & { map?: Texture }).map;
      if (map) maps.add(map);
    }
  });
  for (const map of maps) {
    const encodedMaps = await encodeTextureMaps(map);
    if (encodedMaps) {
      const textureIndex = texturePaths.size + 1;
      const diffusePath = `textures/texture_${textureIndex}.png`;
      files[diffusePath] = encodedMaps.diffuse;
      let opacityPath: string | undefined;
      if (encodedMaps.opacity) {
        opacityPath = `textures/opacity_${textureIndex}.png`;
        files[opacityPath] = encodedMaps.opacity;
      }
      texturePaths.set(map, { diffuse: diffusePath, opacity: opacityPath });
    } else {
      texturePaths.set(map, null);
      warnings.add("One or more material textures could not be read as PNG and were omitted from the OBJ+MTL archive.");
    }
  }
  let vertexOffset = 0;
  let uvOffset = 0;
  let normalOffset = 0;
  let materialSerial = 0;

  clone.traverse((candidate) => {
    const mesh = candidate as Mesh;
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry;
    const positions = geometry.getAttribute("position");
    if (!positions) return;
    const uvs = geometry.getAttribute("uv");
    const normals = geometry.getAttribute("normal");
    const index = geometry.getIndex();
    const { materials, groups } = materialEntries(mesh.material, mesh);
    const objectName = cleanName(mesh.name, `mesh_${vertexOffset}`);
    writeLine(`o ${objectName}`);
    for (let i = 0; i < positions.count; i++) {
      const v = new Vector3(positions.getX(i), positions.getY(i), positions.getZ(i)).applyMatrix4(mesh.matrixWorld);
      writeLine(`v ${v.x} ${v.y} ${v.z}`);
    }
    for (let i = 0; uvs && i < uvs.count; i++) writeLine(`vt ${uvs.getX(i)} ${uvs.getY(i)}`);
    if (normals) {
      const normalMatrix = new Matrix3().getNormalMatrix(mesh.matrixWorld);
      for (let i = 0; i < normals.count; i++) {
        const v = new Vector3(normals.getX(i), normals.getY(i), normals.getZ(i)).applyMatrix3(normalMatrix).normalize();
        writeLine(`vn ${v.x} ${v.y} ${v.z}`);
      }
    }
    const faceCount = Math.floor((index?.count ?? positions.count) / 3);
    const flipWinding = mesh.matrixWorld.determinant() < 0;
    for (const group of groups) {
      const material = materials[group.materialIndex] ?? materials[0];
      const materialName = cleanName(`${objectName}_${material?.name || `material_${group.materialIndex}`}_${materialSerial++}`, `material_${materialSerial}`);
      writeLine(`usemtl ${materialName}`);
      mtl.push(`newmtl ${materialName}`, "Ka 0 0 0");
      const base = (material as Material & { color?: Color })?.color;
      const srgb = base ? base.clone().convertLinearToSRGB() : new Color(1, 1, 1);
      mtl.push(`Kd ${srgb.r} ${srgb.g} ${srgb.b}`);
      const opacity = (material as Material & { opacity?: number })?.opacity ?? 1;
      mtl.push(`d ${opacity}`, `Ns ${(1 - ((material as Material & { roughness?: number })?.roughness ?? 1)) * 1000}`, "illum 2");
      const map = (material as Material & { map?: Texture }).map;
      if (map) {
        const textureMaps = texturePaths.get(map);
        if (textureMaps) {
          mtl.push(`map_Kd ${textureMaps.diffuse}`);
          if (textureMaps.opacity) {
            mtl.push(`map_d ${textureMaps.opacity}`);
            warnings.add("PNG transparency is exported as an MTL map_d opacity sidecar; confirm support in the target viewer.");
          }
          if (map.rotation !== 0 || map.offset.x !== 0 || map.offset.y !== 0 || map.repeat.x !== 1 || map.repeat.y !== 1) {
            warnings.add("OBJ/MTL diffuse map transforms are not retained; texture offset, repeat or rotation may differ.");
          }
        }
      }
      if ((material as Material & { isShaderMaterial?: boolean })?.isShaderMaterial) warnings.add("Custom shader materials were reduced to their available diffuse colour.");
      mtl.push("");
      const startFace = Math.max(0, Math.floor(group.start / 3));
      const endFace = Math.min(faceCount, Math.ceil((group.start + group.count) / 3));
      for (let face = startFace; face < endFace; face++) {
        const corners = [0, 1, 2].map((corner) => {
          const vertex = index ? index.getX(face * 3 + corner) : face * 3 + corner;
          const vi = vertexOffset + vertex + 1;
          const ti = uvs ? uvOffset + vertex + 1 : 0;
          const ni = normals ? normalOffset + vertex + 1 : 0;
          return uvs && normals ? `${vi}/${ti}/${ni}` : uvs ? `${vi}/${ti}` : normals ? `${vi}//${ni}` : `${vi}`;
        });
        writeLine(`f ${(flipWinding ? corners.reverse() : corners).join(" ")}`);
      }
    }
    vertexOffset += positions.count;
    uvOffset += uvs?.count ?? 0;
    normalOffset += normals?.count ?? 0;
  });
  flush(true);
  files["design.mtl"] = encoder.encode(mtl.join("\n") + "\n");
  for (const [path, bytes] of Object.entries(files)) {
    const file = new ZipDeflate(path, { level: 6 });
    archive.add(file);
    file.push(bytes, true);
  }
  archive.end();
  return { blob: new Blob(chunks, { type: "application/zip" }), warnings: [...warnings] };

}

export async function exportDesign(root: Group, format: DesignExportFormat, baseName: string, selection?: readonly DesignExportSelection[]): Promise<DesignExportResult> {
  const content = selection ? createSelectedExportScene(root, selection) : root;
  try {
  const report = inspectExportContent(content);
  const warnings = format === "stl" ? [] : report.unsupported.map((item) => item.message);
  const name = cleanName(baseName.replace(/\.(?:obj\.zip|glb|stl|obj)$/i, ""), "wincyc-design");
  if (format === "obj") {
    const result = await createObjMtl(content);
    return { blob: result.blob, filename: `${name}.obj.zip`, warnings: [...new Set([...warnings, ...result.warnings])] };
  }
  if (format === "stl") {
    const binary = new STLExporter().parse(cloneExportContent(content), { binary: true });
    const bytes = new Uint8Array(binary.buffer, binary.byteOffset, binary.byteLength).slice();
    return { blob: new Blob([bytes], { type: "model/stl" }), filename: `${name}.stl`, warnings: [...new Set([...warnings, "STL contains geometry only. It does not preserve colour, finish, texture, object names or editable layers."]) ] };
  }
  const scene = createGlbExportScene(content);
  // Blender 4.5 can reject a primitive with mixed vector/scalar custom
  // attributes. These three fields are renderer inputs, never design data.
  scene.traverse(object => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const source = mesh.geometry;
    const attributes = { ...source.attributes };
    if (!attributes.zoneIndex && !attributes.g1ProductMm && !attributes.g1ProductNormal) return;
    delete attributes.zoneIndex;
    delete attributes.g1ProductMm;
    delete attributes.g1ProductNormal;
    // Share the original buffers read-only and isolate the attribute table.
    mesh.geometry = Object.create(source, { attributes: { value: attributes } });
  });
  const bytes = await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: true });
  if (!(bytes instanceof ArrayBuffer)) throw new Error("Incomplete GLB");
  return { blob: new Blob([bytes], { type: "model/gltf-binary" }), filename: `${name}.glb`, warnings: [...new Set([...warnings, "GLB preserves standard glTF PBR fields; procedural finish shaders and editor-only appearance controls are not baked into this file."]) ] };
  } finally {
    if (selection?.some(item => item.kind === "zone")) disposeOwnedExportGeometries(content);
  }
}
