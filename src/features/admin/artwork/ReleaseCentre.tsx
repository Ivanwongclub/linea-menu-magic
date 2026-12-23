import { useArtworkText } from "@/features/admin/artwork/useArtworkText";
import {TrialBadges} from "../../editor/components/ArtworkFit";
import {projectedOpenings} from "./conversion";
import {useCallback,useEffect,useRef,useState} from "react";
import type {Centre,Entry,Release} from "./releases";
import {viewer} from "../../editor/lib/artworkViewer";
import {loadDisplay} from "../../editor/lib/displayGeometry";
import {finishNames} from "../../editor/lib/materials/approvedPreview";
import "./catalogue.css";
import "./centre.css";

import {categories} from "./analysis";
const state=(e:Entry)=>e.release?.stage??e.job?.state??"failed";
const faces=(r:Release)=>r.layers.reduce((a,b)=>a+b,0);
export default function ReleaseCentre({api,en,refresh,demo=false}:{api:Centre;en:boolean;refresh:number;demo?:boolean}){
  const t = useArtworkText(en);
  const [entries,set]=useState<Entry[]>([]);
  const [query,search]=useState("");
  const [filter,show]=useState("");
  const [selected,select]=useState<Entry>();
  const [checked,check]=useState<string[]>([]);
  const [busy,work]=useState(false);
  const [message,say]=useState("");
  const [page,go]=useState(0);
  const states:Record<string,string>={queued:t("排隊中","Queued", "排队中"),working:t("分析中","Analysing"),failed:t("需處理","Check", "需处理"),archived:t("已停用","Disabled"),review:t("待覆核","Review"),approved:t("可發布","Approved", "可发布"),live:t("已發布","Live", "已发布")};
  async function read(){
    set(await api.list());check([]);go(0);
  }
  useEffect(()=>{let current=true;api.list().then(rows=>{if(current)set(rows)}).catch(()=>{if(current)say(t("讀取失敗，請重試","Refresh failed", "读取失败，请重试"))});return ()=>{current=false}},[api,refresh,t]);
  useEffect(()=>{
    if(busy||selected||!entries.some(e=>["working","queued"].includes(state(e))))return;
    let active=true;
    const timer=setInterval(()=>api.list().then(rows=>{if(active)set(rows)}).catch(()=>{if(active)say(t("更新失敗","Refresh failed", "更新失败"))}),5000);
    return ()=>{active=false;clearInterval(timer)};
  },[api,entries,busy,selected,t]);
  const visible=entries.filter(e=>(!filter||state(e)===filter)&&
    (e.sku+" "+e.asset.name+" A"+e.release?.serial_no).toLowerCase().includes(query.toLowerCase()));
  const batch=entries.flatMap(e=>checked.includes(e.fingerprint)&&e.release?.stage==="approved"?[e.release]:[]);
  async function perform(fn:()=>Promise<void>){
    work(true);say("");
    try{await fn();select(undefined);await read()}
    catch(e){say(t("操作未確認，請重新整理並檢查權限或網絡。","Refresh and check access or connection. ", "操作未确认，请重新整理并检查权限或网络。")+(e instanceof Error?e.message:""))}
    finally{work(false)}
  }
  function change(rows:Release[],action:"publish"|"withdraw"){
    const families=entries.filter(e=>rows.some(r=>r.fingerprint===e.fingerprint)).map(e=>e.job?.family??e.fingerprint);
    if(new Set(families).size!==families.length){say(t("同款只可選一個版本","Select one edition per SKU", "同款只可选一个版本"));return}
    const text=action==="publish"?t("同貨號的舊版本將會停用。只有已關聯及發布的產品才會向獲授權的使用者顯示。繼續？","Replace the current edition? Only linked, published products appear to eligible visitors.", "同货号的旧版本将会停用。只有已关联及发布的产品才会向获授权的使用者显示。继续？"):t("從公開清單移除。繼續？","Remove from the public catalogue. Continue?", "从公开清单移除。继续？");
    if(confirm(text+"\n"+rows.map(r=>"#A"+r.serial_no).join(", ")))void perform(()=>api.change(rows,action));
  }
  return <section className="intake releases">
    <div className="in-bar"><div><small>{t("素材中心","ARTWORK CENTRE")}</small><h1>{t("模型處理中心","Artwork centre", "模型处理中心")}</h1></div>
      <button disabled={busy} onClick={()=>perform(async()=>{})}>{t("重新整理","Refresh")}</button>
      <button className="in-primary" disabled={busy||!batch.length} onClick={()=>change(batch,"publish")}>{t("發布至編輯器","Publish to Editor", "发布至编辑器")} · {batch.length}</button></div>
    {demo&&<p>{t("互動示範 · 只在此頁模擬發布","Demo · publication stays in this page", "互动示范 · 只在此页模拟发布")}</p>}
    <div className="in-stats">{Object.entries(states).map(([key,name])=><button key={key} aria-pressed={filter===key} onClick={()=>{show(filter===key?"":key);go(0);check([])}}>{name}<strong>{entries.filter(e=>state(e)===key).length}</strong></button>)}</div>
    <input placeholder={t("搜尋款號、檔案或貨號","Find artwork, file or SKU", "搜寻款号、档案或货号")} value={query} onChange={e=>{search(e.target.value);go(0);check([])}}/>
    {message&&<p role="alert">{message}</p>}
    {!visible.length&&<p>{t("暫無符合項目。","No matches.", "暂无符合项目。")}</p>}
    {visible.slice(page*12,page*12+12).map(e=>{
      const r=e.release;
      return <div className="release-row" key={e.fingerprint}>
        <input type="checkbox" aria-label={e.sku} disabled={busy||r?.stage!=="approved"||(!checked.includes(e.fingerprint)&&checked.length>=100)} checked={checked.includes(e.fingerprint)} onChange={ev=>check(ev.target.checked?[...checked,e.fingerprint]:checked.filter(id=>id!==e.fingerprint))}/>
        <div><b>{r&&"#A"+r.serial_no+" "}{e.sku} <small>v{e.job?.edition??1}</small></b><p>{e.asset.folder} {e.asset.name}</p></div>
        <div>{r?r.category:"—"}<p>{r&&faces(r).toLocaleString()+t(" 面 · "," faces · ")+r.layers.length+t(" 層"," layers", " 层")}</p></div>
        <span>{states[state(e)]}<p>{e.job?.report?(!e.job.report.trial?t("待分析","Pending"):e.job.report.trial.size===e.job.report.trial.extent?t("預設凸字可排","Default relief fits", "预设凸字可排"):t("預設需覆核","Review default", "预设需覆核")):e.job?.note}</p></span>
        {r?<button disabled={busy} onClick={()=>{select(e);say("")}}>{t("3D 預覽","Preview", "3D 预览")} ↗</button>:
          e.job?.state==="failed"&&<button disabled={busy} onClick={()=>perform(()=>api.analyse(e))}>{t("分析 / 重試","Analyse / retry", "分析 / 重试")}</button>}
        {r?.stage==="live"&&<button disabled={busy} onClick={()=>change([r],"withdraw")}>{t("下架","Withdraw")}</button>}
      </div>
    })}
    {visible.length>12&&<div className="in-bar"><button disabled={!page} onClick={()=>go(page-1)}>←</button>{page+1} / {Math.ceil(visible.length/12)}<button disabled={(page+1)*12>=visible.length} onClick={()=>go(page+1)}>→</button></div>}
    {busy&&!selected&&<p role="status">{t("處理中…","Working…", "处理中…")}</p>}
    {selected?.release&&<Review api={api} en={en} job={selected.job} row={selected.release} name={selected.sku} close={()=>select(undefined)}
      approve={perform} busy={busy} message={message} demo={demo}/>}
  </section>
}

