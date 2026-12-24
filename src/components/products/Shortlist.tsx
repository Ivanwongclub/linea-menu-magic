import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Heart, ClipboardList, History, Trash2 } from "lucide-react";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useAuth } from "@/features/auth/AuthProvider";
import { useI18n } from "@/features/i18n/I18nProvider";
import { supabase } from "@/integrations/supabase/client";
import { localizedName } from "@/features/admin/lib/localize";
import { CatalogueImage } from "@/features/images/CatalogueImage";

type Selection = Record<string,string>;
function read(key:string):Selection {
  try { return JSON.parse(localStorage.getItem(key)||"{}") || {}; } catch { return {}; }
}
export function useShortlist(){
  const {session}=useAuth();
  const {language}=useI18n();
  const t=(a:string,b:string,c:string)=>language==="en"?a:language==="zh-Hant"?b:c;
  const scope="winc.shortlist."+ (session?.user.id || "guest");
  const [current,set]=useState(()=>({scope,values:read(scope)}));
  const values=current.scope===scope?current.values:read(scope);
  const ids=Object.keys(values);
  const update=(id:string,qty?:string)=>{
    const next={...values};
    if(qty===undefined)delete next[id]; else next[id]=qty;
    set({scope,values:next});
    try{localStorage.setItem(scope,JSON.stringify(next))}catch{/* session only */}
  };
  const {data:rows=[],isLoading,error}=useQuery({
    queryKey:["shortlist",scope,ids],
    enabled:ids.length>0, gcTime:0,refetchOnMount:"always",
    queryFn:async()=>{
      const {data,error}=await supabase.from("products")
        .select("id,item_code,slug,name,name_zh_hant,name_zh_hans,thumbnail_url")
        .eq("status","active").eq("is_public",true).in("id",ids).order("item_code");
      if(error)throw error;
      return data;
    }
  });
  const total=rows.reduce((n,r)=>n+Number(values[r.id]),0);
  const codes=rows.map(r=>r.item_code).join(", ");
  const lines=rows.map(r=>r.item_code+" × "+values[r.id]).join("\n");
  const valid=!error && rows.length>0 && rows.length===ids.length && codes.length<=200 && total<=100000000 &&
    rows.every(r=>r.item_code && /^[1-9]\d*$/.test(values[r.id]));
  return {t,values,ids,update,rows,total,codes,lines,valid,isLoading,error,language,session};
}
type List=ReturnType<typeof useShortlist>;
export function Items({list}:{list:List}){
  const {t,rows,values,update,ids,language}=list;
  if(list.isLoading)return <p>…</p>;
  return <div className="space-y-2">
    {!ids.length && <p>{t("Save products with the heart icon.","按心形收藏產品。","点击心形收藏产品。")}</p>}
    {ids.map(id=>{
      const row=rows.find(r=>r.id===id);
      return <div key={id} className="flex gap-2 items-center border-b py-2">
        {row?.thumbnail_url && <CatalogueImage src={row.thumbnail_url} alt="" className="w-12 h-12 object-contain"/>}
        <div className="flex-1 min-w-0 break-words">{row?<Link to={"/products/"+row.slug}>{localizedName(row,language)}<small className="block">{row.item_code}</small></Link>:t("Unavailable","暫未提供","暂未提供")}</div>
        <label className="text-xs">{t("Qty","數量","数量")}
          <input required min={1} max={100000000} type="number" inputMode="numeric" className="block w-20 border p-2 text-base"
            value={values[id]} onChange={e=>update(id,e.target.value)}/>
        </label>
        <button type="button" className="p-2" aria-label={t("Remove","移除","移除")+" "+(row?.item_code||"")} onClick={()=>update(id)}><Trash2 size={16}/></button>
      </div>
    })}
    {ids.length>0 && <p role="status">{list.valid?t("Total","共","共")+" "+list.total+t(" pcs"," 件"," 件"):t("Check availability and quantities, or split a large list.","請檢查供應及數量，清單過長請分批。","请检查供应及数量，清单过长请分批。")}</p>}
  </div>
}
export function Shortlist({list}:{list:List}){
  const {t,ids}=list;
  const tracking="/designer-studio/enquiries";
  const receipts: {ref:string;key:string}[]=[];
  if(!list.session){
    try {
      for(const id of Object.keys(sessionStorage)){
        if(!/^winc\.receipt\.WC-\d+$/.test(id))continue;
        const key=sessionStorage.getItem(id);
        if(key && /^[a-f0-9-]{36}$/.test(key))receipts.push({ref:id.slice(13),key});
      }
    }catch{ /* Browser storage is optional. */ }
  }
  return <Sheet>
    <SheetTrigger className="inline-flex items-center gap-1 border px-2 h-10 whitespace-nowrap text-xs">
      <Heart size={15}/>{t("Saved","收藏","收藏")} {ids.length}
    </SheetTrigger>
    <SheetContent className="flex flex-col text-sm">
      <SheetTitle>{t("Saved products","收藏清單","收藏清单")}</SheetTitle>
      <div className="overflow-auto flex-1"><Items list={list}/></div>
      {list.valid && <Link className="flex gap-2 justify-center bg-foreground text-background py-3" to="/contact?list=1">
        <ClipboardList size={16}/>{t("Request a quote","合併詢價","合并询价")} ({ids.length})</Link>}
      {receipts.length>0 && <div className="max-h-32 overflow-y-auto">
        <strong>{t("Enquiries in this tab","本分頁的詢價","本标签页的询价")}</strong>
        {receipts.map(r=><Link className="block underline py-2" key={r.ref} to={tracking+"#"+r.key}>{r.ref}</Link>)}
      </div>}
      <Link className="flex gap-2 justify-center py-2" to={tracking}><History size={16}/>{t("Track enquiries","跟進詢價","跟进询价")}</Link>
    </SheetContent>
  </Sheet>
}
