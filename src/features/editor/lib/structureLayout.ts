import {validPolicy,type Policy} from "./productionPolicy.ts";
export type StructureGroup = { name: string; indices: number[]; customType?:string; policy?:Policy; partType?: "gem" | "metal" | "trim" };

// A layout is a partition, never a filter. Fall back to native parts on version mismatch.
export function validLayout(groups: unknown, count: number): groups is StructureGroup[] {
  if (!Array.isArray(groups) || !groups.length || groups.length > count) return false;
  const seen = new Set<number>(),
    names = new Set<string>();
  for (const g of groups) {
    if (
      (g?.policy && !validPolicy(g.policy)) ||
      (g?.customType && (typeof g.customType!=="string" || g.customType.length>50 || g.partType)) ||
      (g?.partType !== undefined && !["gem","metal","trim"].includes(g.partType)) ||
      typeof g?.name !== "string" ||
      !g.name.trim() ||
      g.name.length > 60 ||
      !Array.isArray(g.indices) ||
      !g.indices.length
    )
      return false;
    const name = g.name.trim().toLowerCase();
    if (names.has(name)) return false;
    names.add(name);
    for (const i of g.indices) {
      if (!Number.isSafeInteger(i) || i < 0 || i >= count || seen.has(i)) return false;
      seen.add(i);
    }
  }
  return seen.size === count;
}

// Moving every member also merges groups. No index is recreated or renumbered.
export function transfer(groups: StructureGroup[], parts: Set<number>, target: number, name: string) {
  const next = groups.map((g, i) => ({
    ...g,
    indices:
      i === target
        ? [...new Set([...g.indices, ...parts])].sort((a, b) => a - b)
        : g.indices.filter((n) => !parts.has(n)),
  }));
  if (target === -1) next.push({ name, indices: [...parts].sort((a, b) => a - b) });
  return next.filter((g) => g.indices.length > 0);
}
