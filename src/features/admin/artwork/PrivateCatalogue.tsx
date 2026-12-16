import { useQueryClient } from "@tanstack/react-query";
import ArtworkStudio,{type Source,type Review} from "./ArtworkStudio";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import Catalogue, { checkCards, type Card } from "./Catalogue";
import { digest } from "./intake";

export default function PrivateCatalogue({en}:{en:boolean}) {
  const client=useQueryClient();
  const [studio,setStudio]=useState<{source:Source;initial:Review[]}|null>(null);
  const [cards,setCards]=useState<Card[]>([]);
  const [draft,setDraft]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const t=(zh:string,eng:string)=>en?eng:zh;
  async function read(file?:File) {
    setBusy(true);
    setMessage("");
    setCards([]);
    setStudio(null);
    setDraft(false);
    try {
      if(file){
        if(file.size>8*1024*1024)throw Error("Size");
        setCards(checkCards(JSON.parse(await file.text())));
        setDraft(true);
        setMessage(t("本機預覽 · 尚未儲存","Local preview · unsaved"));
      }else{
        const {data,error}=await supabase.from("artwork_catalogues").select("cards")
          .order("created_at",{ascending:false}).limit(1).maybeSingle();
        if(error)throw error;
        if(data){
          const checked=checkCards(data.cards);
          const categories=await supabase.from("product_categories").select("id,name,name_zh_hant")
            .eq("is_active",true).order("sort_order");
          if(categories.error)throw categories.error;
          const models=new Map<string,string|null>();
          const initial:Review[]=[];
          for(let start=0;;start+=500){
            const {data:rows,error}=await supabase.from("artwork_intakes").select("files,product_id")
              .order("fingerprint").range(start,start+499);
            if(error)throw error;
            for(const row of rows){
              const first=Array.isArray(row.files)?row.files[0]:null;
              if(first && typeof first==="object" && "sha" in first && typeof first.sha==="string")
                models.set(first.sha,row.product_id||models.get(first.sha)||null);
            }
            if(rows.length<500)break;
          }
          for(let i=0;i<checked.length;i+=50){
            const reviews=await supabase.from("artwork_reviews").select("*").in("sha",checked.slice(i,i+50).map(c=>c.sha));
            if(reviews.error)throw reviews.error;
            initial.push(...reviews.data);
          }
          setStudio({initial,source:{
            categories:categories.data.map(c=>({id:c.id,name:en?c.name:c.name_zh_hant||c.name})),
            models,
            async load(sha){
              const response=await supabase.storage.from("artwork-originals").download("sha256/"+sha);
              if(response.error)throw response.error;
              return response.data.arrayBuffer();
            },
            async save(review,product){
              const result=await supabase.rpc("save_artwork_review",{
                p_sha:review.sha,p_category:review.category,p_subtype:review.subtype,
                p_finish:review.finish,p_revision:review.revision,p_name:product?.name??null,
                p_code:product?.code??null,p_category_id:product?.categoryId??null
              });
              if(result.error)throw result.error;
              if(product)void client.invalidateQueries({queryKey:["admin-products"]});
              return Array.isArray(result.data)?result.data[0]:result.data;
            }
          }});
          setCards(checked);
        }
        else setMessage(t("暫無圖鑑","No catalogue yet"));
      }
    }catch{
      setMessage(t("無法讀取，請檢查圖鑑格式、大小及權限。","Check the catalogue format, size and permissions."));
    }finally{setBusy(false);}
  }
  async function save(){
    if(!confirm(t("將分類、來源檔名及縮圖存入私人 CMS，成為最新圖鑑？","Save categories, source names and thumbnails as the latest private catalogue?")))return;
    setBusy(true);
    try {
      const hash=await digest(new TextEncoder().encode(JSON.stringify(cards)).buffer);
      const {error}=await supabase.from("artwork_catalogues").insert({digest:hash,cards});
      if(error)throw error;
      setDraft(false);
      await read();
    }catch{
      setMessage(t("未儲存，請檢查是否重複、過大或未獲授權。","Check for duplicates, size or access issues."));
    }finally{setBusy(false);}
  }
  return <details>
    <summary>{t("配件分類圖鑑 · 按工廠篩選","Hardware catalogue · filter by factory")}</summary>
    <div className="in-bar">
      <button disabled={busy} onClick={()=>read()}>{t("讀取最新圖鑑","Load latest")}</button>
      <label>{t("預覽 JSON 圖鑑","Preview catalogue JSON")}
        <input type="file" accept=".json" disabled={busy} onChange={e=>{
          const file=e.target.files?.[0];
          e.target.value="";
          if(file)void read(file);
        }}/>
      </label>
      {draft&&<button disabled={busy} onClick={save}>{t("儲存私人圖鑑","Save private catalogue")}</button>}
    </div>
    <p role="status">{busy?"…":message}</p>
    {studio?<ArtworkStudio cards={cards} en={en} {...studio}/>:!!cards.length&&<Catalogue cards={cards} en={en}/>}
  </details>;
}
