import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { VisibleDesignRow } from "../lib/designLibrary";

/**
 * Query the rows the signed-in user can already read. The database's designs
 * RLS remains the authority for owner, brand, shared and staff visibility.
 */
export async function fetchVisibleDesigns(): Promise<VisibleDesignRow[]> {
  const { data, error } = await supabase
    .from("designs")
    .select(
      "id, owner_id, name, status, updated_at, draft_updated_at, artwork:draft_recipe->>artwork_key, product:products ( slug, name, item_code ), " +
        "design_versions!design_versions_design_id_fkey ( id )",
    )
    .order("updated_at", { ascending: false });
  if (error) throw new Error(error.message);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ((data ?? []) as any[]).map((row) => ({
    id: row.id as string,
    owner_id: row.owner_id,
    name: row.name as string,
    status: row.status as string,
    updated_at: row.updated_at as string,
    draft_updated_at: (row.draft_updated_at as string | null) ?? null,
    product: row.product
      ? { slug: row.product.slug as string, name: row.product.name as string, item_code: (row.product.item_code as string | null) ?? null }
      : row.artwork ? {slug:"display:"+row.artwork, name:"3D Artwork", item_code:null} : null,
    versions: Array.isArray(row.design_versions) ? row.design_versions.length : 0,
  }));
}

export function useVisibleDesigns(userId: string | null, enabled = true) {
  return useQuery({
    queryKey: ["designer-studio-designs", userId],
    queryFn: fetchVisibleDesigns,
    enabled: !!userId && enabled,
  });
}
