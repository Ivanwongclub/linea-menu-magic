import { BufferGeometry, Float32BufferAttribute, SphereGeometry } from "three";

export const PREVIEW_GEOMETRIES = {
  disc: "Circular Disc",
  plate: "Rounded Rectangular Plate",
  cylinder: "Engineering Cylinder",
  sphere: "Material Sphere",
  product: "Actual WIN-CYC Product · 20 mm Shank Button",
  coupon: "Original Calibration Coupon",
} as const;

export type PreviewGeometry = keyof typeof PREVIEW_GEOMETRIES;

const SEGMENTS = 128;
const HALF_THICKNESS = 1.5;
const BEVEL = 0.5;
const BEVEL_STEPS = 8;

function perimeter(index: number, plate: boolean, offset: number) {
  if (!plate) {
    const angle = index * 2 * Math.PI / SEGMENTS;
    const nx = Math.cos(angle), ny = Math.sin(angle);
    return [(14.5 + offset) * nx, (14.5 + offset) * ny, nx, ny];
  }
  const corner = Math.floor(index / (SEGMENTS / 4));
  const sample = index % (SEGMENTS / 4);
  const angle = (corner + sample / (SEGMENTS / 4 - 1)) * Math.PI / 2;
  const nx = Math.cos(angle), ny = Math.sin(angle);
  const cx = corner === 0 || corner === 3 ? 11 : -11;
  const cy = corner < 2 ? 11 : -11;
  return [cx + (3.5 + offset) * nx, cy + (3.5 + offset) * ny, nx, ny];
}

function indexedSurface(points: number[], normals: number[], indices: number[]) {
  return new BufferGeometry()
    .setAttribute("position", new Float32BufferAttribute(points, 3))
    .setAttribute("normal", new Float32BufferAttribute(normals, 3))
    .setIndex(indices);
}

function cap(plate: boolean, direction: 1 | -1) {
  const points = [0, 0, direction * HALF_THICKNESS];
  const normals = [0, 0, direction];
  const indices: number[] = [];
  for (let i = 0; i < SEGMENTS; i++) {
    const [x, y] = perimeter(i, plate, 0);
    points.push(x, y, direction * HALF_THICKNESS);
    normals.push(0, 0, direction);
    const next = (i + 1) % SEGMENTS;
    if (direction === 1) indices.push(0, i + 1, next + 1);
    else indices.push(0, next + 1, i + 1);
  }
  return indexedSurface(points, normals, indices);
}

/** The caps are separate meshes so only the unambiguously planar front receives G1 mapping. */
export function solidCalibrationSample(plate: boolean) {
  const points: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (let ring = 0; ring <= 2 * BEVEL_STEPS + 1; ring++) {
    const lower = ring <= BEVEL_STEPS;
    const step = lower ? ring - BEVEL_STEPS : ring - BEVEL_STEPS - 1;
    const theta = step * Math.PI / (2 * BEVEL_STEPS);
    const z = (lower ? -1 : 1) * (HALF_THICKNESS - BEVEL) + BEVEL * Math.sin(theta);
    for (let i = 0; i < SEGMENTS; i++) {
      const [x, y, nx, ny] = perimeter(i, plate, BEVEL * Math.cos(theta));
      points.push(x, y, z);
      normals.push(nx * Math.cos(theta), ny * Math.cos(theta), Math.sin(theta));
      if (ring === 0) continue;
      const previous = (ring - 1) * SEGMENTS + i;
      const next = (ring - 1) * SEGMENTS + (i + 1) % SEGMENTS;
      indices.push(previous, next, previous + SEGMENTS, next, next + SEGMENTS, previous + SEGMENTS);
    }
  }
  return { front: cap(plate, 1), rear: cap(plate, -1), edge: indexedSurface(points, normals, indices) };
}

export function calibrationSphere() {
  return new SphereGeometry(15, SEGMENTS, 64);
}
