import { Box2, BufferAttribute, Vector2, Vector3, type BufferGeometry, type Matrix4 } from "three";

export interface MaterialSurface {
  geometry: BufferGeometry;
  halfSizeMm: Vector2;
  centreMm: Vector2;
}

// The caller supplies the mesh-to-product matrix after existing editor
// preparation, scale and centring. An entire front planar part is required.
export function prepareMaterialSurface(
  source: BufferGeometry,
  meshToProductMm: Matrix4,
  frontZ: number,
): MaterialSurface | null {
  const positions = source.getAttribute("position");
  const normals = source.getAttribute("normal");
  if (!positions || !normals || !Number.isFinite(frontZ) || positions.count < 3 || normals.count !== positions.count) return null;
  const frame = new Float32Array(positions.count * 2);
  const bounds = new Box2();
  const point = new Vector3();
  const normal = new Vector3();
  // Inverse transpose also supports scaled source submeshes.
  const normalTransform = meshToProductMm.clone().invert().transpose();
  const xy = new Vector2();
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i).applyMatrix4(meshToProductMm);
    normal.fromBufferAttribute(normals, i).transformDirection(normalTransform);
    if (!Number.isFinite(point.x + point.y + point.z) || Math.abs(point.z - frontZ) > 0.001 || !(normal.z >= 0.9999)) return null;
    frame[i * 2] = point.x;
    frame[i * 2 + 1] = point.y;
    bounds.expandByPoint(xy.set(point.x, point.y));
  }
  const halfSizeMm = bounds.getSize(new Vector2()).multiplyScalar(0.5);
  if (halfSizeMm.x < 0.005 || halfSizeMm.y < 0.005) return null;
  const geometry = source.clone();
  geometry.setAttribute("g1SurfaceMm", new BufferAttribute(frame, 2));
  return { geometry, halfSizeMm, centreMm: bounds.getCenter(new Vector2()) };
}
