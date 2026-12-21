import { Box3, type Mesh } from "three";

// A preview group is a set of source indices. Only split at an empty band
// across the entire model. Small clearances (pins, clips) stay with the body.
export function componentGroups(meshes: Mesh[]) {
  const bounds = new Box3();
  const boxes = meshes.map(({ geometry }) => {
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    bounds.union(geometry.boundingBox!);
    return geometry.boundingBox!;
  });
  let best: number[][] = [];
  for (const axis of ["y", "x"] as const) {
    const span = bounds.max[axis] - bounds.min[axis];
    if (!(span > 0)) continue;
    const order = boxes.map((_, i) => i).sort((a,b) => boxes[a].min[axis] - boxes[b].min[axis]);
    const bands: number[][] = [];
    let end = -Infinity;
    for (const index of order) {
      const box = boxes[index];
      if (box.min[axis] - end > span * 0.06) bands.push([]);
      bands[bands.length-1].push(index);
      end = Math.max(end, box.max[axis]);
    }
    if (bands.length > best.length) best = axis === "y" ? bands.reverse() : bands;
  }
  return best.length > 1 ? best.map(indices => indices.sort((a,b) => a-b)) : [];
}
