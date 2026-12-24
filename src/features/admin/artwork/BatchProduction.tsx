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
 const [target,scope]=useState("all"),[note,say]=useState(""),[undo,remember]=useState(()=>sessionStorage.getItem("production-undo"));
 const matches=(g:StructureGroup)=>target==="all"||target==="custom:"+g.customType&&!!g.customType||target===g.partType;
 const ready=plans.filter(p=>!p.note);
 async function run(write:boolean,restore=false){
   setBusy(true);lock(true);say("");
   try{
    if(write){
      if(restore&&!undo)return;
      const {data:id,error}=await supabase.rpc("production_batch",restore?{restore_id:undo!}:{changes:ready.map(p=>({key:p.model.key,revision:p.revision,layout:p.layout.map(g=>({...g}))}))});
      if(error||!id)throw Error();
      if(restore)sessionStorage.removeItem("production-undo");else sessionStorage.setItem("production-undo",id);
      remember(restore?null:id);
      say(restore?t("已整批還原","Batch restored","已整批还原"):t("已儲存","Saved","已保存")+" · "+ready.length);
      setPlans([]);
      await cache.invalidateQueries({queryKey:["display-structure"]});
      return;
    }
    const results:Plan[]=[];
    for(const model of list.filter(m=>keys.includes(m.key))){
     const plan:Plan={model,layout:[],revision:0,note:""};
     try{
       const row=await readStructure(model.key,model.layers.length,new AbortController().signal);
       plan.revision=row.revision;
       if(!row.groups||model.missing||model.points.length)plan.note=t("請先覆核及儲存結構","Review and save structure first","请先复核并保存结构");
       else if(!row.groups.some(matches))plan.note=t("沒有相符類型","No matching type","没有相符类型");
       else if(row.groups.some(g=>g.policy&&(matches(g)||preset.mode==="linked"&&g.policy.mode==="linked"&&g.policy.link===preset.link)))plan.note=t("保留已有規則","Existing rules protected","保留已有规则");
       else plan.layout=row.groups.map(g=>matches(g)?{...g,policy:preset}:g);
     }catch{plan.note=t("請重新核對","Review again","请重新核对")}
     results.push(plan);
    }
    setPlans(results);
   }catch{say(t("整批未更改，請重新核對版本及權限","No changes. Review versions and access.","整批未更改，请重新核对版本及权限"));setPlans([])}
   finally{setBusy(false);lock(false)}
 }
 return <details className="rounded border p-3"><summary className="cursor-pointer font-semibold">{t("批量生產模板","Batch production templates","批量生产模板")}</summary>
 <fieldset disabled={busy||disabled} className="space-y-2">
 <p>{t("只修改相符組別，保留已有規則。可還原本分頁最近一次操作。","Only matching groups change. Existing rules are protected. Undo the last batch in this tab.","只修改相符组别，保留已有规则。可还原本分页最近一次操作。")}</p>
 <select className="border p-2" value={target} onChange={e=>{scope(e.target.value);setPlans([]);say("")}}>
 <option value="all">{t("全部類型","All types","全部类型")}</option><option value="metal">{t("金屬","Metal","金属")}</option><option value="gem">{t("飾石","Gemstone","饰石")}</option><option value="trim">{t("其他裝飾","Other trim","其他装饰")}</option>
 {data.filter(x=>x.kind==="type").map(x=><option key={x.name} value={"custom:"+x.name}>{x.name}</option>)}</select>
 <select className="border p-2" value={name} onChange={e=>{setName(e.target.value);setPlans([])}}><option value="">{t("選擇模板","Select template","选择模板")}</option>{data.filter(x=>x.kind==="template").map(x=><option key={x.name}>{x.name}</option>)}</select>
 <div className="grid grid-cols-3 md:grid-cols-6 max-h-32 overflow-auto">{list.map(m=><label key={m.key}><input type="checkbox" checked={keys.includes(m.key)} onChange={e=>{select(e.target.checked?[...keys,m.key]:keys.filter(k=>k!==m.key));setPlans([])}}/> #{m.id}</label>)}</div>
 <button className="border p-2" disabled={!keys.length||!validPolicy(preset)} onClick={()=>run(false)}>{t("核對","Review","核对")} · {keys.length}</button>
 <button className="border p-2 disabled:opacity-40" disabled={!ready.length} onClick={()=>run(true)}>{t("確認套用","Confirm & apply","确认应用")} · {ready.length}</button>
 {undo&&<button className="border p-2" onClick={()=>{if(confirm(t("還原上次套用的整批規則？","Restore the last batch?","还原上次应用的整批规则？")))void run(true,true)}}>{t("整批還原","Undo last batch","整批还原")}</button>}
 <strong role="status">{note}</strong><div className="max-h-32 overflow-auto">{plans.map(p=><p key={p.model.key}>#{p.model.id} · {p.note||p.layout.filter(matches).map(g=>g.name+" × "+g.indices.length).join(" / ")}</p>)}</div>
 </fieldset></details>
}
