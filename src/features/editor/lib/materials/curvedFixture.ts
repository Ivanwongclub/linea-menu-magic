import { CylinderGeometry, Float32BufferAttribute, Vector2, type BufferGeometry } from "three";
import { MATERIAL_PARAMETERS } from "./recipe.ts";

// Cylinder axis follows the editor's vertical Y axis so front and oblique
// views inspect its side wall. Coordinates are circumferential arc length
// and axial millimetres, independent of the world-space axis.
export function cylinderFixture(radius: number, height: number) {
  if (!Number.isFinite(radius) || !Number.isFinite(height) || radius <= 0 || height <= 0) throw new Error("Invalid fixture dimensions");
  const geometry = new CylinderGeometry(radius, radius, height, 256, 1, true);
  const uv = geometry.getAttribute("uv");
  const frame = new Float32Array(uv.count * 2);
  for (let i = 0; i < uv.count; i++) {
    frame[i * 2] = uv.getX(i) * 2 * Math.PI * radius;
    frame[i * 2 + 1] = (uv.getY(i) - 0.5) * height;
  }
  geometry.setAttribute("g1SurfaceMm", new Float32BufferAttribute(frame, 2));
  geometry.setAttribute("g1ProductMm", geometry.getAttribute("position").clone());
  geometry.setAttribute("g1ProductNormal", geometry.getAttribute("normal").clone());
  return { geometry, halfSizeMm: new Vector2(Math.PI * radius, height / 2), centreMm: new Vector2(Math.PI * radius, 0) };
}

export function periodicPitch(radius: number, requested: number) {
  const { min, max } = MATERIAL_PARAMETERS.groovePitch;
  const circumference = 2 * Math.PI * radius;
  if (!(circumference > 0 && Number.isFinite(circumference) && requested >= min && requested <= max)) {
    throw new Error("Invalid cylinder pitch or radius");
  }
  const minPeriods = Math.max(1, Math.ceil(circumference / max));
  const maxPeriods = Math.floor(circumference / min);
  if (minPeriods > maxPeriods || !Number.isSafeInteger(maxPeriods)) {
    throw new Error("Cylinder has no supported whole-period pitch");
  }
  // Bound the integer count, rather than the resulting pitch, to keep the seam periodic.
  const periods = Math.min(maxPeriods, Math.max(minPeriods, Math.round(circumference / requested)));
  return circumference / periods;
}

// Baked product-local positions; no inference of manufacturing direction.
export function prepareVolumeFixture(source: BufferGeometry) {
  const geometry = source.clone();
  geometry.setAttribute("g1ProductMm", geometry.getAttribute("position").clone());
  if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
  geometry.setAttribute("g1ProductNormal", geometry.getAttribute("normal").clone());
  return geometry;
}
