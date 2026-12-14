import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RedFormat, RepeatWrapping, RGBAFormat,
} from "three";

// RGBA8 packs grain, broad patina, fine patina and fine warped morphology into R/G/B/A.
// A full mip chain lets the hardware average lattice samples as their physical scale shrinks.
const SIZE = 128;
const ORGANIC_WARP_X_CELLS = 3;
const ORGANIC_WARP_Y_CELLS = 5;
const ORGANIC_WARP_AMPLITUDE_PIXELS = 6;
const ISLAND_CELLS = 20;
const textures = new Map<number, { texture: DataTexture; fieldData: Uint8Array; islandTexture?: DataTexture; islandData?: Uint8Array; connectedTexture?: DataTexture; connectedData?: Uint8Array; users: number; legacyPatinaValues: Uint8Array; organicPatinaValues: Uint8Array; islandPatinaValues?: Uint8Array; connectedPatinaValues?: Uint8Array; }>();

function wrapIndex(value: number): number {
  return ((value % SIZE) + SIZE) % SIZE;
}

/** Sample a repeating texture channel at texel-centred coordinates, matching the shader's linear filter. */
function sampleChannel(data: Uint8Array, stride: number, channel: number, x: number, y: number): number {
  const px = ((x % SIZE) + SIZE) % SIZE;
  const py = ((y % SIZE) + SIZE) % SIZE;
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  const fx = px - x0;
  const fy = py - y0;
  const x1 = wrapIndex(x0 + 1);
  const y1 = wrapIndex(y0 + 1);
  const at = (sx: number, sy: number) => data[(sy * SIZE + sx) * stride + channel] / 255;
  const top = at(x0, y0) * (1 - fx) + at(x1, y0) * fx;
  const bottom = at(x0, y1) * (1 - fx) + at(x1, y1) * fx;
  return top * (1 - fy) + bottom * fy;
}

function hash(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return (n ^ (n >>> 16)) >>> 0;
}

function latticeValue(x: number, y: number, cells: number, seed: number): number {
  const wrap = (value: number) => ((value % cells) + cells) % cells;
  return hash(wrap(x, cells), wrap(y, cells), seed) / 0xffffffff;
}

function periodicValueNoise(x: number, y: number, cells: number, seed: number): number {
  const gx = (x / SIZE) * cells;
  const gy = (y / SIZE) * cells;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx0 = gx - ix;
  const fy0 = gy - iy;
  const fx = fx0 * fx0 * (3 - 2 * fx0);
  const fy = fy0 * fy0 * (3 - 2 * fy0);
  const top = latticeValue(ix, iy, cells, seed) * (1 - fx) + latticeValue(ix + 1, iy, cells, seed) * fx;
  const bottom = latticeValue(ix, iy + 1, cells, seed) * (1 - fx) + latticeValue(ix + 1, iy + 1, cells, seed) * fx;
  return top * (1 - fy) + bottom * fy;
}

function patinaField(x: number, y: number, seed: number): number {
  // Broad, deterministic value-noise patches with progressively finer detail.
  // Each octave tiles exactly, so wrapped textures have no oxide seam.
  return periodicValueNoise(x, y, 4, seed) * 0.45
    + periodicValueNoise(x, y, 8, seed + 1) * 0.30
    + periodicValueNoise(x, y, 16, seed + 2) * 0.17
    + periodicValueNoise(x, y, 32, seed + 3) * 0.08;
}

function finePatinaField(x: number, y: number, seed: number): number {
  // Higher spatial frequencies let the Lab add fine mottling without changing
  // the physical spread scale or replacing the legacy broad-cloud field.
  return periodicValueNoise(x, y, 8, seed) * 0.25
    + periodicValueNoise(x, y, 16, seed + 1) * 0.35
    + periodicValueNoise(x, y, 32, seed + 2) * 0.25
    + periodicValueNoise(x, y, 64, seed + 3) * 0.15;
}

/** Fine, periodic mottling with restrained domain warp and no repeated cell outlines. */
export function periodicWarpedPatinaNoise(x: number, y: number, seed: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isInteger(seed)) {
    throw new RangeError("Warped patina coordinates must be finite and seed must be an integer");
  }
  const warpX = (periodicValueNoise(x, y, ORGANIC_WARP_X_CELLS, seed + 1) - 0.5) * ORGANIC_WARP_AMPLITUDE_PIXELS;
  const warpY = (periodicValueNoise(x, y, ORGANIC_WARP_Y_CELLS, seed + 2) - 0.5) * ORGANIC_WARP_AMPLITUDE_PIXELS;
  const px = x + warpX;
  const py = y + warpY;
  // Favor the sub-millimetre bands so a non-zero Lab morphology setting
  // breaks up broad clouds instead of turning them into large camouflage cells.
  const medium = periodicValueNoise(px, py, 32, seed + 3);
  const fine = periodicValueNoise(px, py, 64, seed + 4);
  const extraFine = periodicValueNoise(x + warpX * 0.35, y + warpY * 0.35, 96, seed + 5);
  return Math.max(0, Math.min(1, medium * 0.2 + fine * 0.4 + extraFine * 0.4));
}

