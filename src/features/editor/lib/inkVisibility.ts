import type { FaceMap } from "./faceSafety.ts";

// Estimate blocked light around an otherwise valid point. A high ridge on
// one side is not an enclosure. Missing samples are open sky, never holes
// that can authorize placement. Units are projection pixels on all axes.
export function enclosedInk(map: FaceMap, x: number, y: number) {
  const { size, depth, owner } = map;
  const k = x + size * y;
  if (!depth || !Number.isFinite(depth[k]) || owner[k] < 0) return false;
  let blocked = 0;
  for (let i = 0; i < 12; i++) {
    const angle = Math.PI * i / 6;
    for (const fraction of [.025, .05, .085, .125, .17]) {
      const r = size * fraction;
      const u = x + Math.round(Math.cos(angle) * r);
      const v = y + Math.round(Math.sin(angle) * r);
      if (u < 0 || v < 0 || u >= size || v >= size) break;
      const j = v * size + u;
      if (owner[j] >= 0 && depth[j] - depth[k] > r * 1.2) {
        blocked++;
        break;
      }
    }
  }
  return blocked >= 5;
}
