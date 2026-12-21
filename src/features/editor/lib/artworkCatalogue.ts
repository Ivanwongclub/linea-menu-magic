import type { EditorProduct } from "../hooks/useEditorProduct";
import { emptyRecipe } from "./recipe";
import type { DisplayModel } from "./displayGeometry";
import trials from "./artworkTrials.json";

// A measured catalogue preview for WINC and a 5:4 diamond at 24 mm.
// Never feed these results back into placement or production permissions.
type Trial = { size: number; face: string; logo: number };
export const results: Record<string, Trial> = trials;

export function matchesTrial(model:DisplayModel, intent:string) {
  if (!intent) return true;
  const row=results[model.key];
  if (!row) return false;
  if (intent==="logo") return row.logo===24;
  if (intent==="adjust") return row.size!==24;
  return row.size===24 && (intent==="text" || row.face==="front");
}

export function originalArtwork(product: EditorProduct) {
  return { ...emptyRecipe(), artwork_key: product.id.slice(8),
    size_variant_id: product.size_variants[0].id, finish_id: product.default_finish_id };
}
