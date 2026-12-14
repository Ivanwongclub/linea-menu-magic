import { BufferAttribute, BufferGeometry, InterleavedBufferAttribute, Mesh, type Material } from "three";
import { defaultPartName } from "./partNames.ts";

export interface PartIdentity {
  index: number;
  sourceIndex: number;
  region?: string;
}

export interface ModelPart extends PartIdentity {
  mesh: Mesh;
  firstFace: number;
  sourceFaces?: number[];
}

export function matchesPart(part: PartIdentity, indices: ReadonlySet<number>) {
  return indices.has(part.index) || indices.has(part.sourceIndex);
}

export function expandPartIndices(indices: number[], parts: readonly PartIdentity[]) {
  const selected = new Set(indices);
  // A legacy index can still refer to an entire source mesh. Expand it when
  // editing one of its children, while retaining any unrelated saved indices.
  for (const part of parts) {
    if (selected.has(part.sourceIndex)) selected.add(part.index);
  }
  for (const part of parts) {
    if (part.index !== part.sourceIndex) selected.delete(part.sourceIndex);
  }
  return selected;
}

export function sourceFace(part: ModelPart, localFace: number) {
  return part.firstFace + (part.sourceFaces?.[localFace] ?? localFace);
}

interface BucketVertex {
  x: number;
  y: number;
  z: number;
  face: number;
}

/** Weld only for connectivity. The rendered positions and attributes stay as authored. */
function stlComponents(geometry: BufferGeometry) {
  const position = geometry.getAttribute("position");
  const count = position.count / 3;
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const tolerance = Math.max(max.x - min.x, max.y - min.y, max.z - min.z) * 1e-6;
  if (!(tolerance > 0) || !Number.isFinite(tolerance)) return [];
  const limit = tolerance ** 2;
  const parents = Int32Array.from({ length: count }, (_, i) => i);
  const depth = new Uint8Array(count);
  function root(face: number) {
    while (parents[face] !== face) {
      parents[face] = parents[parents[face]];
      face = parents[face];
    }
    return face;
  }
  function connect(a: number, b: number) {
    const ra = root(a);
    const rb = root(b);
    if (ra === rb) return;
    if (depth[ra] < depth[rb]) parents[ra] = rb;
    else {
      parents[rb] = ra;
      if (depth[ra] === depth[rb]) depth[ra]++;
    }
  }

  const exact = new Map<string, number>();
  const buckets = new Map<string, BucketVertex[]>();
  for (let vertex = 0; vertex < position.count; vertex++) {
    const x = position.getX(vertex), y = position.getY(vertex), z = position.getZ(vertex);
    const face = Math.floor(vertex / 3);
    const key = `${x},${y},${z}`;
    const same = exact.get(key);
    if (same !== undefined) {
      connect(face, same);
      continue;
    }
    exact.set(key, face);
    const ix = Math.floor((x - min.x) / tolerance);
    const iy = Math.floor((y - min.y) / tolerance);
    const iz = Math.floor((z - min.z) / tolerance);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          for (const vertex of buckets.get(`${ix + dx},${iy + dy},${iz + dz}`) ?? []) {
            if ((x - vertex.x) ** 2 + (y - vertex.y) ** 2 + (z - vertex.z) ** 2 <= limit) {
              connect(face, vertex.face);
            }
          }
        }
      }
    }
    const cell = `${ix},${iy},${iz}`;
    const point = { x, y, z, face };
    const bucket = buckets.get(cell);
    if (bucket) bucket.push(point);
    else buckets.set(cell, [point]);
  }

  const components = new Map<number, number[]>();
  for (let face = 0; face < count; face++) {
    const id = root(face);
    const faces = components.get(id);
    if (faces) faces.push(face);
    else components.set(id, [face]);
  }
  return [...components.values()];
}

