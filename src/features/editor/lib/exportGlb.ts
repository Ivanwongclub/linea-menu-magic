import type { BufferAttribute, BufferGeometry, Group, Texture } from "three";
import type { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { checkpoint, type ExportJob } from "./exportJob.ts";

export type BakedImage = Blob | Promise<Blob>;

type View = { buffer: number; byteOffset: number; byteLength: number };
type Manifest = {
  buffers: { byteLength: number }[];
  bufferViews: View[];
  images?: { bufferView: number }[];
};

const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
const padding = (size: number) => (4 - (size % 4)) % 4;

// Packed float vectors dominate large models. Scan contiguous components
// directly without a method call and a component switch for every scalar.
function vectorBounds(a: Float32Array, width: 2 | 3) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < a.length; i += width) {
    minX = Math.min(minX, a[i]);
    maxX = Math.max(maxX, a[i]);
    minY = Math.min(minY, a[i + 1]);
    maxY = Math.max(maxY, a[i + 1]);
    if (width === 3) {
      minZ = Math.min(minZ, a[i + 2]);
      maxZ = Math.max(maxZ, a[i + 2]);
    }
  }
  return width === 3
    ? { max: [maxX, maxY, maxZ], min: [minX, minY, minZ] }
    : { max: [maxX, maxY], min: [minX, minY] };
}

// Three r162 writes synchronous geometry first and asynchronously encodes
// images afterwards. Detach those geometry buffers before its two whole-file
// FileReader copies. Keep its accessors, normalization, materials and nodes.
export async function writeProGlb(
  exporter: GLTFExporter,
  model: Group,
  png: ReadonlyMap<Texture, BakedImage>,
  job?: ExportJob,
) {
  const images = new Map<number, BakedImage>();
  const geometry: Uint8Array[] = [];
  exporter.register((writer) => ({
    beforeParse() {
      // Reserve real image indices without sending the already compressed
      // maps back through the writer's canvas and FileReader.
      const api = writer as unknown as {
        json: {
          images?: { mimeType: string }[];
          accessors?: object[];
          bufferViews?: (View & { target: number; byteStride: number })[];
        };
        byteOffset: number;
        processBuffer: (buffer: Uint8Array) => number;
        processBufferView: (
          attr: BufferAttribute,
          component: number,
          start: number,
          count: number,
          target: number,
        ) => { id: number; byteLength: number };
        processAccessor: (attr: BufferAttribute, geometry?: BufferGeometry, start?: number, count?: number) => number | null;
        processImage: (image: unknown, ...options: unknown[]) => number;
      };
      // A packed, unnormalized little-endian Float32 stream already has
      // the glTF representation. Borrow only the requested byte range
      // until Blob construction; never detach the source buffer.
      const originalView = api.processBufferView.bind(api);
      api.processBufferView = (attr, component, start, count, target) => {
        if (
          !littleEndian ||
          target !== 34962 ||
          component !== 5126 ||
          !attr.isBufferAttribute ||
          attr.normalized ||
          !(attr.array instanceof Float32Array) ||
          attr.itemSize > 4
        ) {
          return originalView(attr, component, start, count, target);
        }
        const byteStride = 4 * attr.itemSize;
        const byteLength = count * byteStride;
        const bytes = new Uint8Array(
          attr.array.buffer,
          attr.array.byteOffset + start * byteStride,
          byteLength,
        );
        const views = (api.json.bufferViews ??= []);
        const buffer = api.processBuffer(bytes);
        const id = views.push({ buffer, byteOffset: api.byteOffset, byteLength, target, byteStride }) - 1;
        api.byteOffset += byteLength;
        return { id, byteLength };
      };
      const accessor = api.processAccessor.bind(api);
      api.processAccessor = (attr, geometry, start, count) => {
        const width = attr.itemSize;
        if (!littleEndian || !geometry || geometry.index === attr || !attr.isBufferAttribute ||
            attr.normalized || !(attr.array instanceof Float32Array) || (width !== 2 && width !== 3) ||
            !attr.count || start !== undefined || count !== undefined ||
            attr.array.length !== attr.count * width) {
          return accessor(attr, geometry, start, count);
        }
        const view = api.processBufferView(attr, 5126, 0, attr.count, 34962);
        return (api.json.accessors ??= []).push({
          bufferView: view.id, componentType: 5126, count: attr.count,
          ...vectorBounds(attr.array, width), type: width === 3 ? "VEC3" : "VEC2",
        }) - 1;
      };
      const original = api.processImage.bind(api);
      const encoded = new Map<unknown, BakedImage>();
      png.forEach((blob, map) => encoded.set(map.image, blob));
      api.processImage = (image, ...options) => {
        const blob = encoded.get(image);
        if (!blob) return original(image, ...options);
        const index = (api.json.images ??= []).push({ mimeType: "image/png" }) - 1;
        images.set(index, blob);
        return index;
      };
    },
    afterParse() {
      const { buffers } = writer as unknown as { buffers: (ArrayBuffer | Uint8Array)[] };
      if (!Array.isArray(buffers)) throw Error("Incompatible GLB writer");
      for (const buffer of buffers)
        geometry.push(buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer));
      buffers.length = 0;
    },
  }));
  const stub = await exporter.parseAsync(model, { binary: true, onlyVisible: true });
  if (!(stub instanceof ArrayBuffer)) throw Error("Incomplete GLB");
  await checkpoint(job, "pack", 87);
  // Resolve the last lossless encode before allocating geometry snapshots.
  const complete = new Map<number, Blob>();
  for (const [index, image] of images) complete.set(index, await image);
  job?.signal.throwIfAborted();
  return assembleGlb(stub, geometry, complete, job);
}

