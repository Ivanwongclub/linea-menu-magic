import {useEffect,useRef,useState} from "react";
import {inspect,inventory,transfer,type Job,type UploadTarget} from "./intake";
import "./intake.css";

type State="waiting"|"ready"|"blocked"|"duplicate"|"done"|"sending"|"failed";
type Row={job:Job;sku:string;state:State;bytes:number;count:number;detail:string;hash?:string;sent:number};
type Props={onComplete?:()=>void;products:{item_code:string|null;id:string}[];target?:UploadTarget;sample?:()=>File[];close?:()=>void;en?:boolean};
const mb=(n:number)=>n<1048576?Math.ceil(n/1024)+" KB":(n/1048576).toFixed(1)+" MiB";
export default function IntakeDesk({onComplete,products,target,sample,close,en}:Props){
  const t=(zh:string,english:string)=>en?english:zh;
  const [rows,setRows]=useState<Row[]>([]);
  const [busy,run]=useState(false);
  const [info,say]=useState("");
  const [page,go]=useState(0);
  const stop=useRef(false);
  const picker=useRef<HTMLInputElement>(null),folder=useRef<HTMLInputElement>(null);
  const labels={waiting:t("待檢查","Pending"),ready:t("可上載","Ready"),blocked:t("需處理","Check"),duplicate:t("已略過","Skipped"),done:t("已核對","Verified"),sending:t("處理中","Working"),failed:t("可重試","Retry")};
  const match=(sku:string)=>products.filter(p=>p.item_code?.trim().toLowerCase()===sku.trim().toLowerCase());
  useEffect(()=>{stop.current=false;return ()=>{stop.current=true;};},[]);
  const patch=(i:number,p:Partial<Row>)=>setRows(old=>old.map((r,j)=>j===i?{...r,...p}:r));
  function choose(files:File[]){
    const jobs=inventory(files);
    go(0);
    setRows(jobs.map(job=>({job,sku:job.sku,state:"waiting",bytes:job.model.size,count:1,detail:"",sent:0})));
    say(jobs.length?t("請核對貨號，再掃描檔案。只會納入模型及引用的附件。","Review SKUs then scan. Only referenced dependencies are included."):t("找不到 OBJ、GLB 或 STL。","No OBJ, GLB or STL found."));
  }
  const pending=rows.filter(r=>["ready","failed"].includes(r.state));
  const total=pending.reduce((n,r)=>n+r.bytes,0);
  async function process(send:boolean){
    if(send && (!target||!confirm((sample?t("模擬私人入庫","Simulate upload"):t("上載到私人原檔庫","Upload to private vault"))+" · "+pending.length+" · "+mb(total)+"?")))return;
    run(true);stop.current=false;
    const seen=new Set<string>();
    try{
      for(const [i,row] of rows.entries()){
        if(stop.current)break;
        if(send?!pending.includes(row):row.state==="done")continue;
        say((i+1)+" / "+rows.length+" · "+row.job.model.name);
        const matches=match(row.sku);
        patch(i,{state:"sending",sent:0,detail:""});
        try{
          if(matches.length>1)throw Error("SKU · "+t("多個產品","multiple matches"));
          const bundle=await inspect(row.job,row.sku,matches[0]?.id??null);
          const {files,fingerprint}=bundle.manifest;
          const bytes=files.reduce((n,f)=>n+f.bytes,0);
          if(!send){
            const duplicate=seen.has(fingerprint);
            seen.add(fingerprint);
            patch(i,{bytes,count:files.length,hash:fingerprint,state:duplicate?"duplicate":"ready",detail:files.map(f=>f.name).join(" · ")});
          }else if(fingerprint!==row.hash){
            patch(i,{state:"blocked",detail:t("檔案或配對已變更，請重新檢查","Rescan changed files or SKU")});
          }else{
            const result=await transfer(target!,bundle,n=>patch(i,{sent:n}),()=>stop.current);
            patch(i,{state:result==="paused"?"ready":result,detail:fingerprint.slice(0,14)});
          }
        }catch(e){
          patch(i,{state:send?"failed":"blocked",detail:e instanceof Error?e.message.slice(0,120):t("請核對權限或網絡","Check permissions or network")});
        }
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      say(stop.current?t("已暫停，可繼續。","Paused. Resume when ready."):t("處理完成，請核對各項狀態。","Finished. Check each row."));
    }finally{run(false);if(send)onComplete?.();}
  }
  return <div className="intake" id="private-intake">
    <div className="in-bar"><div><small>WINC  /  PRIVATE UPLOAD</small><h1>{t("上載私人原檔","Upload private originals")}</h1></div>
      {close&&<button onClick={close} disabled={busy}>← {t("返回產品","Products")}</button>}</div>
    <div className="in-banner"><strong>{sample?t("離線示範 · 不會傳送檔案","Offline demo · no transfer"):target?t("私人上載完成後可關閉頁面，系統會繼續分析","After upload, analysis continues in the background"):t("只限本機檢查 · 未核實私人權限","Local checks only · access unverified")}</strong>
    <p>{t("原檔與公開產品分開。未配對的 SKU 只建立私人待審紀錄，唔會發布。","Originals remain separate from public products. Unknown SKUs stay in private review.")}</p></div>
    <div className="in-bar">
      <input hidden multiple type="file" ref={picker} onChange={e=>{choose(Array.from(e.target.files??[]));e.target.value="";}}/>
      <input hidden multiple type="file" {...{webkitdirectory:""}} ref={folder} onChange={e=>{choose(Array.from(e.target.files??[]));e.target.value="";}}/>
      <button disabled={busy} onClick={()=>folder.current?.click()}>{t("選擇資料夾","Folder")}</button>
      <button disabled={busy} onClick={()=>picker.current?.click()}>{t("選擇檔案","Files")}</button>
      {sample&&<button disabled={busy} onClick={()=>choose(sample())}>{t("載入示範","Load samples")}</button>}
      <button disabled={busy||!rows.length} onClick={()=>process(false)}>{t("檢查檔案","Scan")}</button>
      {busy?<button onClick={()=>{stop.current=true;}}>{t("暫停","Pause")}</button>:<button className="in-primary" disabled={!target||!pending.length} onClick={()=>process(true)}>{sample?t("模擬上載","Simulate"):t("私人上載 / 重試","Upload / retry")} ({pending.length})</button>}
    </div>
    <p>OBJ + MTL + {t("貼圖","textures")}  /  GLB  /  STL  ·  ≤ 100 MiB {t("每檔","per file")}</p>
    <div className="in-stats">{[t("模型","Models"),t("待傳輸","Queued"),t("需處理","Issues"),t("已核對","Verified")].map((l,i)=><div key={l}>{l}<strong>{[rows.length,mb(total),rows.filter(r=>["blocked","failed"].includes(r.state)).length,rows.filter(r=>r.state==="done").length][i]}</strong></div>)}</div>
    <p role="status">{info||t("先選擇資料夾，或載入示範模型。","Choose a folder to start.")}</p>
    {rows.slice(page*40,page*40+40).map((row,k)=>{
      const i=page*40+k;
      return <div key={i} className="in-row"><div><b>{row.job.model.name}</b><p>{row.detail||row.job.folder||"—"}</p></div>
        <div><input aria-label="SKU" disabled={busy||row.state==="done"} value={row.sku} onChange={e=>patch(i,{sku:e.target.value,state:"waiting",detail:"",hash:undefined})}/>
        <p>{match(row.sku).length===1?t("已配對","Matched"):t("待配對","Review SKU")}</p></div>
        <span>{row.count} {t("檔","files")} · {mb(row.bytes)}</span>
        <strong className={row.state}>{labels[row.state]} {row.state==="sending"&&mb(row.sent)}</strong></div>;
    })}
    {rows.length>40&&<div className="in-bar"><button disabled={!page} onClick={()=>go(page-1)}>←</button>{page+1} / {Math.ceil(rows.length/40)}<button disabled={(page+1)*40>=rows.length} onClick={()=>go(page+1)}>→</button></div>}
  </div>;
}
