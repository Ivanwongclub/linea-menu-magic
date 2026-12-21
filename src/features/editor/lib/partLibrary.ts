// Personal shortcuts are scoped to a published geometry revision. They never
// participate in paint membership, the design recipe or manufacturing exports.
export interface PartSet {
  id: string;
  name: string;
  indices: number[];
  starred: boolean;
}
export interface PartLibrary {
  sets: PartSet[];
  favorites: number[];
}

export function libraryKey(owner: string | undefined, artwork: string) {
  return "winc:parts:v1:" + (owner || "guest") + ":" + artwork;
}

export function readLibrary(raw: string | null, count: number): PartLibrary {
  const clean = (items: unknown): number[] => Array.isArray(items)
    ? [...new Set(items.filter(i => Number.isInteger(i) && i >= 0 && i < count))].sort((a,b)=>a-b)
    : [];
  const sets: PartSet[] = [];
  if (!raw) return { sets, favorites: [] };
  const data = JSON.parse(raw);
  if (!Array.isArray(data?.sets) || !Array.isArray(data.favorites)) throw Error("Invalid part library");
  const seen = new Set<string>();
  for (const item of data.sets) {
    if (typeof item?.id !== "string" || !/^(auto-\d+|set-[a-z0-9-]+)$/.test(item.id) ||
      seen.has(item.id) || typeof item.name !== "string" || !item.name.trim()) continue;
    const indices = clean(item.indices);
    if (indices.length) {
      seen.add(item.id);
      sets.push({id:item.id, name:item.name.trim().slice(0,48), indices, starred:item.starred===true});
    }
  }
  return {sets, favorites:clean(data.favorites)};
}

export function visibleSets(library: PartLibrary, automatic: number[][], en: boolean): PartSet[] {
  const auto = automatic.map((indices,i) => {
    const id = "auto-"+i;
    const saved = library.sets.find(s=>s.id===id);
    return {id, indices, name:saved?.name ?? (en?"Component ":"部件 ")+(i+1), starred:!!saved?.starred};
  });
  return [...library.sets.filter(s=>s.id.startsWith("set-")), ...auto]
    .sort((a,b)=>Number(b.starred)-Number(a.starred));
}

export function toggleFavorite(library: PartLibrary, index: number): PartLibrary {
  const next = new Set(library.favorites);
  if (next.has(index)) next.delete(index); else next.add(index);
  return {...library, favorites:[...next].sort((a,b)=>a-b)};
}