function materialRegions(mesh: Mesh, faceCount: number) {
  const { geometry, material } = mesh;
  if (!Array.isArray(material) || material.length < 2) return [];
  const assignments = new Int32Array(faceCount).fill(-1);
  for (const { start, count, materialIndex = 0 } of geometry.groups) {
    if (start < 0 || start % 3 || count < 0 || count % 3 || start + count > faceCount * 3 || !material[materialIndex]) return [];
    for (let vertex = start; vertex < start + count; vertex += 3) {
      const face = vertex / 3;
      if (assignments[face] !== -1) return [];
      assignments[face] = materialIndex;
    }
  }
  if (assignments.includes(-1)) return [];

  const regions = new Map<Material, { faces: number[]; material: Material; label: string }>();
  assignments.forEach((index, face) => {
    const surface = material[index];
    const region = regions.get(surface);
    if (region) region.faces.push(face);
    else regions.set(surface, { faces: [face], material: surface, label: surface.name || `Material ${index + 1}` });
  });
  return [...regions.values()];
}

/** Copy whole triangles, preserving normals, UVs, vertex colours and normalized integer attributes. */
function geometryForFaces(source: BufferGeometry, faces: number[]) {
  const geometry = new BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const interleaved = attribute instanceof InterleavedBufferAttribute;
    const array = interleaved ? attribute.data.array : attribute.array;
    const stride = interleaved ? attribute.data.stride : attribute.itemSize;
    const offset = interleaved ? attribute.offset : 0;
    const size = attribute.itemSize;
    const ArrayType = array.constructor as { new(length: number): typeof array };
    const values = new ArrayType(faces.length * 3 * size);
    let cursor = 0;
    for (const face of faces) {
      for (let vertex = face * 3; vertex < face * 3 + 3; vertex++) {
        const start = vertex * stride + offset;
        values.set(array.subarray(start, start + size), cursor);
        cursor += size;
      }
    }
    const copied = new BufferAttribute(values, size, attribute.normalized);
    if (attribute instanceof BufferAttribute) copied.gpuType = attribute.gpuType;
    geometry.setAttribute(name, copied);
  }
  return geometry;
}

/** Source meshes must already be non-indexed, in the editor's original mesh order. */
export function detectModelParts(meshes: Mesh[], detection: "stl" | "materials" | null) {
  const parts: ModelPart[] = [];
  let firstFace = 0;
  // Reserve all original IDs, including split parents, for saved recipes.
  let nextIndex = meshes.length;
  meshes.forEach((mesh, sourceIndex) => {
    const faceCount = Math.floor(mesh.geometry.getAttribute("position").count / 3);
    const regions = detection === "stl"
      ? stlComponents(mesh.geometry).map((faces, index) => ({ faces, material: mesh.material, label: `Piece ${index + 1}` }))
      : detection === "materials" ? materialRegions(mesh, faceCount) : [];
    if (regions.length > 1) {
      for (const { faces, material, label } of regions) {
        const child = new Mesh(mesh.geometry, mesh.material).copy(mesh, false);
        child.geometry = geometryForFaces(mesh.geometry, faces);
        child.material = material;
        child.name = `${mesh.name || defaultPartName(sourceIndex)} · ${label}`;
        parts.push({ mesh: child, index: nextIndex++, sourceIndex, firstFace, sourceFaces: faces, region: label });
      }
    } else {
      // GLTFLoader already exposes most GLB primitives as individual meshes.
      // Name those regions without changing their saved IDs or merging them.
      if (detection === "materials" && !Array.isArray(mesh.material) && mesh.material.name) {
        const partName = mesh.name || defaultPartName(sourceIndex);
        const materialName = mesh.material.name;
        if (partName !== materialName && !partName.endsWith(` · ${materialName}`)) {
          mesh.name = `${partName} · ${materialName}`;
        }
      }
      parts.push({ mesh, index: sourceIndex, sourceIndex, firstFace });
    }
    firstFace += faceCount;
  });
  return parts;
}
