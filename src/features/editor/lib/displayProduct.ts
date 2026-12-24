import { catalogue, loadDisplay, type DisplayModel } from "./displayGeometry";
import { examples } from "./artworkExamples";
import { ARTWORK_ANGLE } from "./materials/approvedPreview";
import { shadeArtwork } from "./materials/artworkSurface";
import { displayLayers } from "./displayLayers";
import type { EditorProduct } from "../hooks/useEditorProduct";
import type { PickerFinish } from "../hooks/useFinishOptions";
import profiles from "../../../../docs/project/WINC-10.json";

const names = [
  ["亮淺金","亮浅金"], ["亮鎳","亮镍"], ["槍色","枪色"], ["玫瑰金","玫瑰金"], ["古黃銅","古黄铜"],
  ["古紅銅","古红铜"], ["古銀","古银"], ["拉絲鎳","拉丝镍"], ["啞黑","哑黑"], ["珍珠鎳","珍珠镍"],
];

export const displayFinishes = Object.entries(profiles.finishes).map(([id,{recipe}], index) => ({
  id, cyc_code: String(index+1).padStart(2,"0"), marketing_name: id.slice(5).replace(/-/g," "),
  marketing_name_zh_hant:names[index][0], marketing_name_zh_hans:names[index][1],
  swatch_url:"/finish-previews/"+String(index+1).padStart(2,"0")+".webp?v=g",
  base_color_hex: recipe.baseColour, hex_approx: recipe.baseColour, metalness: recipe.metalness,
  roughness: recipe.roughness, anisotropy: recipe.anisotropy, clearcoat: recipe.clearcoat,
  clearcoat_roughness: recipe.coatRoughness, two_tone: false, is_public: true,
  process:null, surface:null, base_family:null, tone:null, effect:null, tint:null, coating:null, pattern:null,
} as PickerFinish));

export async function displayList(signal: AbortSignal,key?:string) {
  const list=await catalogue(signal);
  if(key && /^[a-f0-9]{16}$/.test(key) && !list.some(m=>m.key===key)){
    const {supabase}=await import("@/integrations/supabase/client");
    const {data}=await supabase.rpc("saved_surface",{k:key}).abortSignal(signal);
    if(data)list.push({...data as unknown as DisplayModel,pinnedOnly:true});
  }
  return list;
}

export function displayProduct(model: DisplayModel, size: number): EditorProduct {
  const id = "display:" + model.key;
  const reference = String(size);
  return {
    id, slug:id, item_code:model.productCode || "#"+model.id, name:model.productName || model.category+" · #"+model.id,
    model_storage_path:id, model_scale_status:"confirmed", model_scale_factor:size/24,
    model_scale_reference_variant_id:reference, model_branding_group_indices:[], model_branding_reference:null,
    is_metal:true, default_finish_id:displayFinishes[3].id, colours:[],
    size_variants:[{id:reference, size_label:null, size_ligne:null, size_primary_mm:size, is_default:true, sort_order:0}],
  };
}

export async function displayGroup(key: string, signal = new AbortController().signal, angle = ARTWORK_ANGLE, progress:(n:number)=>void=()=>{}) {
  const model = (await displayList(signal,key)).find(item => item.key === key);
  if (!model) throw Error("Artwork unavailable");
  const parts = await loadDisplay(model,signal,progress);
  try {
    const group = displayLayers(parts,model.layers,model.points);
    group.children.forEach((mesh,i)=>{mesh.userData.sourceParent=model.parents?.[i]});
    await shadeArtwork(group,angle,signal);
    return group;
  }
  finally { parts.forEach(g=>g.dispose()); }
}
