// Shade coincident corners only within one original layer. The source arrays,
// including the input normals, remain untouched by this pure calculation.
export function smoothNormals(position: Float32Array, normal: Float32Array, degrees: number) {
  if (position.length !== normal.length || position.length % 9) throw Error("Invalid triangle data");
  if (!degrees || position.length <= 9) return normal;
  const count = position.length / 3;
  const heads = new Int32Array(2 ** Math.min(22, Math.ceil(Math.log2(count))));
  const next = new Int32Array(count);
  const bits = new Uint32Array(position.buffer,position.byteOffset,position.length);
  const result = new Float32Array(normal.length);
  const limit = Math.cos(degrees * Math.PI / 180);
  heads.fill(-1);
  for (let i = 0; i < position.length; i += 3) {
    const hash = Math.imul(bits[i],73856093) ^ Math.imul(bits[i+1],19349663) ^ Math.imul(bits[i+2],83492791);
    const bucket = (hash ^ (hash >>> 16)) & (heads.length - 1);
    next[i/3] = heads[bucket];
    heads[bucket] = i;
  }
  for (const head of heads) {
    for (let i = head; i >= 0; i = next[i/3]) {
      let x = 0, y = 0, z = 0, scans = 0;
      // Leave pathological high-valence or repeated point data faceted.
      for (let j = head; j >= 0 && ++scans <= 512; j = next[j/3]) {
        if (position[j] !== position[i] || position[j+1] !== position[i+1] || position[j+2] !== position[i+2]) continue;
        if (normal[i]*normal[j] + normal[i+1]*normal[j+1] + normal[i+2]*normal[j+2] < limit) continue;
        x += normal[j]; y += normal[j+1]; z += normal[j+2];
      }
      const length = scans > 512 ? 0 : Math.sqrt(x*x + y*y + z*z);
      result[i] = length ? x/length : normal[i];
      result[i+1] = length ? y/length : normal[i+1];
      result[i+2] = length ? z/length : normal[i+2];
    }
  }
  return result;
}

export type SurfaceArrays = { position: Float32Array; normal: Float32Array };

// Preserve contiguous typed-array ranges so large assemblies still batch.
export function shadeLayers(parts: SurfaceArrays[], angle: number) {
  for (const {position, normal} of parts) {
    normal.set(smoothNormals(position,normal,angle));
  }
}
