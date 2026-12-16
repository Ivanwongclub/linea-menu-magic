import type { BufferGeometry } from "three";

// Local preview hints for the audited OBJ revisions only. Match unscaled
// surface positions (FNV-1a), never just a filename or a reused SKU. This
// lookup is not a production identity or approval.
export function placementFixture(parts: BufferGeometry[]) {
  const count = parts.reduce((n,g) => n + g.getAttribute("position").count, 0);
  if (![2592,864,29994,72777].includes(count)) return null;
  let hash = 2166136261;
  for (const part of parts) {
    const array = part.getAttribute("position").array;
    for (const byte of new Uint8Array(array.buffer, array.byteOffset, array.byteLength)) {
      hash = Math.imul(hash ^ byte, 16777619);
    }
  }
  switch (hash >>> 0) {
    case 888254485: return "button";
    case 550118453: return "plate";
    case 2783753948: return "pull";
    case 2684728438: return "polo";
    default: return null;
  }
}

export function buttonKeepOuts(extent: number) {
  return [-.15,.15].flatMap(x => [-.15,.15].map(y => ({ x:x*extent, y:y*extent, radius:.06*extent })));
}
