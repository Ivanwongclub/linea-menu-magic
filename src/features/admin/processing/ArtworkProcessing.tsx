import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { catalogue,loadDisplay } from "../../editor/lib/displayGeometry";
import { artworkAnalysis } from "./trial";
import {metric} from "../../editor/lib/trialIndex";
import { rulesSchema,storedRules } from "../../editor/lib/processingRules";
import type { Adapter,Entry,Item,Records } from "./catalogue";
import ProcessingDesk from "./ProcessingDesk";

export default function ArtworkProcessing({close,en}:{close:()=>void;en:boolean}){
  const {data,isError}=useQuery({
    queryKey:["artwork-processing",en],retry:false,gcTime:0,refetchOnWindowFocus:false,
    queryFn:async({signal})=>{
      const models=await catalogue(signal,"admin");
      const records:Records={};
      for(let from=0;;from+=500){
        const result=await supabase.from("artwork_processing").select("*")
          .order("model_key").order("stage").range(from,from+499).abortSignal(signal);
        if(result.error)throw result.error;
        for(const r of result.data){
          const row=records[r.model_key]??={};
          row[r.stage==="live"?"live":"draft"]={trial:metric.safeParse((r.rules as {trial?:unknown})?.trial).data as Entry["trial"],revision:r.revision,rules:rulesSchema.parse(r.rules),scale:1,path:r.model_key};
        }
        if(result.data.length<500)break;
      }
      const byKey=new Map(models.map(m=>[m.key,m]));
      const items:Item[]=models.map(m=>({id:m.key,path:m.key,scale:1,code:"#"+m.id,name:en?m.category.replace(/^[^ ]+ /,""):m.category.split(" ")[0],
        family:m.kind.toUpperCase(),artwork:true,parts:m.layers.length,trial:m.trial,review:!!m.missing||!!m.points.length}));
      const adapter:Adapter={
        async analyse(item,signal){
          const m=byKey.get(item.id)!;
          const parts=await loadDisplay(m,signal,()=>{});
          try{return artworkAnalysis(parts,m.layers);}
          finally{parts.forEach(p=>p.dispose());}
        },
        async save(item,rules,stage,revision,trial){
          if(!trial)throw Error("Missing trial");
          const values={revision:revision+1,rules:{...storedRules(rules),trial}};
          const db=supabase.from("artwork_processing");
          const result=await (revision?db.update(values).eq("model_key",item.id).eq("stage",stage).eq("revision",revision):
            db.insert({...values,model_key:item.id,stage})).select("revision").single();
          if(result.error)throw result.error;
          return {...values,trial,scale:1,path:item.id};
        }
      };
      return {items,adapter,initial:records};
    }
  });
  return data?<ProcessingDesk {...data} close={close} en={en}/>:<div><button onClick={close}>← {en?"Products":"產品"}</button>
    <p>{isError?(en?"Cannot load artwork rules. Check access and migration.":"無法讀取圖鑑加工區，請檢查權限及資料庫更新。"):"…"}</p></div>;
}
