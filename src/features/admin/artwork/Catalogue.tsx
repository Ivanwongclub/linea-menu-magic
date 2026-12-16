import { useState } from "react";
import "./catalogue.css";

export type Card = {
  category: string; subtype: string; factory: string; status: string;
  paths: string[]; issues: string[]; sha: string; bytes: number; faces: number; images: string[];
};

export function checkCards(data: unknown): Card[] {
  const strings = (a: unknown, max: number) => Array.isArray(a) && a.every(s => typeof s === "string" && s.length <= max);
  if (!Array.isArray(data) || !data.length || data.length > 2000 || !data.every(c => c &&
    strings([c.category,c.subtype,c.factory,c.status],120) && c.category.trim() && c.factory.trim() &&
    strings(c.paths,1024) && c.paths.length && strings(c.issues,120) &&
    typeof c.sha === "string" && /^[a-f0-9]{64}$/.test(c.sha) &&
    [c.bytes,c.faces].every(n => Number.isSafeInteger(n) && n > 0) &&
    strings(c.images,200000) && c.images.length === 2 &&
    c.images.every((s:string) => /^\/9j\/[a-zA-Z0-9+/]+=*$/.test(s))
  ) || new Set(data.map(c => c.sha)).size !== data.length) throw Error("Invalid catalogue");
  return data;
}

export default function Catalogue({cards,en=false,action}:{cards:Card[];en?:boolean;action?:(c:Card)=>React.ReactNode}) {
  const [group,setGroup]=useState("");
  const [factory,setFactory]=useState("");
  const [status,setStatus]=useState("");
  const [query,setQuery]=useState("");
  const [issue,setIssue]=useState("");
  const t=(zh:string,eng:string)=>en?eng:zh;
  const unique=(values:string[])=>Array.from(new Set(values));
  const groups=unique(cards.map(c=>c.category));
  const subset=cards.filter(c=>!group||c.category===group);
  const filtered=subset.filter(c=>(!factory||factory===c.factory)&&(!status||status===c.status)&&
    (!issue||c.issues.includes(issue))&&[...c.paths,c.sha,c.category,c.subtype,c.factory].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const select=(label:string,values:string[],value:string,onChange:(s:string)=>void)=>
    <select aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>
      <option value="">{label}</option>{unique(values).map(s=><option key={s}>{s}</option>)}
    </select>;
  return <section className="art-index">
    <small>WINC　 /　 PRIVATE COLLECTION</small>
    <h2>{t("配件分類圖鑑","Hardware catalogue")}</h2>
    <p>{cards.reduce((n,c)=>n+c.paths.length,0)} {t("個來源檔","source files")}　·　{cards.length} {t("份不同內容","unique files")}　·　{t("按外形初分，展開可核對來源。左右為同件兩面，比例各自調整。","Provisional shapes. Expand for sources. Two views per file, not to scale.")}</p>
    <nav>{["",...groups].map(g=><button key={g} aria-pressed={group===g} onClick={()=>{setGroup(g);setFactory("");}}>
      {g?(en?g.slice(g.indexOf(" ")+1):g.split(" ")[0]):t("全部","All")}　{cards.filter(c=>!g||g===c.category).length}</button>)}</nav>
    <div className="art-tools">
      {select(t("全部工廠","All factories"),subset.map(c=>c.factory),factory,setFactory)}
      {select(t("生產狀態","Production"),cards.map(c=>c.status),status,setStatus)}
      {select(t("核對項目","Review"),cards.flatMap(c=>c.issues),issue,setIssue)}
      <input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("搜尋貨號、款式或檔名","Search code, style or file")} />
      <strong aria-live="polite">{filtered.length} / {cards.length}</strong>
    </div>
    <div className="art-grid">{filtered.map(c=><article key={c.sha}>
      <div>{c.images.map((src,i)=><img key={i} loading="lazy" alt={c.subtype+" "+(i+1)} src={"data:image/jpeg;base64,"+src}/>)}</div>
      <section><small>{c.factory}　 /　{c.category.split(" ")[0]}</small>
        <h3>{c.paths[0].split("/").pop()}</h3>
        <p>{c.subtype} · {(c.bytes/1048576).toFixed(1)} MiB</p>
        <p className={c.status==="狀態衝突"?"warn":""}>{c.status}</p>
        {c.issues.length>0&&<p className="warn">{c.issues.join(" · ")}</p>}
        {action?.(c)}
        <details><summary>{t("來源","Sources")} × {c.paths.length}</summary>
          {c.paths.map(p=><p key={p}>{p}</p>)}<p>{c.faces.toLocaleString()} triangles</p><code>SHA-256　{c.sha}</code>
        </details>
      </section>
    </article>)}</div>
  </section>;
}
