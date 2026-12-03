import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat,
} from "three";

// RGBA8 packs independent grain and oxidation lattices into R and G. A full mip
// chain lets the hardware average lattice samples as their physical scale shrinks.
const SIZE = 128;
const textures = new Map<number, { texture: DataTexture; users: number }>();

function hash(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return (n ^ (n >>> 16)) >>> 0;
}

export function generateField(seed: number): Uint8Array {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 4;
      data[i] = hash(x, y, seed) >>> 24;
      data[i + 1] = hash(x, y, seed + 1) >>> 24;
      data[i + 3] = 255;
    }
  }
  return data;
}

export function acquireField(seed: number) {
  let entry = textures.get(seed);
  if (!entry) {
    const texture = new DataTexture(generateField(seed), SIZE, SIZE, RGBAFormat);
    texture.name = "G1 grain and oxidation";
    texture.colorSpace = NoColorSpace;
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    entry = { texture, users: 0 };
    textures.set(seed, entry);
  }
  entry.users++;
  const shared = entry;
  let released = false;
  return {
    texture: shared.texture,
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
      });
    },
  };
}
