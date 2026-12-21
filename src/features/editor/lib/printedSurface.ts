import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, type Intersection, type Object3D } from "three";

// Factory meshes can have reversed winding. A single-sided cast can land on
// the far wall and bury the ink. Reuse the model's accelerated geometry with
// a separate probe so neither the visible finish nor its culling changes.
export function printedSurfaceHeight(model: Object3D, points: [number, number][], startZ: number) {
  const material = new MeshBasicMaterial({ side: DoubleSide });
  const ray = new Raycaster();
  const hits: Intersection[] = [];
  let probe: Mesh | undefined;
  let top = -Infinity;
  model.traverseVisible(node => {
    if (!(node instanceof Mesh)) return;
    probe ??= new Mesh(node.geometry, material);
    probe.geometry = node.geometry;
    probe.matrixWorld.copy(node.matrixWorld);
    probe.raycast = node.raycast;
    for (const [x, y] of points) {
      ray.ray.origin.set(x, y, startZ);
      ray.ray.direction.set(0, 0, -1);
      hits.length = 0;
      probe.raycast(ray, hits);
      for (const hit of hits) top = Math.max(top, hit.point.z);
    }
  });
  material.dispose();
  return Number.isFinite(top) ? top : undefined;
}
