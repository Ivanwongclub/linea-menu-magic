import {
  BufferAttribute,
  Vector3,
  LoadingManager,
  type BufferGeometry,
  type Group,
  type Material,
  type Mesh,
  type Texture,
} from "three";
import { checkpoint, type ExportJob } from "./exportJob.ts";
import type { DesignExportResult } from "./exportScene.ts";
import { atlasSize } from "./exportAtlas.ts";

export type ProReview = { result: DesignExportResult; scene: Group; source: Group };

// Unindexed positions, normals and UVs use 32 bytes per vertex. The compressed
// atlas is content-dependent, so the range is guidance, never a download limit.
export function proSizeRange(triangles: number) {
  const pixels = atlasSize(triangles) ** 2;
  return [Math.floor((96 * triangles + pixels * 0.25) / 1e6), Math.ceil((96 * triangles + pixels * 3) / 1e6)];
}

// Pro bakes independent triangle islands. The default WebGL derivative
// frame skews the brush direction on narrow UV triangles. Reconstruct the
// same orthogonal UV basis as the baker, on decoded geometry only.
export function restoreAtlasTangents(g: BufferGeometry) {
  const batches = tangentBatches(g);
  while (!batches.next().done) {
    /* synchronous callers */
  }
}

function* tangentBatches(g: BufferGeometry) {
  const { position: p, normal, uv, tangent } = g.attributes;
  if (tangent || g.index || !p || !normal || !uv || p.count % 3) return;
  const result = new BufferAttribute(new Int16Array(4 * p.count), 4, true);
  const a = new Vector3(),
    e1 = new Vector3(),
    e2 = new Vector3();
  const u = new Vector3(),
    v = new Vector3(),
    n = new Vector3(),
    t = new Vector3(),
    b = new Vector3();
  for (let i = 0; i < p.count; i += 3) {
    if (i && i % 750000 === 0) yield;
    a.fromBufferAttribute(p, i);
    e1.fromBufferAttribute(p, i + 1).sub(a);
    e2.fromBufferAttribute(p, i + 2).sub(a);
    const du = uv.getX(i + 1) - uv.getX(i),
      dv = uv.getY(i + 1) - uv.getY(i);
    const su = uv.getX(i + 2) - uv.getX(i),
      sv = uv.getY(i + 2) - uv.getY(i);
    const sign = Math.sign(du * sv - dv * su);
    u.copy(e1).multiplyScalar(sv).addScaledVector(e2, -dv).multiplyScalar(sign);
    v.copy(e2).multiplyScalar(du).addScaledVector(e1, -su).multiplyScalar(sign);
    for (let j = i; j < i + 3; j++) {
      n.fromBufferAttribute(normal, j).normalize();
      t.copy(u).addScaledVector(n, -u.dot(n));
      if (!t.lengthSq()) {
        if (Math.abs(n.x) < 0.8) t.set(1, 0, 0);
        else t.set(0, 1, 0);
        t.addScaledVector(n, -t.dot(n));
      }
      t.normalize();
      result.setXYZW(j, t.x, t.y, t.z, b.crossVectors(n, t).dot(v) < 0 ? -1 : 1);
    }
  }
  g.setAttribute("tangent", result);
}

export async function readProFile(
  result: DesignExportResult,
  source: Group,
  job?: ExportJob,
): Promise<ProReview> {
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  // GLTFLoader can resolve even if an embedded image could not be decoded.
  // Never present a white fallback mesh as a successful material review.
  const loading = new LoadingManager();
  let imageFailed = false;
  loading.onError = () => {
    imageFailed = true;
  };
  const loader = new GLTFLoader(loading);
  const buffer = await result.blob.arrayBuffer();
  job?.signal.throwIfAborted();
  const { scene } = await loader.parseAsync(buffer, "");
  try {
    if (imageFailed) throw new Error("GLB texture decoding failed");
    await checkpoint(job, "review", 98);
    const meshes: Mesh[] = [];
    scene.traverse((node) => {
      if ((node as Mesh).isMesh) meshes.push(node as Mesh);
    });
    let last = performance.now();
    for (const mesh of meshes) {
      const batches = tangentBatches(mesh.geometry);
      while (!batches.next().done) await checkpoint(job, "review", 98);
      if (performance.now() - last > 60) {
        await checkpoint(job, "review", 98);
        last = performance.now();
      }
    }
    scene.scale.multiplyScalar(1000);
    scene.updateMatrixWorld(true);
    await checkpoint(job, "review", 99);
    return { scene, source, result };
  } catch (error) {
    releaseProFile({ scene, source, result });
    throw error;
  }
}

// Dispose only the independently decoded file, never the editor or its materials.
export function releaseProFile({ scene }: ProReview) {
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  scene.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material])
      materials.add(material);
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    material.dispose();
  }
  for (const texture of textures) {
    texture.dispose();
    texture.image?.close?.();
  }
}
