import { MTLLoader } from "three/examples/jsm/loaders/MTLLoader.js";
import { materialLibraries, TEXTURE_RECORD } from "./modelMaterials.ts";
import { sha256Hex } from "./versionSnapshot.ts";

export interface ModelDependencyFingerprint {
  storage_path: string;
  sha256: string;
}

export interface ModelAssetFingerprint {
  sha256: string | null;
  dependencies: ModelDependencyFingerprint[];
}

type DownloadAsset = (storagePath: string) => Promise<Blob>;

function resolveRelativePath(root: string, from: string, reference: string): string {
  const clean = reference.replace(/\\/g, "/").replace(/^['"]|['"]$/g, "");
  if (!clean || clean.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(clean)) throw new Error(`Unsupported model dependency path: ${reference}`);
  const parts = from ? from.split("/").slice(0, -1) : [];
  for (const segment of clean.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (parts.length <= root.split("/").filter(Boolean).length) throw new Error(`Model dependency escapes its asset folder: ${reference}`);
      parts.pop();
    } else {
      parts.push(segment);
    }
  }
  const path = parts.join("/");
  if (root && path !== root && !path.startsWith(`${root}/`)) throw new Error(`Model dependency escapes its asset folder: ${reference}`);
  return path;
}

/**
 * Fingerprint the stored model object and every external resource that OBJ/MTL
 * asks the catalogue loader to fetch. GLB, STL and OBJ ZIP are self-contained
 * storage objects, so their main-object digest covers their source payload.
 */
export async function fingerprintStoredModel(storagePath: string | null, download: DownloadAsset): Promise<ModelAssetFingerprint> {
  if (!storagePath) return { sha256: null, dependencies: [] };
  const model = await download(storagePath);
  const sha256 = await sha256Hex(await model.arrayBuffer());
  if (/\.(?:glb|stl|obj\.zip)$/i.test(storagePath) || !/\.obj$/i.test(storagePath)) return { sha256, dependencies: [] };

  const root = storagePath.includes("/") ? storagePath.slice(0, storagePath.lastIndexOf("/")) : "";
  const dependencies = new Map<string, { sha256: string; text?: string }>();
  const fetchDependency = async (path: string): Promise<Blob> => {
    if (!dependencies.has(path) && dependencies.size >= 100) throw new Error("The model references more than 100 external resources; it cannot be fingerprinted safely.");
    return download(path);
  };
  const fingerprintDependency = async (path: string) => {
    if (dependencies.has(path)) return;
    const blob = await fetchDependency(path);
    dependencies.set(path, { sha256: await sha256Hex(await blob.arrayBuffer()) });
  };
  const readMaterialLibrary = async (path: string): Promise<string> => {
    const prior = dependencies.get(path);
    if (prior?.text !== undefined) return prior.text;
    const blob = await fetchDependency(path);
    const [hash, text] = await Promise.all([sha256Hex(await blob.arrayBuffer()), blob.text()]);
    dependencies.set(path, { sha256: hash, text });
    return text;
  };

  const libraries = materialLibraries(await model.text());
  const loader = new MTLLoader();
  const textureParser = loader.parse("", "");
  for (const library of libraries) {
    const materialPath = resolveRelativePath(root, storagePath, library);
    const text = await readMaterialLibrary(materialPath);
    for (const line of text.replace(/\\\r?\n/g, "").split(/\r?\n/)) {
      const match = line.match(TEXTURE_RECORD);
      if (!match) continue;
      const texture = textureParser.getTextureParams(match[2], {}).url.replace(/^['"]|['"]$/g, "");
      if (!texture) continue;
      const texturePath = resolveRelativePath(root, materialPath, texture);
      await fingerprintDependency(texturePath);
    }
  }

  return {
    sha256,
    dependencies: [...dependencies].map(([path, value]) => ({ storage_path: path, sha256: value.sha256 })).sort((a, b) => a.storage_path.localeCompare(b.storage_path)),
  };
}
