import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { modelFormat, type ModelFormat } from "../lib/catalogueModel";

export type StoredModelFormat = Tables<"product_model_formats">;
export const modelFormatsKey = (productId?: string | null) => ["product-model-formats", productId];
const preferenceKey = (productId: string) => `designer-studio:model-format:${productId}`;

function readPreference(productId?: string) {
  try {
    return productId ? localStorage.getItem(preferenceKey(productId)) : null;
  } catch {
    return null;
  }
}

export function useProductModelFormats(productId?: string | null) {
  return useQuery({
    queryKey: modelFormatsKey(productId),
    enabled: !!productId,
    queryFn: async () => {
      const { data, error } = await supabase.from("product_model_formats").select("*").eq("product_id", productId!);
      if (error) throw error;
      return data;
    },
  });
}

export function useModelChoice(productId: string | undefined, primaryPath: string | null | undefined, confirmed: boolean) {
  const formatsQuery = useProductModelFormats(confirmed && primaryPath && !primaryPath.startsWith("display:") ? productId : undefined);
  const { data } = formatsQuery;
  const [selection, setSelection] = useState<{ productId?: string; format: ModelFormat }>();
  const primary = primaryPath && !primaryPath.startsWith("display:") ? modelFormat(primaryPath) : undefined;
  const alternates = confirmed && primaryPath
    ? (data ?? []).filter((row) => row.primary_storage_path === primaryPath && row.scale_factor != null && row.format !== primary)
    : [];
  const selected = selection?.productId === productId ? selection?.format : readPreference(productId);
  const alternate = alternates.find((row) => row.format === selected);
  const formats = primary && primaryPath
    ? [{ format: primary, path: primaryPath }, ...alternates.map((row) => ({ format: modelFormat(row.storage_path), path: row.storage_path }))]
    : [];
  return {
    formats,
    active: alternate ? modelFormat(alternate.storage_path) : primary,
    alternate,
    formatsUnavailable: formatsQuery.isError,
    select: (format: ModelFormat) => {
      setSelection({ productId, format });
      if (productId) {
        try { localStorage.setItem(preferenceKey(productId), format); } catch { /* local preference is optional */ }
      }
    },
  };
}
