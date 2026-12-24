import {useState} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {readStructure} from "../../editor/hooks/useStructure";
import {validPolicy,type Policy} from "../../editor/lib/productionPolicy";
import {type StructureGroup} from "../../editor/lib/structureLayout";
import {usePresets} from "./Production";
import {type BatchModel} from "./batchReview";
import {useArtworkText} from "./useArtworkText";

type Plan={model:BatchModel;revision:number;layout:StructureGroup[];note:string};
export function BatchProduction({list,en,lock,disabled}:{list:BatchModel[];en:boolean;lock:(v:boolean)=>void;disabled:boolean}){
 const t=useArtworkText(en),cache=useQueryClient(),{data=[]}=usePresets();
 const [name,setName]=useState(""),[keys,select]=useState<string[]>([]),[plans,setPlans]=useState<Plan[]>([]),[busy,setBusy]=useState(false);
 const preset=data.find(x=>x.kind==="template"&&x.name===name)?.config as unknown as Policy;
 const ready=plans.filter(p=>!p.note);
 async function run(write:boolean){
   setBusy(true);lock(true);
   const results:Plan[]=[];
   try{
    for(const model of list.filter(m=>keys.includes(m.key))){
     let plan:Plan={model,layout:[],revision:0,note:""};
     try{
      if(write){
       const previous=plans.find(p=>p.model.key===model.key);
       if(!previous)throw Error();
       plan={...previous};
       if(!plan.note){
        const {error,data}=await supabase.rpc("save_artwork_structure",{k:model.key,parts:model.layers.length,layout:plan.layout.map(g=>({...g})),expected:plan.revision});
        if(error||!data)throw Error();
        plan.note=t("已儲存","Saved","已保存");
       }
      }else{
       const row=await readStructure(model.key,model.layers.length,new AbortController().signal);
       plan.revision=row.revision;
       if(!row.groups||model.missing||model.points.length)plan.note=t("請先覆核及儲存結構","Review and save structure first","请先复核并保存结构");
       else if(row.groups.some(g=>g.policy))plan.note=t("保留已有規則","Existing rules protected","保留已有规则");
       else plan.layout=row.groups.map(g=>({...g,policy:preset}));
      }
     }catch{plan.note=t("未儲存，請重新核對","Not saved · review again","未保存，请重新核对")}
     results.push(plan);
    }
    setPlans(results);
    if(write)await cache.invalidateQueries({queryKey:["display-structure"]});
   }finally{setBusy(false);lock(false)}
 }
 return <details className="rounded border p-3"><summary className="cursor-pointer font-semibold">{t("批量生產模板","Batch production templates","批量生产模板")}</summary>
 <fieldset disabled={busy||disabled} className="space-y-2">
 <p>{t("套用至各款全部組別，已有規則的款式會略過。","Applies to all groups per model. Models with existing rules are skipped.","应用至各款全部组别，已有规则的款式会跳过。")}</p>
 <select className="border p-2" value={name} onChange={e=>{setName(e.target.value);setPlans([])}}><option value="">{t("選擇模板","Select template","选择模板")}</option>{data.filter(x=>x.kind==="template").map(x=><option key={x.name}>{x.name}</option>)}</select>
 <div className="grid grid-cols-3 md:grid-cols-6 max-h-32 overflow-auto">{list.map(m=><label key={m.key}><input type="checkbox" checked={keys.includes(m.key)} onChange={e=>{select(e.target.checked?[...keys,m.key]:keys.filter(k=>k!==m.key));setPlans([])}}/> #{m.id}</label>)}</div>
 <button className="border p-2" disabled={!keys.length||!validPolicy(preset)} onClick={()=>run(false)}>{t("核對","Review","核对")} · {keys.length}</button>
 <button className="border p-2 disabled:opacity-40" disabled={!ready.length} onClick={()=>run(true)}>{t("確認套用","Confirm & apply","确认应用")} · {ready.length}</button>
 <div role="status" className="max-h-32 overflow-auto">{plans.map(p=><p key={p.model.key}>#{p.model.id} · {p.note||p.layout.map(g=>g.name+" × "+g.indices.length).join(" / ")}</p>)}</div>
 </fieldset></details>
}
