import { Group, type Material, type Object3D } from "three";
import type { ShaderPatchOptions } from "./shaderPatch.ts";

export const DESIGN_EXPORT_ROOT_NAME = "wincyc-design-export-content";
export const EXPORT_EXCLUDE_USER_DATA_KEY = "wincycExportExclude";
const MILLIMETRES_TO_METRES = 0.001;

export interface ExportCapabilityReport {
  unsupported: { code: string; message: string; objectName?: string; materialName?: string }[];
  excludedObjects: string[];
  meshCount: number;
}

function materialsOf(object: Object3D): Material[] {
  const material = (object as Object3D & { material?: Material | Material[] }).material;
  return material ? (Array.isArray(material) ? material : [material]) : [];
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
    if (object.userData[EXPORT_EXCLUDE_USER_DATA_KEY]) {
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
        if (patch?.brush) add("procedural-brushing", "Procedural brushing is not exported by the stock GLB material serializer.", object.name, material.name);
        if (patch?.twoTone) add("procedural-oxidation", "Two-tone oxidation is not exported by the stock GLB material serializer.", object.name, material.name);
        if (patch?.zones?.length) add("material-zones", "Shader-based material zones are not exported by the stock GLB material serializer.", object.name, material.name);
        if (patch?.gradient) add("shader-gradient", "Shader-based gradients are not exported by the stock GLB material serializer.", object.name, material.name);
      }
    }
    for (const child of object.children) inspect(child);
  };
  inspect(root);

  return { unsupported, excludedObjects, meshCount };
}

/** Clone only the explicitly tagged design-content root and convert its mm coordinates to glTF metres. */
export function createGlbExportScene(root: Group): Group {
  const clone = root.clone(true);
  clone.name = DESIGN_EXPORT_ROOT_NAME;
  clone.scale.multiplyScalar(MILLIMETRES_TO_METRES);

  const excluded: Object3D[] = [];
  clone.traverse((object) => {
    if (object !== clone && object.userData[EXPORT_EXCLUDE_USER_DATA_KEY]) excluded.push(object);
  });
  for (const object of excluded) object.removeFromParent();
  clone.updateMatrixWorld(true);
  return clone;
}
