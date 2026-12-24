import type { StructureGroup } from "./structureLayout";
import { Box3, Vector3, type Mesh } from "three";

// Geometry suggests a shape, never a gemstone material. Work in the
// catalogue's shared local frame. Avoid per-vertex allocations.
export function detailParts(meshes: readonly Mesh[], layout?: StructureGroup[] | null) {
  const bounds = new Box3(), size = new Vector3();
  const boxes = meshes.map(({geometry}) => {
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    bounds.union(box);
    return box;
  });
  const limit = Math.max(...bounds.getSize(size).toArray()) * 0.18;
  const small = new Set<number>(), faceted = new Set<number>();
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  boxes.forEach((box, i) => {
    const [depth, width, length] = box.getSize(size).toArray().sort((x,y) => x-y);
    if (!length || length > limit) return;
    small.add(i);
    if (width < length * .55 || depth < length * .12 || meshes[i].userData.pointLayer) return;
    const g = meshes[i].geometry, p = g.getAttribute("position");
    const count = g.index?.count ?? p.count;
    const directions = new Set<number>();
    const vertex = (j:number) => g.index ? g.index.getX(j) : j;
    for (let j=0; j+2<count && directions.size<6; j+=3) {
      a.fromBufferAttribute(p,vertex(j));
      b.fromBufferAttribute(p,vertex(j+1)).sub(a);
      c.fromBufferAttribute(p,vertex(j+2)).sub(a);
      b.cross(c);
      if (!b.lengthSq()) continue;
      b.normalize();
      directions.add(Math.round(b.x*4)*100 + Math.round(b.y*4)*10 + Math.round(b.z*4));
    }
    if (directions.size>=6) faceted.add(i);
  });
  const gem = new Set<number>();
  for (const group of layout ?? []) {
    if (!group.partType) continue;
    for (const i of group.indices) {
      faceted.delete(i);
      if (group.partType==="gem") gem.add(i);
    }
  }
  return {small, faceted, gem};
}
