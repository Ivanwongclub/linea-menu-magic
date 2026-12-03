import { Box3, LoadingManager, Mesh, Texture, type BufferGeometry, type Material, type Object3D } from "three";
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

export async function loadPreviewModel(files: File[]): Promise<PreviewModel> {
  const models = files.filter((file) => /\.(glb|obj)$/i.test(file.name));
  if (models.length !== 1) throw new PreviewFileError("editor.preview.oneModel");
  const [model] = models;
  const isGlb = /\.glb$/i.test(model.name);
  const materials = files.filter((file) => /\.mtl$/i.test(file.name));
  if (isGlb && files.length > 1) throw new PreviewFileError("editor.preview.glbOnly");
  if (materials.length > 1 || (files.length > 1 && materials.length === 0)) {
    throw new PreviewFileError("editor.preview.oneMaterial");
  }

  const manager = new LoadingManager();
  const urls = new Map<File, string>();
  const texturesReady = new Promise<void>((resolve) => { manager.onLoad = resolve; });
  let loadingTextures = false;
  let textureFailed = false;
  manager.onError = () => { textureFailed = true; };
  manager.setURLModifier((reference) => {
    loadingTextures = true;
    if (/^(blob:|data:)/i.test(reference)) return reference;
    const name = reference.split(/[\\/]/).pop() ?? reference;
    const resource = files.find((file) => file.name === name || encodeURIComponent(file.name) === name);
    if (!resource) throw new PreviewFileError("editor.preview.missingFile", name);
    const url = urls.get(resource) ?? URL.createObjectURL(resource);
    urls.set(resource, url);
    return url;
  });

  let scene: Object3D | undefined;
  try {
    if (isGlb) {
      const gltf = await new GLTFLoader(manager).parseAsync(await model.arrayBuffer(), "");
      scene = gltf.scene;
    } else {
      const loader = new OBJLoader();
      if (materials[0]) loader.setMaterials(new MTLLoader(manager).parse(await materials[0].text(), ""));
      scene = loader.parse(await model.text());
      if (loadingTextures) await texturesReady;
      if (textureFailed) throw new PreviewFileError("editor.preview.loadError");
    }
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