/** Periodic jittered-cell patina islands, softened and domain-warped at the cell boundaries. */
export function periodicPatinaIsland(x: number, y: number, seed: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isInteger(seed)) {
    throw new RangeError("Patina island coordinates must be finite and seed must be an integer");
  }
  const warpX = (periodicValueNoise(x, y, 3, seed + 31) - 0.5) * 2.2;
  const warpY = (periodicValueNoise(x, y, 5, seed + 37) - 0.5) * 2.2;
  const gx = ((x + warpX) / SIZE) * ISLAND_CELLS;
  const gy = ((y + warpY) / SIZE) * ISLAND_CELLS;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const wrap = (value: number) => ((value % ISLAND_CELLS) + ISLAND_CELLS) % ISLAND_CELLS;
  const feature = (cx: number, cy: number, channel: number) => hash(wrap(cx), wrap(cy), seed + channel) / 0xffffffff;
  let nearest = Number.POSITIVE_INFINITY;
  for (let oy = -1; oy <= 1; oy += 1) for (let ox = -1; ox <= 1; ox += 1) {
    const cx = ix + ox;
    const cy = iy + oy;
    const px = cx + 0.25 + feature(cx, cy, 41) * 0.5;
    const py = cy + 0.25 + feature(cx, cy, 43) * 0.5;
    let dx = gx - px;
    let dy = gy - py;
    dx -= Math.round(dx / ISLAND_CELLS) * ISLAND_CELLS;
    dy -= Math.round(dy / ISLAND_CELLS) * ISLAND_CELLS;
    nearest = Math.min(nearest, Math.hypot(dx, dy));
  }
  const normalized = Math.max(0, Math.min(1, 1 - nearest / 0.58));
  return normalized * normalized * (3 - 2 * normalized);
}

export function generateField(seed: number): Uint8Array {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 4;
      data[i] = hash(x, y, seed) >>> 24;
      // Keep the original G1 oxide lattice intact in G. New Lab-only organic
      // fields use B/A so legacy recipes keep sampling their original input.
      data[i + 1] = hash(x, y, seed + 1) >>> 24;
      data[i + 2] = Math.round(patinaField(x, y, seed + 1) * 255);
      data[i + 3] = Math.round(periodicWarpedPatinaNoise(x, y, seed + 9) * 255);
    }
  }
  return data;
}

export function generatePatinaIslandField(seed: number): Uint8Array {
  const data = new Uint8Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y += 1) for (let x = 0; x < SIZE; x += 1) {
    data[y * SIZE + x] = Math.round(periodicPatinaIsland(x, y, seed + 17) * 255);
  }
  return data;
}

/**
 * Lab-only periodic narrow-band field. Integer Fourier modes make both axes
 * tile exactly; broad modes form connected low-frequency regions while a
 * restrained higher band irregularizes their boundaries. Frequencies are
 * exploratory texture-space values, not finish-specific factory measurements.
 */
const CONNECTED_BROAD_MODES = [[6, 0], [5, 3], [4, 7], [1, 9], [-5, 6], [-8, 3], [-7, -4], [-2, -9]] as const;
const CONNECTED_EDGE_MODES = [[16, 7], [20, -5], [14, 15], [3, 24], [-17, 16], [-25, -6]] as const;

function periodicFourierBand(x: number, y: number, seed: number, modes: readonly (readonly [number, number])[], salt: number): number {
  let sum = 0;
  let weight = 0;
  for (let index = 0; index < modes.length; index += 1) {
    const [kx, ky] = modes[index];
    const phase = (hash(kx + index, ky - index, seed + salt) / 0xffffffff) * Math.PI * 2;
    const amplitude = 0.75 + (hash(ky, kx, seed + salt + 19) / 0xffffffff) * 0.5;
    sum += Math.sin((Math.PI * 2 * (kx * x + ky * y)) / SIZE + phase) * amplitude;
    weight += amplitude;
  }
  return weight > 0 ? sum / weight : 0;
}

