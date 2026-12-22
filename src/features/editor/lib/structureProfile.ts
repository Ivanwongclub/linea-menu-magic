import type { Mesh } from "three";
import { validLayout, type StructureGroup } from "./structureLayout.ts";

// loadDisplay has already centred and scaled the longest axis to 24. Work in
// that common frame rather than assuming source units or persistent indices.
export function describeParts(meshes: Mesh[]) {
  return meshes.map(({ geometry: g }) => {
    if (!g.boundingBox) g.computeBoundingBox();
    const { min: a, max: b } = g.boundingBox!;
    const p = g.getAttribute("position");
    let area = 0;
    for (let i = 0; i < p.count; i += 3) {
      const x = p.getX(i + 1) - p.getX(i),
        y = p.getY(i + 1) - p.getY(i),
        z = p.getZ(i + 1) - p.getZ(i);
      const u = p.getX(i + 2) - p.getX(i),
        v = p.getY(i + 2) - p.getY(i),
        w = p.getZ(i + 2) - p.getZ(i);
      area += Math.sqrt((y * w - z * v) ** 2 + (z * u - x * w) ** 2 + (x * v - y * u) ** 2) / 2;
    }
    return [
      (a.x + b.x) / 2,
      (a.y + b.y) / 2,
      (a.z + b.z) / 2,
      b.x - a.x,
      b.y - a.y,
      b.z - a.z,
      area,
      p.count / 3,
    ].map((x) => +x.toFixed(6));
  });
}

export function bounds(parts: number[][], ids: number[]) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (const id of ids)
    for (let a = 0; a < 3; a++) {
      const p = parts[id];
      lo[a] = Math.min(lo[a], p[a] - p[a + 3] / 2);
      hi[a] = Math.max(hi[a], p[a] + p[a + 3] / 2);
    }
  return { centre: lo.map((n, i) => (n + hi[i]) / 2), size: lo.map((n, i) => hi[i] - n) };
}

export function suggestedNames(parts: number[][], groups: { indices: number[] }[], en: boolean) {
  const used = new Map<string, number>();
  return groups.map(({ indices }) => {
    const {
      centre: [x, y, z],
      size: [w, h, d],
    } = bounds(parts, indices);
    const major = Math.max(w, h),
      minor = Math.min(w, h);
    const side = x < -2 ? 0 : x > 2 ? 2 : 1,
      level = y > 2 ? 0 : y < -2 ? 2 : 1;
    const area = indices.reduce((n, i) => n + parts[i][6], 0);
    // Descriptive suggestions only. Surface area is not a measurement of the opening.
    const kind =
      major > 15 && area < 1.2 * w * h && minor > 5
        ? 0
        : major > 15 && minor > 8
          ? 1
          : major > 2.7 * minor
            ? 2
            : d < 0.23 * minor
              ? 3
              : minor > 0.9 * major && d > 0.45 * major && d < 1.25 * major && indices.length > 1
                ? 4
                : indices.length > 1
                  ? 5
                  : 6;
    const noun = (
      en
        ? ["Open frame", "Main body", "Strip", "Plate", "Rounded detail", "Cluster", "Detail"]
        : ["開放框架", "主體", "長條", "薄片", "圓形細節", "組件", "細節"]
    )[kind];
    const location = (
      en
        ? [
            "Upper left",
            "Top",
            "Upper right",
            "Left",
            "Centre",
            "Right",
            "Lower left",
            "Bottom",
            "Lower right",
          ]
        : ["左上", "上方", "右上", "左側", "中央", "右側", "左下", "下方", "右下"]
    )[level * 3 + side];
    const depth =
      Math.abs(z) > 1.5 ? (en ? (z > 0 ? "Front · " : "Back · ") : z > 0 ? "正面 · " : "背面 · ") : "";
    const stem = depth + location + " · " + noun;
    const n = (used.get(stem) ?? 0) + 1;
    used.set(stem, n);
    return { indices, name: stem + (n === 1 ? "" : " " + n) };
  });
}

export type Pattern = { layout: StructureGroup[]; profile: number[][] };
export function matchPattern(source: Pattern, target: number[][], sameModel = false) {
  const { profile, layout } = source;
  if (!Array.isArray(profile) || profile.length !== target.length || !validLayout(layout, target.length))
    return null;
  if (profile.some((row) => !Array.isArray(row) || row.length !== 8 || !row.every(Number.isFinite)))
    return null;
  const close = (a: number[], b: number[]) =>
    a.every(
      (v, i) =>
        Math.abs(v - b[i]) <=
        (i < 3 ? 0.025 : i < 6 ? 0.005 + 0.02 * Math.abs(v) : i === 6 ? 0.00001 + 0.04 * Math.abs(v) : 0),
    );
  if (sameModel && profile.every((p, i) => close(p, target[i]))) return layout;
  // Repeated coincident pieces can be interchangeable only within one label.
  const owner: number[] = [];
  layout.forEach((g, index) => g.indices.forEach((i) => (owner[i] = index)));
  const exact = new Map<string, number[]>();
  for (const [i, row] of profile.entries()) {
    const key = row.join();
    if (!exact.has(key)) exact.set(key, []);
    exact.get(key)!.push(i);
  }
  if ([...exact.values()].some((ids) => ids.some((i) => owner[i] !== owner[ids[0]]))) return null;
  const direct = new Array<number>(target.length);
  let matched = 0;
  for (const [i, row] of target.entries()) {
    const sourceId = exact.get(row.join())?.pop();
    if (sourceId !== undefined) {
      direct[sourceId] = i;
      matched++;
    }
  }
  if (matched === target.length)
    return layout.map((g) => ({
      name: g.name,
      indices: g.indices.map((i) => direct[i]).sort((a, b) => a - b),
    }));
  const sorted = target.map((_, i) => i).sort((a, b) => target[a][0] - target[b][0]);
  const used = new Set<number>(),
    mapping: number[] = [];
  for (const p of profile) {
    let low = 0,
      high = sorted.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (target[sorted[mid]][0] < p[0] - 0.025) low = mid + 1;
      else high = mid;
    }
    let best = -1,
      score = Infinity,
      tied = false;
    for (let j = low; j < sorted.length && target[sorted[j]][0] <= p[0] + 0.025; j++) {
      const i = sorted[j],
        q = target[i];
      if (!close(p, q)) continue;
      const distance = p.reduce((sum, v, k) => sum + Math.abs(v - q[k]) / (1 + Math.abs(v)), 0);
      if (distance + 1e-5 < score) {
        best = i;
        score = distance;
        tied = false;
      } else if (Math.abs(distance - score) <= 1e-5) tied = true;
    }
    if (best < 0 || tied || used.has(best)) return null;
    mapping.push(best);
    used.add(best);
  }
  return layout.map((g) => ({
    name: g.name,
    indices: g.indices.map((i) => mapping[i]).sort((a, b) => a - b),
  }));
}

// Canvas coordinates in [0,1]. Keep source ids even for overlapping centres.
export function inStructureBox(
  centres: number[][],
  from: number[],
  to: number[],
  allowed?: ReadonlySet<number>,
) {
  const result: number[] = [];
  centres.forEach(([x, y], i) => {
    if (
      (!allowed || allowed.has(i)) &&
      x >= Math.min(from[0], to[0]) &&
      x <= Math.max(from[0], to[0]) &&
      y >= Math.min(from[1], to[1]) &&
      y <= Math.max(from[1], to[1])
    )
      result.push(i);
  });
  return result;
}
