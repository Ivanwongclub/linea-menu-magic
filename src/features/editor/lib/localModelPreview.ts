import { Box3, Group, LoadingManager, Mesh, MeshStandardMaterial, Texture, type BufferGeometry, type Material, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MTLLoader } from "three/examples/jsm/loaders/MTLLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";

export class PreviewFileError extends Error {
  constructor(readonly key: string, readonly file?: string) {
    super(key);
  }
}

export interface PreviewModel {
  name: string;
  scene: Object3D;
  bounds: Box3;
}

export const MODEL_FILE_ACCEPT = ".glb,.obj,.mtl,.stl,image/*";

export function selectModelFile(files: File[]): File {
  const models = files.filter((file) => /\.(glb|obj|stl)$/i.test(file.name));
  if (models.length !== 1) throw new PreviewFileError("editor.preview.oneModel");
  const [model] = models;
  const isGlb = /\.glb$/i.test(model.name);
  const isStl = /\.stl$/i.test(model.name);
  const materials = files.filter((file) => /\.mtl$/i.test(file.name));
  if (isGlb && files.length > 1) throw new PreviewFileError("editor.preview.glbOnly");
  if (isStl && files.length > 1) throw new PreviewFileError("editor.preview.stlOnly");
  if (materials.length > 1 || (files.length > 1 && materials.length === 0)) {
    throw new PreviewFileError("editor.preview.oneMaterial");
  }
  if (new Set(files.map((file) => file.name)).size !== files.length) {
    throw new PreviewFileError("editor.preview.loadError");
  }
  return model;
}

export async function loadPreviewModel(files: File[]): Promise<PreviewModel> {
  const model = selectModelFile(files);
  const isGlb = /\.glb$/i.test(model.name);
  const material = files.find((file) => /\.mtl$/i.test(file.name));
  const manager = new LoadingManager();
  const urls = new Map<File, string>();
  const texturesReady = new Promise<void>((resolve) => { manager.onLoad = resolve; });
  let loadingTextures = false;
  let textureFailed = false;
  let missingFile: string | undefined;
  manager.onError = () => { textureFailed = true; };
  manager.setURLModifier((reference) => {
    loadingTextures = true;
    if (/^(blob:|data:)/i.test(reference)) return reference;
    const name = reference.split(/[\\/]/).pop() ?? reference;
    const resource = files.find((file) => file.name === name || encodeURIComponent(file.name) === name);
    if (!resource) {
      missingFile = name;
      throw new PreviewFileError("editor.preview.missingFile", name);
    }
    const url = urls.get(resource) ?? URL.createObjectURL(resource);
    urls.set(resource, url);
    return url;
  });

  let scene: Object3D | undefined;
  try {
    if (isGlb) {
      const bytes = await model.arrayBuffer();
      if (bytes.byteLength < 12 || new DataView(bytes).getUint32(0, true) !== 0x46546c67) {
        throw new PreviewFileError("editor.preview.loadError");
      }
      const gltf = await new GLTFLoader(manager).parseAsync(bytes, "");
      scene = gltf.scene;
    } else if (/\.stl$/i.test(model.name)) {
      const { STLLoader } = await import("three/examples/jsm/loaders/STLLoader.js");
      const bytes = await model.arrayBuffer();
      const prefix = new TextDecoder().decode(bytes.slice(0, 10));
      const isAscii = /^.{0,4}solid/.test(prefix);
      const hasBinaryLength = bytes.byteLength >= 84 &&
        bytes.byteLength === 84 + new DataView(bytes).getUint32(80, true) * 50;
      if (!isAscii && !hasBinaryLength) throw new PreviewFileError("editor.preview.stlLength");
      const geometry = new STLLoader().parse(bytes);
      scene = new Group();
      const mesh = new Mesh(geometry, new MeshStandardMaterial({ color: "#9a9a9a", roughness: 0.6 }));
      mesh.name = model.name;
      scene.add(mesh);
    } else {
      const loader = new OBJLoader();
      if (material) loader.setMaterials(new MTLLoader(manager).parse(await material.text(), ""));
      scene = loader.parse(await model.text());
      if (loadingTextures) await texturesReady;
    }
    if (missingFile !== undefined) throw new PreviewFileError("editor.preview.missingFile", missingFile);
    if (textureFailed) throw new PreviewFileError("editor.preview.loadError");
    const bounds = new Box3().setFromObject(scene);
    const diagonalSquared = bounds.getSize(bounds.min.clone()).lengthSq();
    let hasMesh = false;
    scene.traverse((object) => { if (object instanceof Mesh) hasMesh = true; });
    if (!hasMesh || diagonalSquared <= 0 || !Number.isFinite(diagonalSquared)) {
      throw new PreviewFileError("editor.preview.noGeometry");
    }
    return { name: model.name, scene, bounds };
  } catch (error) {
    if (scene) disposePreviewScene(scene);
    throw error;
  } finally {
    urls.forEach((url) => URL.revokeObjectURL(url));
  }
}

export function disposePreviewScene(scene: Object3D) {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  const bitmaps = new Set<ImageBitmap>();
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      materials.add(material);
    }
  });
  materials.forEach((material) => {
    for (const value of Object.values(material)) {
      if (value instanceof Texture) textures.add(value);
    }
    material.dispose();
  });
  textures.forEach((texture) => {
    if (texture.image instanceof ImageBitmap) bitmaps.add(texture.image);
    texture.dispose();
  });
  bitmaps.forEach((bitmap) => bitmap.close());
  geometries.forEach((geometry) => geometry.dispose());
}