function Review({job,api,en,row,name,close,approve,busy,message,demo}:{job:Entry["job"];api:Centre;en:boolean;row:Release;name:string;close:()=>void;approve:(fn:()=>Promise<void>)=>Promise<void>;busy:boolean;message:string;demo:boolean}){
  const t = useArtworkText(en);
  const dialog=useRef<HTMLDialogElement>(null), canvas=useRef<HTMLCanvasElement>(null);
  const instance=useRef<ReturnType<typeof viewer>>();
  const [category,label]=useState(row.category);
  const [finish,choose]=useState(finishNames[3]);
  const [openings,measure]=useState<number>();
  const [ready,loaded]=useState(false);
  const [verified,verify]=useState(false);
  const [status,say]=useState(t("核對模型…","Verifying…", "核对模型…"));
  useEffect(()=>{
    const ctrl=new AbortController();
    dialog.current!.showModal();
    loadDisplay({id:"A"+row.serial_no,key:row.model_key,category:row.category,kind:"obj",missing:0,layers:row.layers,parents:[],points:[],chunks:row.chunks,faces:faces(row)},ctrl.signal,n=>say(Math.round(n*100)+"%"),api.read)
      .then(parts=>{
        if(ctrl.signal.aborted){parts.forEach(p=>p.dispose());return}
        instance.current=viewer(canvas.current!,parts);
        measure(projectedOpenings(instance.current.face(row.layers)));
        instance.current.apply(finishNames[3]);loaded(true);say("");
      }).catch(()=>{if(!ctrl.signal.aborted)say(t("無法核對模型，請關閉重試","Verification failed. Close and retry.", "无法核对模型，请关闭重试"))});
    return ()=>{ctrl.abort();instance.current?.dispose()};
  },[api,row,t]);
  async function accept(){
    const view=instance.current!;
    const pictures:string[]=[];
    try{
      view.reset();
      for(const f of finishNames){
        say(t("建立縮圖 ","Rendering ", "建立缩图 ")+(pictures.length+1)+" / 10");
        view.apply(f);
        pictures.push(await api.save(await view.snapshot()));
      }
      await api.change([row],"approve",category,pictures);
    }finally{view.apply(finish);say("")}
  }
  return <dialog className="aw-dialog" ref={dialog} onCancel={e=>{e.preventDefault();if(!busy)close()}}>
    <div className="in-bar"><h2>#A{row.serial_no} {name}</h2><button disabled={busy} onClick={close}>{t("關閉","Close", "关闭")} ×</button></div>
    <div className="aw-layout"><div className="aw-view"><canvas ref={canvas}/>{status&&<div role="status">{status}</div>}</div>
    <div><small>{faces(row).toLocaleString()} {t("面","faces")} / {row.layers.length} {t("層","layers", "层")}</small>
    {job?.report&&<div className="trial"><b>v{job.edition} · {job.report.basis==="shape"?t("輪廓建議","Shape", "轮廓建议"):job.report.basis==="name"?t("檔名建議","Filename", "档名建议"):t("請核對分類","Check category", "请核对分类")}</b>
      <p>{t("預設凸字試排 · WINC 與菱形 Logo","Default relief trial · WINC + diamond", "预设凸字试排 · WINC 与菱形 Logo")}</p>
      {job.report.trial?<TrialBadges row={job.report.trial} en={en}/>:t("待分析","Pending")}</div>}
    <p>{openings!==undefined&&t("正面投影鏤空","Front openings", "正面投影镂空")+" · "+openings}</p>
    <p>{t("拖動旋轉 · 滾輪縮放","Drag to rotate · Scroll to zoom", "拖动旋转 · 滚轮缩放")}</p>
    <label>{t("表面處理","Finish", "表面处理")}<select disabled={!ready||busy} value={finish} onChange={e=>{instance.current!.apply(e.target.value);choose(e.target.value)}}>{finishNames.map((f,i)=><option key={f} value={f}>{i+1} {f.slice(5)}</option>)}</select></label>
    <label>{t("公開分類","Public category", "公开分类")}<select disabled={busy||row.stage==="live"} value={category} onChange={e=>label(e.target.value)}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
    {row.stage==="live"? !demo&&<a href={"/designer-studio/editor/new?artwork=A"+row.serial_no} target="_blank" rel="noreferrer">3D Editor ↗</a>:<>
    <label><input type="checkbox" disabled={!ready||busy} checked={verified} onChange={e=>verify(e.target.checked)}/> {t("已核對模型、方向、分類及試排","Geometry, orientation, category and layout checked", "已核对模型、方向、分类及试排")}</label>
    <p>{t("只供設計預覽。生產尺寸及加工限制另行確認。","For design preview. Verify production dimensions and limits separately.", "只供设计预览。生产尺寸及加工限制另行确认。")}</p>
    <button className="in-primary" disabled={!ready||busy||!verified} onClick={()=>approve(accept)}>{t("確認覆核","Approve", "确认覆核")}</button></>}
    {message&&<p role="alert">{message}</p>}</div></div>
  </dialog>
}