export function connectedPatinaAt(x: number, y: number, seed: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isInteger(seed)) throw new RangeError("Connected patina coordinates must be finite and seed must be an integer");
  const broad = periodicFourierBand(x, y, seed, CONNECTED_BROAD_MODES, 61);
  const edge = periodicFourierBand(x, y, seed, CONNECTED_EDGE_MODES, 97);
  return Math.max(0, Math.min(1, 0.5 + 0.5 * (broad * 0.88 + edge * 0.12)));
}

export function generateConnectedPatinaField(seed: number): Uint8Array {
  if (!Number.isInteger(seed)) throw new RangeError("Connected patina seed must be an integer");
  const data = new Uint8Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y += 1) for (let x = 0; x < SIZE; x += 1) {
    data[y * SIZE + x] = Math.round(connectedPatinaAt(x, y, seed) * 255);
  }
  return data;
}

export function acquireField(seed: number, includeIslands = false, includeConnected = false) {
  let entry = textures.get(seed);
  if (!entry) {
    const data = generateField(seed);
    const legacyPatinaValues = new Uint8Array(SIZE * SIZE);
    const organicPatinaValues = new Uint8Array(SIZE * SIZE);
    for (let i = 0; i < legacyPatinaValues.length; i += 1) {
      legacyPatinaValues[i] = data[i * 4 + 1];
      organicPatinaValues[i] = data[i * 4 + 2];
    }
    legacyPatinaValues.sort();
    organicPatinaValues.sort();
    const texture = new DataTexture(data, SIZE, SIZE, RGBAFormat);
    texture.name = "G1 grain and oxidation";
    texture.colorSpace = NoColorSpace;
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    entry = { texture, fieldData: data, users: 0, legacyPatinaValues, organicPatinaValues };
    textures.set(seed, entry);
  }
  if (includeIslands && !entry.islandTexture) {
    const textureData = generatePatinaIslandField(seed);
    const islandValues = textureData.slice();
    islandValues.sort();
    // Keep optional islands out of legacy/organic material allocations.
    const islandTexture = new DataTexture(textureData, SIZE, SIZE, RedFormat);
    islandTexture.name = "G1 periodic patina islands";
    islandTexture.colorSpace = NoColorSpace;
    islandTexture.wrapS = islandTexture.wrapT = RepeatWrapping;
    islandTexture.magFilter = LinearFilter;
    islandTexture.minFilter = LinearMipmapLinearFilter;
    islandTexture.generateMipmaps = true;
    islandTexture.needsUpdate = true;
    entry.islandTexture = islandTexture;
    entry.islandData = textureData;
    entry.islandPatinaValues = islandValues;
  }
  if (includeConnected && !entry.connectedTexture) {
    const textureData = generateConnectedPatinaField(seed);
    const connectedValues = textureData.slice();
    connectedValues.sort();
    const connectedTexture = new DataTexture(textureData, SIZE, SIZE, RedFormat);
    connectedTexture.name = "G1 experimental connected patina";
    connectedTexture.colorSpace = NoColorSpace;
    connectedTexture.wrapS = connectedTexture.wrapT = RepeatWrapping;
    connectedTexture.magFilter = LinearFilter;
    connectedTexture.minFilter = LinearMipmapLinearFilter;
    connectedTexture.generateMipmaps = true;
    connectedTexture.needsUpdate = true;
    entry.connectedTexture = connectedTexture;
    entry.connectedData = textureData;
    entry.connectedPatinaValues = connectedValues;
  }
  entry.users++;
  const shared = entry;
  let released = false;
  return {
    texture: shared.texture,
    islandTexture: shared.islandTexture ?? shared.texture,
    connectedTexture: shared.connectedTexture ?? shared.texture,
    /** Threshold whose upper tail approximates the requested fractional patina coverage. */
      patinaThreshold(coverage: number, detail = 0, morphology = 0, model: "legacy" | "organic" | "islands" | "connected" = "legacy", morphologyScale = 1, boundaryRoughness = 0) {
      if (!Number.isFinite(coverage) || coverage < 0 || coverage > 1) throw new RangeError("Patina coverage must be between 0 and 1");
      if (!Number.isFinite(detail) || detail < 0 || detail > 1) throw new RangeError("Patina detail must be between 0 and 1");
      if (!Number.isFinite(morphology) || morphology < 0 || morphology > 1) throw new RangeError("Patina morphology must be between 0 and 1");
      if (!Number.isFinite(morphologyScale) || morphologyScale < 0.25 || morphologyScale > 8) throw new RangeError("Patina morphology scale must be between 0.25 and 8");
      if (!Number.isFinite(boundaryRoughness) || boundaryRoughness < 0 || boundaryRoughness > 1) throw new RangeError("Patina boundary roughness must be between 0 and 1");
      if (coverage === 0) return 1;
      if (model !== "legacy" && model !== "organic" && model !== "islands" && model !== "connected") throw new RangeError("Patina field model must be legacy, organic, islands, or connected");
      const values = model === "organic" ? shared.organicPatinaValues
        : model === "islands" ? shared.islandPatinaValues
          : model === "connected" ? shared.connectedPatinaValues
            : shared.legacyPatinaValues;
      if (!values) throw new Error("The requested patina field was not acquired for this recipe");
      const rank = Math.min(values.length - 1, Math.floor((1 - coverage) * values.length));
      if (detail === 0 && morphology === 0 && boundaryRoughness === 0 && ((model !== "islands" && model !== "connected") || Math.abs(morphologyScale - 1) <= 0.0001)) return values[rank] / 255;

      // Calculate the percentile from the same per-texel channel pair that the
      // shader blends. Sorting one channel before pairing it with another
      // destroys their spatial correlation and produces the wrong coverage.
      const blended = new Float32Array(SIZE * SIZE);
      let offset = 0;
      for (let y = 0; y < SIZE; y += 1) for (let x = 0; x < SIZE; x += 1) {
        const baseUvX = x;
        const baseUvY = y;
        let baseField: number;
        let morphologyField: number;
        if (model === "legacy") {
          baseField = sampleChannel(shared.fieldData, 4, 1, baseUvX, baseUvY);
          morphologyField = 1;
        } else if (model === "organic") {
          const broad = sampleChannel(shared.fieldData, 4, 2, baseUvX, baseUvY);
          const detailed = sampleChannel(shared.fieldData, 4, 3, baseUvX, baseUvY);
          baseField = broad + (detailed - broad) * detail;
          morphologyField = Math.abs(morphologyScale - 1) <= 0.0001
            ? broad
            : sampleChannel(shared.fieldData, 4, 3, baseUvX * morphologyScale, baseUvY * morphologyScale);
        } else {
          const islandData = shared.islandData;
          if (model === "islands") {
            if (!islandData) throw new Error("The island field was not acquired for this recipe");
            baseField = sampleChannel(islandData, 1, 0, baseUvX * morphologyScale, baseUvY * morphologyScale);
            morphologyField = Math.abs(morphologyScale - 1) <= 0.0001
              ? sampleChannel(shared.fieldData, 4, 2, baseUvX, baseUvY)
              : sampleChannel(shared.fieldData, 4, 3, baseUvX * morphologyScale, baseUvY * morphologyScale);
          } else {
            const connectedData = shared.connectedData;
            if (!connectedData) throw new Error("The connected patina field was not acquired for this recipe");
            baseField = sampleChannel(connectedData, 1, 0, baseUvX * morphologyScale, baseUvY * morphologyScale);
            morphologyField = baseField;
          }
        }
        const combinedField = baseField + (morphologyField - baseField) * morphology;
        blended[offset++] = Math.max(0, Math.min(1, combinedField));
      }
      if (model === "organic" && boundaryRoughness > 0) {
        const initialThreshold = blended.slice().sort()[rank];
        for (let y = 0; y < SIZE; y += 1) for (let x = 0; x < SIZE; x += 1) {
          const index = y * SIZE + x;
          const distance = Math.abs(blended[index] - initialThreshold);
          const bandT = Math.max(0, Math.min(1, (distance - 0.06) / (0.24 - 0.06)));
          const smoothBand = bandT * bandT * (3 - 2 * bandT);
          const boundaryBand = 1 - smoothBand;
          const fineNoise = sampleChannel(shared.fieldData, 4, 3, x, y);
          blended[index] = Math.max(0, Math.min(1, blended[index] + (fineNoise - 0.5) * 0.18 * boundaryRoughness * boundaryBand));
        }
      }
      blended.sort();
      return blended[rank];
    },
    release() {
      if (released) return;
      released = true;
      if (--shared.users !== 0) return;
      // React can release one material and acquire its replacement in the
      // same commit. Keep the packed field available through that hand-off.
      queueMicrotask(() => {
        if (shared.users !== 0 || textures.get(seed) !== shared) return;
        textures.delete(seed);
        shared.texture.dispose();
        shared.islandTexture?.dispose();
        shared.connectedTexture?.dispose();
      });
    },
  };
}
