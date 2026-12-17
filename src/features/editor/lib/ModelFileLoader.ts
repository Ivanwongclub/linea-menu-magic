import { reportLoad } from "./artworkLoading.ts";
import { FileLoader, Group, Loader, Mesh, MeshPhongMaterial, SkinnedMesh, type LoadingManager, type Material } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { MTLLoader } from "three/examples/jsm/loaders/MTLLoader.js";
import { modelFormatFromName, type ModelFormat } from "./modelFormat.ts";
import { parseObjSurfaceParts } from "./objSurfaceParts.ts";
import { materialLibraries, rewriteMaterialTextures } from "./modelMaterials.ts";
import { localProductModelRequestUrl } from "../../../lib/productModelEndpoint.ts";

/** STL is one mesh with no `o`/`g` groups — the Parts list will show a single row. */
export function groupFromModelData(data: string | ArrayBuffer, format: Exclude<ModelFormat, "glb">, materialText = ""): Group {
  if (format === "stl") {
    const geometry = new STLLoader().parse(data as ArrayBuffer);
    const alpha = (geometry as typeof geometry & { alpha?: number }).alpha ?? 1;
    const mesh = new Mesh(geometry, new MeshPhongMaterial({ vertexColors: !!geometry.getAttribute("color"), opacity: alpha, transparent: alpha < 1 }));
    mesh.name = "STL";
    const group = new Group();
    group.name = "STL";
    group.add(mesh);
    validateModelSurfaces(group);
    return group;
  }
  const group = parseObjSurfaceParts(data as string, materialText ? new MTLLoader().parse(materialText, "") : undefined);
  validateModelSurfaces(group);
  return group;
}

/**
 * GLB positions stay in glTF metres; EditorModel applies its local 1000 mm/unit scale.
 * Local unsaved imports can merge sibling primitives from one glTF mesh node to avoid
 * treating exporter-generated primitive fragments as thousands of user-editable parts.
 */
export async function groupFromGlbData(data: ArrayBuffer, options: { coalescePrimitiveMeshes?: boolean } = {}): Promise<Group> {
  const gltf = await new GLTFLoader().parseAsync(data, "");
  const source = gltf.scene;
  source.updateWorldMatrix(true, true);
  const group = new Group();
  group.name = "GLB";
  group.userData.hasSourceMaterials = true;

  const coalesced = new Set<Mesh>();
  if (options.coalescePrimitiveMeshes) {
    source.traverse((node) => {
      const primitives = node.children;
      if (node === source || primitives.length < 2 || !primitives.every(
        (child): child is Mesh & { material: Material } => child instanceof Mesh && !Array.isArray(child.material),
      )) return;
      const first = primitives[0];
      if (
        primitives.some((mesh) =>
          mesh instanceof SkinnedMesh ||
          mesh.morphTargetInfluences?.length ||
          mesh.visible !== first.visible ||
          mesh.renderOrder !== first.renderOrder ||
          mesh.castShadow !== first.castShadow ||
          mesh.receiveShadow !== first.receiveShadow ||
          Object.values(mesh.geometry.morphAttributes).some((attributes) => attributes.length > 0) ||
          JSON.stringify(mesh.userData) !== JSON.stringify(first.userData) ||
          Object.keys(mesh.geometry.attributes).sort().join("\0") !== Object.keys(first.geometry.attributes).sort().join("\0")
        )
      ) return;

      const geometries = primitives.map((mesh) => {
        let geometry = mesh.geometry.clone();
        geometry.applyMatrix4(mesh.matrix);
        if (geometry.index) {
          const nonIndexed = geometry.toNonIndexed();
          geometry.dispose();
          geometry = nonIndexed;
        }
        geometry.clearGroups();
        return geometry;
      });
      const vertexCounts = geometries.map((geometry) => geometry.getAttribute("position").count);
      const merged = mergeGeometries(geometries, false);
      geometries.forEach((geometry) => geometry.dispose());
      if (!merged) return;

      // Deduplicate by material object identity while building one draw group per source primitive.
      const uniqueMaterials: Material[] = [];
      const materialIndex = new Map<Material, number>();
      let vertexStart = 0;
      primitives.forEach((primitive, primitiveIndex) => {
        let index = materialIndex.get(primitive.material);
        if (index === undefined) {
          index = uniqueMaterials.length;
          materialIndex.set(primitive.material, index);
          uniqueMaterials.push(primitive.material);
        }
        const vertexCount = vertexCounts[primitiveIndex];
        merged.addGroup(vertexStart, vertexCount, index);
        vertexStart += vertexCount;
      });
      if (uniqueMaterials.length === 1) merged.clearGroups();

      const combined = new Mesh(merged, uniqueMaterials.length > 1 ? uniqueMaterials : uniqueMaterials[0]);
      combined.name = node.name || first.name || "GLB mesh";
      combined.matrix.copy(node.matrixWorld);
      combined.matrixAutoUpdate = false;
      combined.visible = first.visible;
      combined.renderOrder = first.renderOrder;
      combined.castShadow = first.castShadow;
      combined.receiveShadow = first.receiveShadow;
      combined.userData = { ...node.userData, ...first.userData, glbPrimitiveCount: primitives.length };
      group.add(combined);
      primitives.forEach((mesh) => coalesced.add(mesh));
    });
  }

  source.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    if (coalesced.has(object)) return;
    if (object instanceof SkinnedMesh || object.morphTargetInfluences?.length) {
      throw new Error("Animated GLB geometry is not supported in the static Editor preview.");
    }
    const mesh = new Mesh(object.geometry, object.material);
    mesh.name = object.name || "GLB mesh";
    mesh.matrix.copy(object.matrixWorld);
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  });
  validateModelSurfaces(group);
  return group;
}

