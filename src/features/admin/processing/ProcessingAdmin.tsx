import { useState } from "react";
import ArtworkProcessing from "./ArtworkProcessing";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { loadCatalogueModel } from "../../editor/lib/catalogueModel";
import { rulesSchema } from "../../editor/lib/processingRules";
import type { AdminProductRow } from "../hooks/useAdminProducts";
import type { Adapter, Records } from "./catalogue";
import ProcessingDesk from "./ProcessingDesk";

const adapter: Adapter = {
  async load(item,signal) {
    const url = supabase.storage.from("product-models").getPublicUrl(item.path!).data.publicUrl;
    return loadCatalogueModel(url,signal);
  },
  async save(item,rules,stage,revision) {
    const values = { storage_path:item.path!, scale_factor:item.scale!, revision:revision+1, rules:rulesSchema.parse(rules) };
    const db = supabase.from("product_processing_rules");
    const query = revision ? db.update(values).eq("product_id",item.id).eq("stage",stage).eq("revision",revision)
      : db.insert({...values,product_id:item.id,stage});
    const {error} = await query.select("revision").single();
    if (error) throw error;
    return {path:item.path!,scale:item.scale!,revision:revision+1,rules};
  },
};

export default function ProcessingAdmin(props:{products:AdminProductRow[];close:()=>void;en:boolean}) {
  const [artwork,set]=useState(true);
  const {en}=props;
  if(artwork)return <><button className="underline mb-3" onClick={()=>set(false)}>{en?"Switch to product SKUs":"切換至產品貨號"}</button><ArtworkProcessing en={en} close={props.close}/></>;
  return <><button className="underline mb-3" onClick={()=>set(true)}>{en?"Switch to 3D artwork":"切換至 3D 圖鑑"}</button><ProductProcessing {...props}/></>;
}

function ProductProcessing({products,close,en}:{products:AdminProductRow[];close:()=>void;en:boolean}) {
  const { data, isError, isFetching } = useQuery({
    queryKey:["processing-admin"], retry:false, gcTime:0, refetchOnWindowFocus:false,
    queryFn:async()=>{
      const entries: Records = {};
      for(let from=0;;from+=500) {
        const {data,error} = await supabase.from("product_processing_rules")
          .select("product_id,stage,storage_path,scale_factor,rules,revision")
          .order("product_id").order("stage").range(from,from+499);
        if(error) throw error;
        for(const row of data) {
          const saved: Records[string] = entries[row.product_id] ??= {};
          saved[row.stage==="live"?"live":"draft"] = {path:row.storage_path, scale:row.scale_factor,
            revision:row.revision, rules:rulesSchema.parse(row.rules)};
        }
        if(data.length<500) return entries;
      }
    }
  });
  if(!data || isError) return <div><button onClick={close}>← {en?"Products":"產品"}</button>
    <p>{isFetching?"…":en?"Cannot load regions. Check access and database migration.":"無法讀取加工區，請檢查權限及資料庫更新。"}</p></div>;
  return <ProcessingDesk initial={data} adapter={adapter} en={en} close={close}
    items={products.map(p=>({id:p.id,code:p.item_code || p.slug,name:p.name,path:p.modelPath??null,
      scale:p.modelScale??null,family:p.primary_category?.name??""}))}/>;
}
