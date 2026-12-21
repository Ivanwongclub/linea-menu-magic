import type { EditorProduct } from "../hooks/useEditorProduct";
import { emptyRecipe } from "./recipe";
export {matchesTrial} from "./trialIndex";

export function originalArtwork(product: EditorProduct) {
  return { ...emptyRecipe(), artwork_key: product.id.slice(8),
    size_variant_id: product.size_variants[0].id, finish_id: product.default_finish_id };
}