/**
 * `useLoader` entry for catalogue OBJ and client GLB/STL. `formatHint` is required
 * for blob: URLs, which have no extension.
 */
export class ModelFileLoader extends Loader<Group> {
  formatHint: ModelFormat | null = null;
  /** Empty string intentionally disables network sidecar lookup for local files. */
  materialTextHint: string | null = null;
  /** Preserve the legacy catalogue topology; only ephemeral local imports opt in. */
  coalesceGlbPrimitiveMeshes = false;

  constructor(manager?: LoadingManager) {
    super(manager);
  }

  load(
    url: string,
    onLoad: (group: Group) => void,
    onProgress?: (event: ProgressEvent) => void,
    onError?: (err: unknown) => void,
  ) {
    if (url.startsWith("display:")) {
      const key=url.slice(8);
      reportLoad(key,0);
      void import("./displayProduct").then(m => m.displayGroup(key,undefined,undefined,n=>reportLoad(key,n))).then(onLoad,onError).finally(()=>reportLoad(key));
      return;
    }
    if (import.meta.env?.DEV && localProductModelRequestUrl(url, import.meta.env.VITE_SUPABASE_URL) !== url) {
      void import("./catalogueModel").then(({ loadCatalogueModel }) => loadCatalogueModel(url)).then(onLoad, onError);
      return;
    }
    if (/\.(?:glb|obj\.zip)(?:$|[?#])/i.test(url) && !url.startsWith("blob:")) {
      void import("./catalogueModel").then(({ loadCatalogueModel }) => loadCatalogueModel(url)).then(onLoad, onError);
      return;
    }
    const format = modelFormatFromName(url) ?? this.formatHint ?? "obj";
    const materialTextHint = url.startsWith("blob:") ? this.materialTextHint : null;
    const fileLoader = new FileLoader(this.manager);
    fileLoader.setPath(this.path);
    fileLoader.setRequestHeader(this.requestHeader);
    fileLoader.setWithCredentials(this.withCredentials);
    fileLoader.setResponseType(format === "obj" ? "text" : "arraybuffer");
    fileLoader.load(
      url,
      async (data) => {
        try {
          let materialText = materialTextHint ?? "";
          const warnings: string[] = [];
          if (format === "obj" && materialTextHint === null) {
            const texts = await Promise.all(materialLibraries(data as string).map(async (library) => {
              try {
                const materialUrl = new URL(library.replace(/\\/g, "/"), new URL(url, this.path || globalThis.location?.href)).href;
                const response = await fetch(materialUrl, { headers: this.requestHeader, credentials: this.withCredentials ? "include" : "same-origin" });
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return rewriteMaterialTextures(await response.text(), (name) => new URL(name.replace(/\\/g, "/"), materialUrl).href);
              } catch {
                warnings.push(`Missing MTL: ${library}`);
                return "";
              }
            }));
            materialText = texts.join("\n");
          }
          const group = format === "glb"
            ? await groupFromGlbData(data as ArrayBuffer, { coalescePrimitiveMeshes: this.coalesceGlbPrimitiveMeshes })
            : groupFromModelData(data as string | ArrayBuffer, format, materialText);
          group.userData.materialWarnings = warnings;
          onLoad(group);
        } catch (err) {
          onError?.(err);
        }
      },
      onProgress,
      onError,
    );
  }
}

/** Reject empty, non-finite or wholly degenerate meshes before replacing a usable model. */
export function validateModelSurfaces(group: Group) {
  let hasSurface = false;
  group.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh) return;
    const positions = mesh.geometry.getAttribute("position");
    if (!positions || positions.count === 0) return;
    const index = mesh.geometry.getIndex();
    const count = index?.count ?? positions.count;
    if (positions.itemSize !== 3 || count % 3 !== 0) throw new Error("Invalid surface geometry");
    for (let i = 0; i < positions.count; i++) {
      if (!Number.isFinite(positions.getX(i)) || !Number.isFinite(positions.getY(i)) || !Number.isFinite(positions.getZ(i))) {
        throw new Error("Invalid surface coordinates");
      }
    }
    for (let i = 0; i < count; i += 3) {
      const vertices = index ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)] : [i, i + 1, i + 2];
      if (vertices.some((vertex) => !Number.isInteger(vertex) || vertex < 0 || vertex >= positions.count)) {
        throw new Error("Invalid surface indices");
      }
      if (hasSurface) {
        if (!index) break;
        continue;
      }
      const [a, b, c] = vertices;
      const abX = positions.getX(b) - positions.getX(a);
      const abY = positions.getY(b) - positions.getY(a);
      const abZ = positions.getZ(b) - positions.getZ(a);
      const acX = positions.getX(c) - positions.getX(a);
      const acY = positions.getY(c) - positions.getY(a);
      const acZ = positions.getZ(c) - positions.getZ(a);
      hasSurface = abY * acZ - abZ * acY !== 0 || abZ * acX - abX * acZ !== 0 || abX * acY - abY * acX !== 0;
    }
  });
  if (!hasSurface) throw new Error("Model has no surface faces");
}
