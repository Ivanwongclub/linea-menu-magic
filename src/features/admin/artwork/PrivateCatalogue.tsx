import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import Catalogue, { checkCards, type Card } from "./Catalogue";
import { digest } from "./intake";

export default function PrivateCatalogue({en}:{en:boolean}) {
  const [cards,setCards]=useState<Card[]>([]);
  const [draft,setDraft]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const t=(zh:string,eng:string)=>en?eng:zh;
  async function read(file?:File) {
    setBusy(true);
    setMessage("");
    setCards([]);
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
        if(data)setCards(checkCards(data.cards));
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
      setMessage(t("已儲存私人圖鑑","Private catalogue saved"));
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
    {!!cards.length&&<Catalogue cards={cards} en={en}/>}
  </details>;
}
