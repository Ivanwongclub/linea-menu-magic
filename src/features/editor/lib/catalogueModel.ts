import { Group, Loader, Mesh, SkinnedMesh } from "three";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { fetchLocalProductModel, localProductModelRequestUrl } from "../../../lib/productModelEndpoint";
import { disposePreviewScene, loadPreviewModel, PreviewFileError, selectModelFile } from "./localModelPreview";

const BUNDLE_SUFFIX = ".obj.zip";

function modelExtension(path: string) {
  const filename = path.split(/[?#]/, 1)[0].toLowerCase();
  if (filename.endsWith(BUNDLE_SUFFIX)) return BUNDLE_SUFFIX;
  if (filename.endsWith(".glb")) return ".glb";
  if (filename.endsWith(".stl")) return ".stl";
  return ".obj";
}

export function hasSourceMaterials(path: string) {
  const extension = modelExtension(path);
  return extension === ".glb" || extension === BUNDLE_SUFFIX;
}

export function modelUnitLabel(path: string | null) {
  return modelFormat(path ?? "").toUpperCase();
}

export type ModelFormat = "stl" | "glb" | "obj";

export function modelFormat(path: string): ModelFormat {
  const extension = modelExtension(path);
  return extension === ".glb" ? "glb" : extension === ".stl" ? "stl" : "obj";
}

export function formatLabel(format: ModelFormat, path: string) {
  return format === "obj" && hasSourceMaterials(path) ? "OBJ + MTL" : format.toUpperCase();
}

/** Uploaded models enter the editor as a flat, ordered list of static mesh parts. */
function flattenGlb(scene: Group): Group {
  const root = new Group();
  scene.updateWorldMatrix(true, true);
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    if (object instanceof SkinnedMesh || object.morphTargetInfluences?.length) {
      throw new PreviewFileError("admin.model.import.staticGeometry");
    }
    const part = new Mesh(object.geometry, object.material);
    part.name = object.name;
    part.matrix.copy(object.matrixWorld);
    part.matrixAutoUpdate = false;
    root.add(part);
  });
  return root;
}

async function parseCatalogueFiles(files: File[], model: File): Promise<Group> {
  if (files.length === 1 && modelExtension(model.name) === ".obj") {
    return new OBJLoader().parse(await model.text());
  }
  const { scene } = await loadPreviewModel(files);
  if (modelExtension(model.name) !== ".glb") return scene as Group;
  try {
    return flattenGlb(scene as Group);
  } catch (error) {
    disposePreviewScene(scene);
    throw error;
  }
}

export async function prepareCatalogueUpload(files: File[]) {
  const model = selectModelFile(files);
  const scene = await parseCatalogueFiles(files, model);
  try {
    if (files.length === 1) {
      const extension = modelExtension(model.name);
      const contentType = extension === ".glb" ? "model/gltf-binary" : extension === ".stl" ? "model/stl" : "model/obj";
      return { scene, file: model, extension, contentType };
    }
    // One storage object keeps the OBJ, MTL and textures together on replace, delete and version hashing.
    const { zipSync } = await import("fflate");
    const entries = await Promise.all(files.map(async (file) => [file.name, new Uint8Array(await file.arrayBuffer())] as const));
    const archive = zipSync(Object.fromEntries(entries), { level: 0 });
    return {
      scene,
      file: new Blob([new Uint8Array(archive)], { type: "application/zip" }),
      extension: BUNDLE_SUFFIX,
      contentType: "application/zip",
    };
  } catch (error) {
    disposePreviewScene(scene);
    throw error;
  }
}

export async function parseStoredCatalogueModel(data: Blob, path: string): Promise<Group> {
  const extension = modelExtension(path);
  if (extension === ".obj") return new OBJLoader().parse(await data.text());
  if (extension !== BUNDLE_SUFFIX) {
    const file = new File([data], `model${extension}`);
    return parseCatalogueFiles([file], file);
  }
  const { unzipSync } = await import("fflate");
  const bytes = new Uint8Array(await data.arrayBuffer());
  // Catalogue bundles are written without compression. Limit extraction to their stored entries.
  const entries = unzipSync(bytes, { filter: ({ compression, originalSize }) => compression === 0 && originalSize <= bytes.length });
  const files = Object.entries(entries).map(([name, contents]) => new File([new Uint8Array(contents)], name));
  return parseCatalogueFiles(files, selectModelFile(files));
}

export async function loadCatalogueModel(url: string, signal?: AbortSignal): Promise<Group> {
  const requestUrl = import.meta.env?.DEV
    ? localProductModelRequestUrl(url, import.meta.env.VITE_SUPABASE_URL)
    : url;
  if (requestUrl !== url) {
    return parseStoredCatalogueModel(await fetchLocalProductModel(requestUrl, signal), url);
  }
  const response = await fetch(requestUrl, { signal });
  if (!response.ok) throw new Error(`Couldn't load the model (${response.status})`);
  return parseStoredCatalogueModel(await response.blob(), url);
}

export class CatalogueModelLoader extends Loader<Group> {
  load(url: string, onLoad: (group: Group) => void, _onProgress?: (event: ProgressEvent) => void, onError?: (error: unknown) => void) {
    void loadCatalogueModel(url).then(onLoad, onError);
  }
}
