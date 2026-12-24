import {useContext,useRef,useState} from "react";
import {Dialog,DialogContent,DialogTitle,DialogTrigger} from "@/components/ui/dialog";
import {useI18n} from "@/features/i18n/I18nProvider";
import {QuoteAccess} from "./Quotation";
import type {Ticket} from "./Sales";
import {finishSummary} from "./finishSummary";
import {decorationDetails} from "./decorationDetails";

function useLabels(){
 const {language}=useI18n();
 return (en:string,tw:string,cn=tw)=>language==="en"?en:language==="zh-Hans"?cn:tw;
}
export function DesignViews({snapshot:s,compact=false}:{snapshot:NonNullable<Ticket["snapshot"]>;compact?:boolean}){
 const t=useLabels();
 return <div style={{display:"flex",gap:6,flexWrap:"wrap",breakInside:"avoid"}}>
 {[[t("Front","正面"),s.proof],[t("Back","背面"),s.angles?.back],[t("Right","右側","右侧"),s.angles?.side]].map(([label,url])=>url&&
 <figure key={label} style={{textAlign:"center",fontSize:11,margin:0}}><img src={url} alt={label} width={compact?86:145} height={compact?86:145} style={{maxWidth:"100%"}}/><figcaption>{label}</figcaption></figure>)}
 </div>
}
export function Specification({ticket:r,staff}:{ticket:Ticket;staff:boolean}){
 const t=useLabels(),verify=useContext(QuoteAccess);
 const [open,show]=useState(false),[failed,fail]=useState(false);
 const sheet=useRef<HTMLDivElement>(null);
 const s=r.snapshot,lock=s?.signoff;
 if(!s)return null;
 const order=r.events.find(e=>e.kind==="ordered")?.data.text;
 const marks=decorationDetails(s.recipe?.layers??[],s.recipe?.hidden_groups);
 const ref=lock?.design??s.proofVersion??r.id;
 async function download(){
   try{
    if(!staff||!await verify())throw Error();
    const {orderPackage}=await import("./orderPackage");
    const file=new Blob([new Uint8Array(orderPackage(r))],{type:"application/zip"});
    const a=document.createElement("a");
    a.href=URL.createObjectURL(file);a.download=order+"-design.zip";
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000);
   }catch{fail(true)}
 }
 async function print(){
   if(!sheet.current||!await verify()){show(false);fail(true);return}
   const f=document.createElement("iframe");
   f.style.cssText="position:fixed;left:-9999px;top:0;width:210mm;height:297mm;border:0";
   document.body.append(f);
   const w=f.contentWindow!,doc=w.document;
   doc.title=order??r.ref;
   doc.body.append(sheet.current.cloneNode(true));
   const remove=()=>f.remove();
   w.addEventListener("afterprint",remove,{once:true});setTimeout(remove,120000);
   try{await Promise.all(Array.from(doc.images).map(i=>i.decode()));w.print()}catch{remove();fail(true)}
 }
 return <div className="space-y-2 my-2">
  <p className="text-xs font-medium">{lock?t("Confirmed · locked","已確認 · 已鎖定","已确认 · 已锁定"):t("No design confirmation","未有設計確認","暂无设计确认")} · {ref.slice(0,8)}</p>
  {failed&&<p role="alert">{t("Refresh and retry","請重新整理後再試","请刷新后再试")}</p>}
  <Dialog open={open} onOpenChange={v=>{if(!v)show(false);else void verify().then(ok=>{show(ok);fail(!ok)})}}>
  <DialogTrigger asChild><button className="border px-3 py-2 text-sm rounded">{t("Production sheet","生產規格單","生产规格单")}</button></DialogTrigger>
  <DialogContent className="max-w-3xl max-h-[90vh] overflow-auto">
   <DialogTitle>{t("Production sheet","生產規格單","生产规格单")}</DialogTitle>
   <button className="border p-2" onClick={print}>{t("Print / Save PDF","列印或另存文件","打印或另存文件")}</button>
   {staff&&order&&lock&&<button className="border p-2" onClick={download}>{t("Download confirmed design data and views","下載已確認設計資料及圖片","下载已确认设计数据及图片")}</button>}
   <div ref={sheet} style={{font:"13px/1.65 Arial,sans-serif",color:"#173e39",overflowWrap:"anywhere"}}>
    <h2 style={{fontSize:20,fontWeight:600}}>WINCYC · {t("Production sheet","生產規格單","生产规格单")}</h2>
    <b>{order??t("No order","未建立訂單","未建立订单")} · {lock?r.ref+"-Q"+String(lock.quote).padStart(2,"0"):r.ref}</b>
    <p>{lock?t("Customer confirmed","客戶已確認","客户已确认")+" · "+new Date(lock.at).toISOString():t("Unconfirmed · for review only","未確認 · 僅供覆核","未确认 · 仅供复核")}</p>
    <p>{t("Design version","設計版本","设计版本")} · {ref}</p>
    <h3>{s.code||r.product} · {r.name} · {lock?.terms.quantity??r.quantity} {t("pcs","件")}</h3>
    <p>{t("Size","尺寸")} · {s.recipe?.size_variant_id&&/^\d+(\.\d+)?$/.test(s.recipe.size_variant_id)?s.recipe.size_variant_id+t(" mm"," 毫米"):t("Confirm","待確認","待确认")}　{t("Rule revision","規則版本","规则版本")} · {s.production?.revision??"—"}</p>
    <DesignViews snapshot={s}/>
    <hr/><h3>{t("Components and finishes","部件及表面處理","部件及表面处理")}</h3>
    {s.details?.length?s.details.map((d,i)=><p key={i}>{d.group} × {d.qty} · {finishSummary({recipe:{finish_id:d.finish}})} {d.colour}</p>):finishSummary(s)}
    <hr/><h3>{t("Text and logos","文字及標誌","文字及标志")} · {marks.length}</h3>
    {marks.map((m,i)=><p key={i}>{m.part?"#"+m.part:"—"} · {m.kind==="logo"?t("Logo","標誌","标志"):t("Text","文字")} · {m.method==="printed"?t("Print","印刷"):m.method==="emboss"?t("Emboss","凸起"):m.method==="deboss"?t("Deboss","凹刻"):t("Confirm","待確認","待确认")} {m.depth!=null&&m.depth+t(" mm"," 毫米")}</p>)}
    <hr/><p>{t("Verify dimensions and tooling against factory drawings.","尺寸及模具須按工廠圖紙核對。","尺寸及模具须按工厂图纸核对。")}</p>
   </div>
  </DialogContent></Dialog>
 </div>
}