export async function assembleGlb(
  stub: ArrayBuffer,
  geometry: Uint8Array[],
  images: Map<number, Blob>,
  job?: ExportJob,
) {
  const header = new DataView(stub);
  const jsonLength = header.getUint32(12, true);
  const json: Manifest = JSON.parse(new TextDecoder().decode(new Uint8Array(stub, 20, jsonLength)));
  const tail = 28 + jsonLength;
  const body: BlobPart[] = [];
  let offset = 0;
  // Bound each snapshot. Blob slices can be concatenated without copying
  // the entire binary payload back through the JS heap.
  const batch = 32 * 1024 * 1024;
  const total = geometry.reduce((n, b) => n + b.byteLength, 0);
  let pieces: BlobPart[] = [];
  let size = 0;
  geometry.reverse();
  while (geometry.length) {
    const buffer = geometry.pop()!;
    for (let p = 0; p < buffer.byteLength; ) {
      const n = Math.min(batch - size, buffer.byteLength - p);
      pieces.push(buffer.subarray(p, p + n));
      size += n;
      p += n;
      if (size === batch) {
        body.push(new Blob(pieces));
        offset += size;
        pieces = [];
        size = 0;
        await checkpoint(job, "pack", 87 + (8 * offset) / total);
      }
    }
  }
  if (size) body.push(new Blob(pieces));
  offset += size;

  // Offsets of the writer's own images (e.g. logos) already include
  // detached geometry. Preserve its binary tail and append baked maps.
  const other = new Uint8Array(stub, tail);
  if (!json.buffers?.length || json.buffers[0].byteLength !== other.byteLength)
    throw Error("Unexpected GLB buffer layout");
  body.push(other);
  offset += other.byteLength;
  for (const [index, image] of images) {
    const pad = padding(image.size);
    body.push(image);
    if (pad) body.push(new Uint8Array(pad));
    json.images![index].bufferView =
      json.bufferViews.push({
        buffer: 0,
        byteOffset: offset,
        byteLength: image.size + pad,
      }) - 1;
    offset += image.size + pad;
  }
  json.buffers[0].byteLength = offset;
  const encoded = new TextEncoder().encode(JSON.stringify(json));
  const length = encoded.length + padding(encoded.length);
  const prefix = new DataView(new ArrayBuffer(28 + length));
  if (prefix.byteLength + offset > 0xffffffff) throw Error("GLB exceeds 4 GiB");
  prefix.setUint32(0, 0x46546c67, true);
  prefix.setUint32(4, 2, true);
  prefix.setUint32(8, prefix.byteLength + offset, true);
  prefix.setUint32(12, length, true);
  prefix.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(prefix.buffer, 20, length).fill(32).set(encoded);
  prefix.setUint32(20 + length, offset, true);
  prefix.setUint32(24 + length, 0x004e4942, true);
  await checkpoint(job, "pack", 96);
  return new Blob([prefix.buffer, ...body], { type: "model/gltf-binary" });
}
