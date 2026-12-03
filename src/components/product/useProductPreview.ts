import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useEditorProductBySlug } from "@/features/editor/hooks/useEditorProduct";
import { useFinishOptions } from "@/features/editor/hooks/useFinishOptions";
import { useModelChoice } from "@/features/editor/hooks/useProductModelFormats";
import type { BaseColour } from "@/features/editor/lib/pantone";

export const PREVIEW_FINISHES = { matte: 0.65, satin: 0.34, gloss: 0.14 } as const;
export type PreviewFinish = keyof typeof PREVIEW_FINISHES;

export function useProductPreview(slug: string | null, legacyUrl: string | null, primaryPath?: string | null) {
  const { data: product } = useEditorProductBySlug(slug);
  const confirmed = product?.model_scale_status === "confirmed";
  const { data: finishes = [] } = useFinishOptions(product?.id ?? null, !!product?.is_metal);
  const choice = useModelChoice(product?.id, product?.model_storage_path, confirmed);
  const path = choice.alternate?.storage_path ?? product?.model_storage_path ?? primaryPath ?? null;
  const url = path ? supabase.storage.from("product-models").getPublicUrl(path).data.publicUrl : legacyUrl;
  const [colourId, setColourId] = useState<string | null>(null);
  const [custom, setCustom] = useState<BaseColour | null>(null);
  const [finishId, setFinishId] = useState<string | null>();
  const [surface, setSurface] = useState<PreviewFinish | null>(null);
  useEffect(() => {
    setColourId(null);
    setCustom(null);
    setFinishId(undefined);
    setSurface(null);
  }, [slug]);
  const colours = product?.colours ?? [];
  const selectedColour = colours.find((colour) => colour.id === colourId) ?? colours[0];
  const finish = finishes.find((option) => option.id === (finishId === undefined ? product?.default_finish_id : finishId)) ?? null;
  return {
    url, choice, colours, selectedColour, custom, finish, finishes, surface,
    selectColour: (id: string) => { setColourId(id); setCustom(null); },
    setCustom, setFinishId, setSurface,
  };
}
