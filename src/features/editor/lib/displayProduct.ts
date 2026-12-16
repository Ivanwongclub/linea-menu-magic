import { catalogue, loadDisplay, type DisplayModel } from "./displayGeometry";
import { examples } from "./artworkExamples";
import { displayLayers } from "./displayLayers";
import type { EditorProduct } from "../hooks/useEditorProduct";
import type { PickerFinish } from "../hooks/useFinishOptions";
import profiles from "../../../../docs/project/WINC-10.json";

export const displayFinishes = Object.entries(profiles.finishes).map(([id,{recipe}], index) => ({
  id, cyc_code: String(index+1).padStart(2,"0"), marketing_name: id.slice(5).replace(/-/g," "),
  base_color_hex: recipe.baseColour, hex_approx: recipe.baseColour, metalness: recipe.metalness,
  roughness: recipe.roughness, anisotropy: recipe.anisotropy, clearcoat: recipe.clearcoat,
  clearcoat_roughness: recipe.coatRoughness, two_tone: false, is_public: true,
  process:null, surface:null, base_family:null, tone:null, effect:null, tint:null, coating:null, pattern:null,
} as PickerFinish));

export async function displayList(signal: AbortSignal) {
  return [...await catalogue(signal), ...examples];
}

export function displayProduct(model: DisplayModel, size: number): EditorProduct {
  const id = "display:" + model.key;
  const reference = String(size);
  return {
    id, slug:id, item_code:"#"+model.id, name:model.category+" · #"+model.id,
    model_storage_path:id, model_scale_status:"confirmed", model_scale_factor:size/24,
    model_scale_reference_variant_id:reference, model_branding_group_indices:[], model_branding_reference:null,
    is_metal:true, default_finish_id:displayFinishes[3].id, colours:[],
    size_variants:[{id:reference, size_label:null, size_ligne:null, size_primary_mm:size, is_default:true, sort_order:0}],
  };
}

export async function displayGroup(key: string) {
  const signal = new AbortController().signal;
  const model = (await displayList(signal)).find(item => item.key === key);
  if (!model) throw Error("Artwork unavailable");
  const parts = await loadDisplay(model,signal,()=>{});
  try { return displayLayers(parts,model.layers,model.points); }
  finally { parts.forEach(g=>g.dispose()); }
}
