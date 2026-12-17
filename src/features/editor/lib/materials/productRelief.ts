import { toFace, type LayoutFace } from "../layoutFaces.ts";
import { DataTexture, LinearFilter, Vector3, type BufferGeometry } from "three";

// Three pairs of orthographic depth maps in the centred product's local frame.
// This is baked once per model, shared by both views and independent of the camera.
export const PROJECTION_SIZE = 384;
const N = PROJECTION_SIZE;
const AREA = N * N;

export function project(parts: BufferGeometry[], axis: number, scale: number, owners?: Int32Array, layerEnds?: number[], view?:LayoutFace) {
  const high = new Float32Array(AREA).fill(-Infinity);
  const low = new Float32Array(AREA).fill(Infinity);
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  let face = 0, layer = 0;
  for (const [part, geometry] of parts.entries()) {
    const position = geometry.getAttribute("position");
    const index = geometry.index;
    const count = index?.count ?? position.count;
    function read(v: Vector3, i: number) {
      v.fromBufferAttribute(position, index ? index.getX(i) : i);
      if(view && view!=="front")toFace(v,view);
      v.set(v.getComponent((axis + 1) % 3), v.getComponent((axis + 2) % 3), v.getComponent(axis));
      v.multiplyScalar(scale).addScalar((N - 1) / 2);
    }
    for (let i = 0; i + 2 < count; i += 3, face++) {
      if (layerEnds) while (layer < layerEnds.length && face >= layerEnds[layer]) layer++;
      read(a, i); read(b, i + 1); read(c, i + 2);
      const x0 = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x)));
      const x1 = Math.min(N - 1, Math.floor(Math.max(a.x, b.x, c.x)));
      const y0 = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y)));
      const y1 = Math.min(N - 1, Math.floor(Math.max(a.y, b.y, c.y)));
      b.sub(a); c.sub(a);
      const det = b.x * c.y - b.y * c.x;
      if (Math.abs(det) < 1e-8) continue;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const u = ((x - a.x) * c.y - (y - a.y) * c.x) / det;
        const v = ((y - a.y) * b.x - (x - a.x) * b.y) / det;
        if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue;
        const z = a.z + u * b.z + v * c.z;
        const k = y * N + x;
        if (owners && z > high[k]) owners[k] = layerEnds ? layer : part;
        high[k] = Math.max(high[k], z);
        low[k] = Math.min(low[k], z);
      }
    }
  }
  return [high, low];
}

// Symmetric samples cancel a planar slope. Ignore gaps and large depth jumps
// to avoid treating empty space or the far side of a part as a groove.
function bakeFace(z: Float32Array, sign: number, data: Uint8Array, offset: number) {
  // Distribute opposite pairs over a disk rather than imprinting axis-aligned crosses.
  const taps = Array.from({ length: 48 }, (_, i) => {
    const radius = 2 + 12 * i / 48;
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    const dx = Math.round(radius * Math.cos(angle));
    const dy = Math.round(radius * Math.sin(angle));
    return { delta: dy * N + dx, dx: Math.abs(dx), dy: Math.abs(dy), radius };
  });
  for (let k = 0; k < AREA; k++) {
    const h = z[k];
    if (!Number.isFinite(h)) continue;
    const x = k % N, y = Math.floor(k / N);
    let relief = 0;
    const xMargin = Math.min(x, N - 1 - x), yMargin = Math.min(y, N - 1 - y);
    for (const { delta, dx, dy, radius } of taps) {
      if (xMargin < dx || yMargin < dy) continue;
      const l = z[k - delta] - h;
      const r = z[k + delta] - h;
      if (Math.max(Math.abs(l), Math.abs(r)) > radius * 1.8) continue;
      relief += Math.max(-1, Math.min(1, (l + r) / (radius * 0.55)));
    }
    const p = offset + k * 4;
    data[p] = Math.round(128 + Math.max(-127, Math.min(127, sign * relief * 210 / taps.length)));
    data[p + 1] = Math.round(255 * (h + 0.5) / N);
    data[p + 3] = 255;
  }
}

export function productRelief(parts: BufferGeometry[], extentMm: number) {
  const data = new Uint8Array(AREA * 6 * 4);
  const scale = (N - 2) / extentMm;
  for (let axis = 0; axis < 3; axis++) {
    const [high, low] = project(parts, axis, scale);
    bakeFace(high, 1, data, axis * 8 * AREA);
    bakeFace(low, -1, data, (axis * 2 + 1) * 4 * AREA);
  }
  const texture = new DataTexture(data, N, 6 * N);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return { texture, scale: scale / N };
}

export const reliefShader = /* glsl */ `
uniform sampler2D reliefMap;
uniform float reliefScale, recessOxidation, ridgeWear;
float reliefOnFace(vec3 pos, float axis, float facing) {
  vec2 uv = vec2(pos.x, (pos.y + 2.0 * axis + step(facing, 0.0)) / 6.0);
  vec4 sampleData = texture2D(reliefMap, uv);
  // Discard projected data on hidden or overlapping surfaces.
  float visible = smoothstep(0.98, 1.0, sampleData.a)
    * (1.0 - smoothstep(0.004, 0.009, abs(pos.z - sampleData.g)));
  return (sampleData.r * 255.0 - 128.0) / 127.0 * visible;
}
float localRelief(vec3 mm, vec3 n) {
  vec3 p = mm * reliefScale + 0.5;
  vec3 weights = pow(abs(n), vec3(6.0));
  vec3 samples = vec3(reliefOnFace(p.yzx, 0.0, n.x),
    reliefOnFace(p.zxy, 1.0, n.y), reliefOnFace(p, 2.0, n.z));
  return dot(weights, samples) / max(dot(weights, vec3(1.0)), 0.00001);
}
`;
