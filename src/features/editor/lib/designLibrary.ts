export interface VisibleDesignRow {
  owner_id?: string;
  id: string;
  name: string;
  status: string;
  updated_at: string;
  draft_updated_at: string | null;
  product: { slug: string; name: string; item_code: string | null } | null;
  versions: number;
}

/** Search the RLS-filtered design rows without changing their recency order. */
export function filterVisibleDesigns(rows: VisibleDesignRow[], search: string, limit = 20): VisibleDesignRow[] {
  const needle = search.trim().toLocaleLowerCase();
  const matching = needle
    ? rows.filter((design) => [design.name, design.product?.name, design.product?.item_code]
        .some((value) => value?.toLocaleLowerCase().includes(needle)))
    : rows;
  return matching.slice(0, limit);
}
