import { Color, Group, Matrix3, Vector3, type Material, type Mesh, type Object3D, type Texture } from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { zipSync } from "fflate";
import type { ShaderPatchOptions } from "./shaderPatch.ts";

export const DESIGN_EXPORT_ROOT_NAME = "wincyc-design-export-content";
export const EXPORT_EXCLUDE_USER_DATA_KEY = "wincycExportExclude";
const MILLIMETRES_TO_METRES = 0.001;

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

function cleanName(value: string, fallback: string) {
  const cleaned = value.trim().replace(/[^\w.-]+/g, "_").replace(/^\.+|\.+$/g, "");
  return cleaned || fallback;
}

function materialEntries(material: Material | Material[], mesh: Mesh) {
  const materials = Array.isArray(material) ? material : [material];
  const groups = mesh.geometry.groups.length ? mesh.geometry.groups : [{ start: 0, count: mesh.geometry.getIndex()?.count ?? mesh.geometry.getAttribute("position")?.count ?? 0, materialIndex: 0 }];
  return { materials, groups };
}

async function encodeTexturePng(texture: Texture): Promise<Uint8Array | null> {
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
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  } catch {
    // Cross-origin or otherwise non-serializable images must not break geometry export.
    return null;
  }
}

/** Writes geometry, MTL diffuse maps and image sidecars. PBR/custom shader effects remain approximations. */
async function createObjMtl(root: Group) {
  const clone = cloneExportContent(root);
  const obj: string[] = ["# WIN-CYC design export; coordinates are millimetres", "mtllib design.mtl"];
  const mtl: string[] = ["# Diffuse approximation; metallic/roughness PBR is not representable in MTL"];
  const warnings = new Set<string>([
    "OBJ/MTL approximates colour and opacity only; metalness, roughness, clearcoat, anisotropy and custom shader appearance are not preserved.",
    "Generated logo/text may be flattened into mesh geometry and will not remain editable layers in the OBJ archive.",
  ]);
  const files: Record<string, Uint8Array> = {};
  const texturePaths = new Map<Texture, string | null>();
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
    const imageBytes = await encodeTexturePng(map);
    if (imageBytes) {
      const path = `textures/texture_${texturePaths.size + 1}.png`;
      files[path] = imageBytes;
      texturePaths.set(map, path);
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
    obj.push(`o ${objectName}`);
    for (let i = 0; i < positions.count; i++) {
      const v = new Vector3(positions.getX(i), positions.getY(i), positions.getZ(i)).applyMatrix4(mesh.matrixWorld);
      obj.push(`v ${v.x} ${v.y} ${v.z}`);
    }
    for (let i = 0; uvs && i < uvs.count; i++) obj.push(`vt ${uvs.getX(i)} ${uvs.getY(i)}`);
    if (normals) {
      const normalMatrix = new Matrix3().getNormalMatrix(mesh.matrixWorld);
      for (let i = 0; i < normals.count; i++) {
        const v = new Vector3(normals.getX(i), normals.getY(i), normals.getZ(i)).applyMatrix3(normalMatrix).normalize();
        obj.push(`vn ${v.x} ${v.y} ${v.z}`);
      }
    }
    const faceCount = Math.floor((index?.count ?? positions.count) / 3);
    const flipWinding = mesh.matrixWorld.determinant() < 0;
    for (const group of groups) {
      const material = materials[group.materialIndex] ?? materials[0];
      const materialName = cleanName(`${objectName}_${material?.name || `material_${group.materialIndex}`}_${materialSerial++}`, `material_${materialSerial}`);
      obj.push(`usemtl ${materialName}`);
      mtl.push(`newmtl ${materialName}`, "Ka 0 0 0");
      const base = (material as Material & { color?: Color })?.color;
      const srgb = base ? base.clone().convertLinearToSRGB() : new Color(1, 1, 1);
      mtl.push(`Kd ${srgb.r} ${srgb.g} ${srgb.b}`);
      const opacity = (material as Material & { opacity?: number })?.opacity ?? 1;
      mtl.push(`d ${opacity}`, `Ns ${(1 - ((material as Material & { roughness?: number })?.roughness ?? 1)) * 1000}`, "illum 2");
      const map = (material as Material & { map?: Texture }).map;
      if (map) {
        const texturePath = texturePaths.get(map);
        if (texturePath) {
          mtl.push(`map_Kd ${texturePath}`);
          warnings.add("PNG alpha interpretation varies between OBJ/MTL viewers; confirm transparency in the target application.");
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
        obj.push(`f ${(flipWinding ? corners.reverse() : corners).join(" ")}`);
      }
    }
    vertexOffset += positions.count;
    uvOffset += uvs?.count ?? 0;
    normalOffset += normals?.count ?? 0;
  });
  files["design.obj"] = new TextEncoder().encode(obj.join("\n") + "\n");
  files["design.mtl"] = new TextEncoder().encode(mtl.join("\n") + "\n");
  const bundle = zipSync(files, { level: 6 });
  return { bytes: bundle, warnings: [...warnings] };
}

export async function exportDesign(root: Group, format: DesignExportFormat, baseName: string): Promise<DesignExportResult> {
  const report = inspectExportContent(root);
  const warnings = format === "stl" ? [] : report.unsupported.map((item) => item.message);
  const name = cleanName(baseName.replace(/\.(?:obj\.zip|glb|stl|obj)$/i, ""), "wincyc-design");
  if (format === "obj") {
    const result = await createObjMtl(root);
    return { blob: new Blob([result.bytes], { type: "application/zip" }), filename: `${name}.obj.zip`, warnings: [...new Set([...warnings, ...result.warnings])] };
  }
  if (format === "stl") {
    const binary = new STLExporter().parse(cloneExportContent(root), { binary: true, onlyVisible: true });
    const bytes = new Uint8Array(binary.buffer, binary.byteOffset, binary.byteLength).slice();
    return { blob: new Blob([bytes], { type: "model/stl" }), filename: `${name}.stl`, warnings: [...new Set([...warnings, "STL contains geometry only. It does not preserve colour, finish, texture, object names or editable layers."]) ] };
  }
  const scene = createGlbExportScene(root);
  const bytes = await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: true });
  return { blob: new Blob([bytes], { type: "model/gltf-binary" }), filename: `${name}.glb`, warnings: [...new Set([...warnings, "GLB preserves standard glTF PBR fields; procedural finish shaders and editor-only appearance controls are not baked into this file."]) ] };
}
