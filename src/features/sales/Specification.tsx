import {signedOrder, orderPackage} from "./orderPackage";
import {lazy,Suspense,useCallback,useEffect} from "react";
import {Link} from "react-router-dom";
import {supabase} from "@/integrations/supabase/client";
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
 const [zoom,setZoom]=useState("");
 return <div style={{display:"flex",gap:6,flexWrap:"wrap",breakInside:"avoid"}}>
 {[[t("Front","正面"),s.proof],[t("Back","背面"),s.angles?.back],[t("Right","右側","右侧"),s.angles?.side]].map(([label,url])=>url&&
 <figure key={label} style={{textAlign:"center",fontSize:11,margin:0}}><button type="button" onClick={()=>setZoom(zoom===url?"":url)}><img src={url} alt={label} width={zoom===url?460:compact?86:145} height={zoom===url?460:compact?86:145} style={{maxWidth:"100%"}}/></button><figcaption>{label}</figcaption></figure>)}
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
   {staff&&lock&&order&&<Downloads key={r.id+":"+r.version} ticket={r}/>}
   {!staff&&lock&&r.design&&<Compare ticket={r}/>}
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
    {marks.map((m,i)=><p key={i}>{m.part?"#"+m.part:"—"} · {m.kind==="logo"?t("Logo","標誌","标志"):t("Text","文字")} · {m.method==="printed"?t("Print","印刷"):m.method==="emboss"?t("Emboss","凸起"):m.method==="deboss"?t("Deboss","凹刻"):t("Confirm","待確認","待确认")} {m.position&&<span> · {({front:t("Front","正面"),back:t("Back","背面"),left:t("Left","左側","左侧"),right:t("Right","右側","右侧"),top:t("Top","頂面","顶面"),bottom:t("Bottom","底面"),upperRight:t("Upper right","右上"),upperLeft:t("Upper left","左上"),lowerRight:t("Lower right","右下"),lowerLeft:t("Lower left","左下")})[m.face]??"—"} · X {m.position.x.toFixed(2)} / Y {m.position.y.toFixed(2)} {t("mm","毫米")} · {m.angle}° </span>}{m.depth!=null&&m.depth+t(" mm"," 毫米")}</p>)}
    <hr/><p>{t("Verify dimensions and tooling against factory drawings.","尺寸及模具須按工廠圖紙核對。","尺寸及模具须按工厂图纸核对。")}</p>
   </div>
  </DialogContent></Dialog>
 </div>
}

const Renderer=lazy(()=>import("./OrderRenderer"));
function Downloads({ticket:r}:{ticket:Ticket}){
 const t=useLabels(),verify=useContext(QuoteAccess);
 const [format,set]=useState<"glb"|"obj"|"stl">(),[failed,fail]=useState(false);
 const accepted=signedOrder(r);
 const order=accepted?.order,sign=accepted?.sign;
 const access=useRef(verify);
 access.current=verify;
 const mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 const finish=useCallback(async(file?:Blob)=>{
 try{
 if(!file||!await access.current().catch(()=>false)||!mounted.current)throw Error();
 const a=document.createElement("a");
 a.href=URL.createObjectURL(file);a.download=order!.text+"-"+sign!.design.slice(0,8)+"."+(format==="obj"?"obj.zip":format);
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000);
 }catch{fail(true)}finally{set(undefined)}
 },[order,sign,format]);
 if(!sign||!order?.text||sign.design!==(r.snapshot?.proofVersion??r.id))return null;
 return <div className="space-y-2 rounded border bg-slate-50 p-3 text-xs">
 <strong>{t("Confirmed model","已確認模型","已确认模型")}</strong>
 <div className="flex gap-2 flex-wrap">{(["glb","obj","stl"] as const).map(f=><button key={f} disabled={!!format} className="border rounded bg-white px-3 py-2 disabled:opacity-50" onClick={async()=>{fail(false);if(await verify().catch(()=>false))set(f);else fail(true)}}>
 {f==="glb"?t("Pro GLB","專業 GLB","专业 GLB"):f==="obj"?"OBJ + MTL":"STL"}</button>)}</div>
 <p>{t("GLB retains appearance best. OBJ has basic materials. STL contains geometry only.","專業模型保留較完整外觀。OBJ 只含基本材質，STL 只含幾何形狀。","专业模型保留较完整外观。OBJ 只含基本材质，STL 只含几何形状。")}</p>
 {format&&<><p role="status">{t("Preparing","正在準備","正在准备")} {format.toUpperCase()}…</p><Suspense fallback={null}><Renderer raw={r.snapshot!.recipe} format={format} finish={finish}/></Suspense></>}
 {failed&&<p role="alert">{t("Cannot reproduce the confirmed model. Check access and assets.","無法重建已確認模型，請檢查權限及素材。","无法重建已确认模型，请检查权限及素材。")}</p>}
 </div>
}
function Compare({ticket:r}:{ticket:Ticket}){
 const t=useLabels();
 const [changes,show]=useState<string[]>();
 async function compare(){
 const {data}=await supabase.from("designs").select("draft_recipe").eq("id",r.design!).maybeSingle();
 if(!data){show([t("Design unavailable","無法讀取設計","无法读取设计")]);return}
 const {normalizeRecipe}=await import("../editor/lib/recipe");
 const a=normalizeRecipe(r.snapshot!.recipe),b=normalizeRecipe(data.draft_recipe);
 const names=new Set<string>();
 for(const key of new Set([...Object.keys(a),...Object.keys(b)] as (keyof typeof a)[])){
 if(JSON.stringify(a[key])===JSON.stringify(b[key]))continue;
 names.add(key==="size_variant_id"?t("Size","尺寸")+" "+a[key]+" → "+b[key]:key==="layers"?t("Text and logos","文字及標誌","文字及标志"):key==="hidden_groups"?t("Visibility","顯示部件","显示部件"):key==="zones"?t("Zones","區域","区域"):key==="artwork_key"?t("Model","模型"):t("Appearance or settings","外觀或設定","外观或设置"))
 }
 show([...names])
 }
 return <div className="text-xs"><button className="underline" onClick={compare}>{t("Compare current design","比較目前設計","比较当前设计")}</button>
 {changes&&<p>{changes.join(" · ")||t("No changes","沒有變更","没有变更")}</p>}
 {!!changes?.length&&<Link className="underline" to={"/designer-studio/editor/"+r.design}>{t("Open design to request a new quote","開啟設計重新詢價","打开设计重新询价")}</Link>}</div>
}
