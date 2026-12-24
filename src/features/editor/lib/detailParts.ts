import type { StructureGroup } from "./structureLayout";
import { Box3, Vector3, type Mesh } from "three";

// Only CMS classifications can establish a type. Measure size in the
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
  const small = new Set<number>();
  boxes.forEach((box,i)=>{
    const length=Math.max(...box.getSize(size).toArray());
    if (length>0 && length<=limit) small.add(i);
  });
  const types={gem:new Set<number>(),metal:new Set<number>(),trim:new Set<number>()};
  for (const g of layout??[]) {
    if (g.partType) for (const i of g.indices) types[g.partType].add(i);
  }
  return {small,...types};
}
