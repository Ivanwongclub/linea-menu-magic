import {useState} from "react";
import {useNavigate} from "react-router-dom";
import {supabase} from "@/integrations/supabase/client";
import type {Json} from "@/integrations/supabase/types";
import {useEditorStore} from "../store/useEditorStore";
import {productionDefaults,reviewProduction} from "../lib/productionPolicy";
import {useI18n} from "@/features/i18n/I18nProvider";

export function RepairCopy(){
 const id=useEditorStore(s=>s.hydratedFor);
 const [busy,set]=useState(false),[failed,fail]=useState(false);
 const nav=useNavigate(),{language}=useI18n();
 const t=(en:string,tw:string,cn:string)=>language==="en"?en:language==="zh-Hans"?cn:tw;
 if(!id||!/^[-a-f0-9]{36}$/.test(id))return null;
 async function copy(){
   const {recipe,manufacturing}=useEditorStore.getState();
   if(!id||!manufacturing||manufacturing.key!==recipe.artwork_key)return;
   set(true);fail(false);
   try{
     const {data}=await supabase.from("designs").select("owner_id,name,brand_id,product_id").eq("id",id).single();
     const next=productionDefaults({...recipe,base_colour:undefined,base_gradient:undefined,base_colour_hex:undefined,base_opacity:undefined,colour_id:null,
       part_colours:{},part_gradients:{},part_finishes:{},hidden_groups:[],finish_id:null,paint_groups:[],zones:[]},manufacturing.groups);
     if(!data||reviewProduction(next,manufacturing.groups))throw Error();
     const saved=await supabase.from("designs").insert({...data,name:data.name.slice(0,75)+t(" · Copy"," · 副本"," · 副本"),draft_recipe:next as unknown as Json,draft_updated_at:new Date().toISOString()}).select("id").single();
     if(!saved.data)throw Error();
     nav("/designer-studio/editor/"+saved.data.id);
   }catch{fail(true)}finally{set(false)}
 }
 return <div className="space-y-1">
 <p>{t("Keep the original. A copy resets colours, finishes, hidden parts, paint groups and zones. Text and logos must pass review.","保留原稿。副本會重設顏色、表面處理、隱藏部件、填色群組及區域。圖文需通過覆核。","保留原稿。副本会重设颜色、表面处理、隐藏部件、填色组及区域。图文需通过复核。")}</p>
 <button disabled={busy} className="border rounded p-2" onClick={copy}>{t("Create compliant copy","建立合規副本","创建合规副本")}</button>
 {failed&&<p role="alert">{t("Check text, logo placement and access.","請檢查圖文位置及權限。","请检查图文位置及权限。")}</p>}</div>
}
