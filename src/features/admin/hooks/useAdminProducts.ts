import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { model3DState, type Model3DState } from "@/features/products/utils/model3d";

export type AdminProductStatus = "draft" | "active" | "archived";

export interface AdminProductRow {
  missing?:number[];
  thumbnail_url?:string|null;
  name_zh_hant?:string|null;
  name_zh_hans?:string|null;
  id: string;
  item_code: string | null;
  name: string;
  slug: string;
  status: AdminProductStatus | string;
  is_public: boolean;
  brand_id: string | null;
  brand_name: string | null;
  material_id: string | null;
  material_name: string | null;
  primary_category: { id: string; name: string; family_id: string | null } | null;
  updated_at: string;
  /** 5b R2: does this row have a model, and has its scale been confirmed? */
  model_3d: Model3DState;
  modelPath?: string | null;
  modelScale?: number | null;
}

interface RawRow {
  description:string|null;description_en:string|null;description_zh_hant:string|null;description_zh_hans:string|null;size_text:string|null;origin:string|null;material_content:string|null;
  artwork_key:string|null;
  thumbnail_url:string|null;
  name_zh_hant:string|null;
  name_zh_hans:string|null;
  id: string;
  item_code: string | null;
  name: string;
  slug: string;
  status: string;
  is_public: boolean;
  brand_id: string | null;
  material_id: string | null;
  updated_at: string;
  model_storage_path: string | null;
  model_scale_status: string | null;
  model_scale_factor: number | null;
  brands: { id: string; name: string } | null;
  material: { id: string; name: string } | null;
  product_category_map: {
    is_primary: boolean;
    product_categories: { id: string; name: string; family_id: string | null } | null;
  }[];
}

const QUERY_KEY = ["admin-products"] as const;
const FETCH_PAGE_SIZE = 500;

/**
 * Admin-side product listing. Deliberately NOT the storefront `useProducts`
 * hook — that one hard-filters `status = 'active'`, which is exactly the
 * thing an editor needs to see past. Catalogue editors read every row via
 * RLS, brand-owned (customer catalogue) rows included, so the brand comes
 * back with each row to keep them distinguishable in the list.
 */
export function useAdminProducts() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async (): Promise<AdminProductRow[]> => {
      const selection = `
          id, description, description_en, description_zh_hant, description_zh_hans, size_text, origin, material_content, artwork_key, thumbnail_url, name_zh_hant, name_zh_hans, item_code, name, slug, status, is_public, brand_id, material_id, updated_at,
          model_storage_path, model_scale_status, model_scale_factor,
          brands:brand_id ( id, name ),
          material:material_id ( id, name ),
          product_category_map ( is_primary, product_categories ( id, name, family_id ) )
        `;
      const rawRows: RawRow[] = [];
      let offset = 0;
      while (true) {
        const { data, error } = await supabase
          .from("products")
          .select(selection)
          .order("updated_at", { ascending: false })
          .order("id", { ascending: true })
          .range(offset, offset + FETCH_PAGE_SIZE - 1);
        if (error) throw error;
        const page = (data ?? []) as unknown as RawRow[];
        rawRows.push(...page);
        if (page.length < FETCH_PAGE_SIZE) break;
        offset += page.length;
      }

      // Distinct on product id — the count and the list must both reflect
      // products, never product×category pairs.
      const byId = new Map<string, AdminProductRow>();
      for (const row of rawRows) {
        if (byId.has(row.id)) continue;
        // Primary category, falling back to the first mapped one — same
        // convention as the storefront's transformProduct().
        const maps = row.product_category_map ?? [];
        const primary = maps.find((m) => m.is_primary)?.product_categories ?? maps[0]?.product_categories ?? null;
        byId.set(row.id, {
          missing:[row.name,row.name_zh_hant,row.name_zh_hans,row.description||row.description_en,row.description_zh_hant,row.description_zh_hans,primary?.id,row.size_text,row.material_id||row.material_content,row.origin,row.thumbnail_url].flatMap((v,i)=>v?.trim()?[]:[i]),
          id: row.id,
          item_code: row.item_code,
          name: row.name, thumbnail_url:row.thumbnail_url,name_zh_hant:row.name_zh_hant,name_zh_hans:row.name_zh_hans,
          slug: row.slug,
          status: row.status,
          is_public: row.is_public,
          brand_id: row.brand_id,
          brand_name: row.brands?.name ?? null,
          material_id: row.material_id,
          material_name: row.material?.name ?? null,
          primary_category: primary,
          updated_at: row.updated_at,
          model_3d: row.artwork_key?"ready":model3DState(row),
          modelPath: row.model_storage_path,
          modelScale: row.model_scale_status === "confirmed" ? row.model_scale_factor : null,
        });
      }
      return [...byId.values()];
    },
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });

  const setStatus = useMutation({
    mutationFn: async ({ ids, status }: { ids: string[]; status: AdminProductStatus }) => {
      const { error } = await supabase.from("products").update({ status }).in("id", ids);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  /** Publish = status 'active' AND is_public true — what actually makes a house product visible. */
  const publish = useMutation({
    mutationFn: async ({ ids }: { ids: string[] }) => {
      const { error } = await supabase
        .from("products")
        .update({ status: "active", is_public: true })
        .in("id", ids);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  return { query, setStatus, publish };
}
