import {useState,type RefObject} from "react";
import type {Group} from "three";
import {supabase} from "@/integrations/supabase/client";
import {useEditorStore} from "../store/useEditorStore";
import {exportFixedSceneImage} from "../lib/exportScene";
import {BALANCED_CALIBRATION_STUDIO} from "../lib/studioEnvironment";
import {normalizeRecipe} from "../lib/recipe";
import {useI18n} from "@/features/i18n/I18nProvider";

export function QuoteProof({root,id,disabled}:{root:RefObject<Group|null>;id:string;disabled:boolean}){
 const [busy,setBusy]=useState(false),[error,fail]=useState(false);
 const {language}=useI18n();
 const t=(en:string,tw:string,cn:string)=>language==="en"?en:language==="zh-Hans"?cn:tw;
 async function capture(){
   setBusy(true);fail(false);
   try{
     const state=useEditorStore.getState();
     const saved=await supabase.from("designs").select("draft_updated_at,draft_recipe").eq("id",id).single();
     if(!saved.data?.draft_updated_at||!root.current||state.hydratedFor!==id||
       JSON.stringify(normalizeRecipe(state.recipe))!==JSON.stringify(normalizeRecipe(saved.data.draft_recipe)))throw Error();
     const source=root.current;
     const photos:string[]=[];
     for(const view of ["front","back","side"] as const){
     if(source!==root.current||useEditorStore.getState().recipe!==state.recipe)throw Error();
     const {blob}=await exportFixedSceneImage(source,"proof","jpeg",view,BALANCED_CALIBRATION_STUDIO);
     const image=await createImageBitmap(blob);
     const canvas=document.createElement("canvas");
     canvas.width=canvas.height=420;
     canvas.getContext("2d")!.drawImage(image,0,0,420,420);image.close();
     if(useEditorStore.getState().recipe!==state.recipe)throw Error();
     photos.push(canvas.toDataURL("image/jpeg",.86));
     }
     const result=await supabase.rpc("attach_design_views",{d:id,stamp_at:saved.data.draft_updated_at,front_image:photos[0],back_image:photos[1],side_image:photos[2]});
     if(result.error||!result.data)throw Error();
     window.location.assign("/contact?design="+encodeURIComponent(id));
   }catch{fail(true)}finally{setBusy(false)}
 }
 return <span className="relative"><button className="px-2 h-7 text-xs border rounded-md" disabled={disabled||busy} onClick={capture}>{busy?"…":t("Quote with image","附圖詢價","附图询价")}</button>
 {error&&<span role="alert" className="absolute right-0 top-8 w-56 bg-white shadow p-2 text-xs">{t("Check production rules, wait for saving, then retry.","請核對規則，待儲存完成後重試。","请核对规则，待保存完成后重试。")}</span>}</span>
}
