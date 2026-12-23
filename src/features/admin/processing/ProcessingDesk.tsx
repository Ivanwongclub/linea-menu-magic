import { useArtworkText } from "@/features/admin/artwork/useArtworkText";
import {processFaces as faces,type LayoutFace} from "../../editor/lib/layoutFaces";
import {sampleMask,type SurfaceTrial} from "../../editor/lib/surfaceTrial";
import {TrialBadges} from "../../editor/components/ArtworkFit";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { disposePreviewScene } from "../../editor/lib/localModelPreview";
import { recommendTemplate, storedRules, rulesSchema, restrictFace, template, type Area, type Operation, type Rules } from "../../editor/lib/processingRules";
import { analyseProduct, current, hasSpace, reviewIssues, type Adapter, type Analysis, type Item, type Records } from "./catalogue";
import "./desk.css";

type Props = { items:Item[]; adapter:Adapter; initial:Records; en?:boolean; close?:()=>void };
function fingerprint(rules?:Rules){
  const parsed=rulesSchema.safeParse(rules);
  return parsed.success?JSON.stringify(storedRules(parsed.data)):null;
}
type Kind = "auto" | Parameters<typeof template>[0];

async function read(item:Item, adapter:Adapter, signal:AbortSignal):Promise<Analysis> {
  if(adapter.analyse)return adapter.analyse(item,signal);
  const root = await adapter.load!(item,signal);
  try { return analyseProduct(root,item.scale!); }
  finally { disposePreviewScene(root); }
}

export default function ProcessingDesk({items,adapter,initial,en,close}:Props) {
  const t = useArtworkText(en);
  const [records,setRecords] = useState(initial);
  const [active,open] = useState<Item|undefined>(()=>items.find(i=>i.id===sessionStorage.getItem("cms-model")));
  useEffect(()=>{if(active?.artwork)sessionStorage.setItem("cms-model",active.id)},[active]);
  const [selected,select] = useState<string[]>([]);
  const [errors,setErrors] = useState<Record<string,string>>({});
  const [busy,setBusy] = useState(false);
  const [message,say] = useState("");
  const [filter,filterBy] = useState("all");
  const [term,search] = useState("");
  const [page,go] = useState(0);
  const [kind,choose] = useState<Kind>("auto");
  const job = useRef<AbortController>();
  useEffect(()=>()=>job.current?.abort(),[]);
  const issues = useMemo(()=>reviewIssues(items),[items]);
  const labels = {missing:t("欠模型","Missing model"),scale:t("比例待確認","Check scale", "比例待确认"),shared:t("共用模型","Shared model"),
    stale:t("版本有變","Changed", "版本有变"),draft:t("待覆核","Review"),live:t("已發布","Released", "已发布"),fresh:t("未設定","New", "未设定")};
  const state = (i:Item)=>{
    const row = records[i.id];
    const draft = current(i,row?.draft), live = current(i,row?.live);
    if (i.review&&!live&&!draft) return "issue";
    if (errors[i.id] || issues.get(i.id)) return "issue";
    if (draft && fingerprint(draft.rules)!==fingerprint(live?.rules)) return "draft";
    return live?"live":row?"issue":"fresh";
  };
  const statuses = items.map(state);
  const filtered = items.filter((i,k)=>(filter==="all"||statuses[k]===filter)&&
    [i.name,i.code,i.family].join(" ").toLowerCase().includes(term.trim().toLowerCase()));
  const lastPage=Math.max(0,Math.ceil(filtered.length/30)-1);
  const currentPage=Math.min(page,lastPage);
  const rows = filtered.slice(currentPage*30,currentPage*30+30);
  const eligible = (i:Item)=>!i.review&&!issues.get(i.id)&&!records[i.id];
  const chosen=new Set(selected);
  const targets = filtered.filter(i=>chosen.has(i.id)&&eligible(i));
  async function save(i:Item,rules:Rules,stage:"draft"|"live",trial?:SurfaceTrial) {
    const entry = await adapter.save(i,rules,stage,records[i.id]?.[stage]?.revision??0,trial);
    setRecords(old=>({...old,[i.id]:{...old[i.id],[stage]:entry}}));
    setErrors(old=>({...old,[i.id]:""}));
  }
  async function batch() {
    const controller = job.current = new AbortController();
    setBusy(true);
    let ok=0, failed=0;
    try {
      for(const item of targets) {
        if(controller.signal.aborted) break;
        say(item.code+"   ·   "+(ok+failed+1)+" / "+targets.length);
        try {
          const data = await read(item,adapter,controller.signal);
          if(controller.signal.aborted) break;
          const rules = template(kind==="auto"?recommendTemplate(data.map):kind);
          if(!hasSpace(data,rules)) throw Error("empty");
          const trial=await data.measure?.(rules);
          if(controller.signal.aborted)break;
          await save(item,rules,"draft",trial);
          ok++;
        } catch(e) {
          if(controller.signal.aborted) break;
          failed++;
          setErrors(old=>({...old,[item.id]:e instanceof Error && e.message==="empty"?t("無可用區","No area", "无可用区"):t("讀取或儲存失敗","Read/save failed", "读取或储存失败")}));
        }
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      say((controller.signal.aborted?t("已停止 · ","Stopped · "):"")+ok+t(" 份草稿  ·  "," drafts · ")+failed+t(" 項例外"," exceptions", " 项例外"));
    } finally {setBusy(false);}
  }
  return <div className="process-desk">
    <div className="pd-head"><div><small>{adapter.demo?t("離線示範","OFFLINE DEMO", "离线示范"):t("素材庫","CATALOGUE", "素材库")}</small>
      <h1>{active?active.name:t("加工區域管理","Processing regions", "加工区域管理")}</h1></div>
      {!active&&close&&<button disabled={busy} onClick={close}>← {t("產品列表","Products", "产品列表")}</button>}
      {adapter.demo&&<span>{t("示範資料 · 只存於此瀏覽器","Demo · browser only", "示范资料 · 只存于此浏览器")}</span>}</div>
    {active?<RegionEditor item={active} row={records[active.id]} adapter={adapter} t={t}
      back={()=>open(undefined)} save={save} en={!!en}/>:<>
    <div className="pd-stats">{["all","fresh","draft","issue","live"].map((id,k)=>
      <button key={id} disabled={busy} aria-pressed={filter===id} onClick={()=>{filterBy(id);go(0);}}>
        {[t("全部產品","All", "全部产品"),labels.fresh,labels.draft,t("例外","Exceptions"),labels.live][k]}
        <strong>{k?statuses.filter(v=>v===id).length:items.length}</strong></button>)}</div>
    <div className="pd-tools">
      <input disabled={busy} type="search" placeholder={t("搜尋貨號、名稱、類別","SKU, name, category", "搜寻货号、名称、类别")} value={term} onChange={e=>{search(e.target.value);go(0);}}/>
      <button disabled={busy} onClick={()=>select(filtered.filter(eligible).map(i=>i.id))}>{t("全選可處理項目","Select eligible", "全选可处理项目")}</button>
      <select disabled={busy} value={kind} onChange={e=>choose(e.target.value as Kind)}>
        <option value="auto">{t("自動配對輪廓、橢圓或橫帶","Match by geometry", "自动配对轮廓、椭圆或横带")}</option><option value="full">{t("跟隨模型輪廓","Full surface", "跟随模型轮廓")}</option><option value="centre">{t("中央橢圓","Ellipse", "中央椭圆")}</option><option value="band">{t("中間橫帶","Band", "中间横带")}</option>
      </select>
      {busy?<button onClick={()=>job.current?.abort()}>{t("停止","Stop")}</button>:<button className="pd-main" disabled={!targets.length} onClick={batch}>{t("批量建立草稿","Create drafts")} ({targets.length})</button>}
    </div>
    <p role="status">{message||t("逐件分析篩選結果中的已選模型。略過已有設定、共用模型及資料不全的產品。","Processes filtered selections one at a time. Existing, shared and incomplete items are skipped.", "逐件分析筛选结果中的已选模型。略过已有设定、共用模型及资料不全的产品。")}</p>
    <div className="pd-list">{rows.map(i=>{
      const s=state(i),issue=issues.get(i.id);
      const published=records[i.id]?.live;
      const trial=published?published.trial:i.trial;
      return <div key={i.id} className="pd-row">
        <input aria-label={i.code} type="checkbox" disabled={busy||!eligible(i)} checked={eligible(i)&&selected.includes(i.id)}
          onChange={e=>select(e.target.checked?[...selected,i.id]:selected.filter(id=>id!==i.id))}/>
        <b>{i.code}</b><span>{i.name}
          {i.artwork&&(trial?<TrialBadges row={trial} en={!!en}/>:<p>{t("待分析","Pending")}</p>)}
        </span><span className="pd-family">{i.family||"—"}</span>
        <em className={s}>{s==="issue"?errors[i.id]||(i.review?t("模型待核對","Check model", "模型待核对"):labels[issue??"stale"]):labels[s]}</em>
        <button disabled={busy||!!issue} onClick={()=>{say("");open(i);}}>{s==="draft"?t("覆核","Review"):t("編輯","Edit", "编辑")} →</button>
      </div>})}</div>
    <div className="pd-tools"><button disabled={busy||!currentPage} onClick={()=>go(currentPage-1)}>←</button>{currentPage+1} / {Math.max(1,Math.ceil(filtered.length/30))}
      <button disabled={busy||currentPage>=lastPage} onClick={()=>go(currentPage+1)}>→</button></div>
    </>}
  </div>;
}

function RegionEditor({item,row,adapter,back,save,t,en}:{en:boolean;item:Item;row:Records[string];adapter:Adapter;back:()=>void;
  save:(item:Item,r:Rules,s:"draft"|"live",trial?:SurfaceTrial)=>Promise<void>;t:ReturnType<typeof useArtworkText>}) {
  const [data,setData]=useState<Analysis>();
  const [note,say]=useState("");
  const [busy,setBusy]=useState(false);
  const draft=current(item,row?.draft),live=current(item,row?.live);
  const [rules,set]=useState<Rules>(()=>draft?.rules??live?.rules??template("full"));
  const [op,preview]=useState<Operation>("engrave");
  const [idx,pick]=useState(()=>rules.areas.findIndex(r=>(r.face??"front")==="front"&&r.part===undefined));
  const [shape,tool]=useState<Area["shape"]>("rect");
  const [mode,paint]=useState<Area["mode"]>("deny");
  const [ghost,mark]=useState<Area>();
  const origin=useRef<number[]>();
  const canvas=useRef<HTMLCanvasElement>(null);
  const [failed,fail]=useState(false);
  useEffect(()=>{
    const c=new AbortController();
    read(item,adapter,c.signal).then(d=>{if(!c.signal.aborted)setData(d);},()=>{if(!c.signal.aborted)fail(true);});
    return ()=>c.abort();
  },[item,adapter]);
  const [view,look]=useState<LayoutFace>("front");
  const [part,target]=useState<number>();
  const [sample,report]=useState<SurfaceTrial|undefined>((draft??live)?.trial);
  const scope=item.artwork?{face:view,part}:{};
  const flags={engrave:true,print:view==="front",logo:view==="front",multiProcess:!!item.artwork};
  const visible=(r:Area)=>(r.face??"front")===view && r.part===part;
  const matching=rules.areas.map((r,i)=>visible(r)?i:-1).filter(i=>i>=0);
  const extent=rules.sizeMm??data?.extent;
  const mask=useMemo(()=>{
    if(!data||!extent)return;
    if(data.get)return sampleMask(data.get(view),rules,view,op,op==="engrave");
    const map=restrictFace(data.map,rules,op);
    return {...map,scale:map.scale*data.extent/extent};
  },[data,rules,op,extent,view]);
  useEffect(()=>{
    if(!mask||!canvas.current)return;
    const {size:n,depth,cells,scale}=mask;
    const ctx=canvas.current.getContext("2d")!;
    const image=ctx.createImageData(n,n);
    for(let k=0;k<depth.length;k++){
      if(!Number.isFinite(depth[k]))continue;
      const shade=190+Math.min(42,Math.max(-75,30*(depth[k-1]-depth[k+1]+depth[k+n]-depth[k-n])));
      const rgb=part!==undefined&&mask.owner[k]!==part?[230,231,225]:cells[k]>scale*rules.margin?[shade*.35,shade*.88,shade*.76]:[shade,shade*.94,shade*.84];
      image.data.set([...rgb,255],((n-1-Math.floor(k/n))*n+k%n)*4);
    }
    ctx.putImageData(image,0,0);
  },[mask,rules,part]);
  const a=rules.areas[idx];
  const change=(r:Rules)=>{set(r);report(undefined);say("");};
  const patch=(p:Partial<Area>)=>change({...rules,areas:rules.areas.map((v,i)=>idx===i?{...v,...p}:v)});
  const point=(e:PointerEvent<SVGSVGElement>)=>{
    const b=e.currentTarget.getBoundingClientRect();
    return [(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height].map(v=>Math.min(1,Math.max(0,v)));
  };
  const [vertices,draw]=useState<[number,number][]>([]);
  function focus(face:LayoutFace,owner?:number,source=rules){
    look(face);target(owner);draw([]);mark(undefined);origin.current=undefined;
    preview("engrave");
    pick(source.areas.findIndex(r=>(r.face??"front")===face && r.part===owner));
  }
  function cover(action:Area["mode"]){
    const region={...template("full").areas[0],...scope,...flags,mode:action};
    change({...rules,areas:[...rules.areas,region]});pick(rules.areas.length);
  }
  function onlyPart(){
    if(part===undefined || !confirm(t("將此面的允許區限於所選部件，保留所有禁區？","Limit this face’s allowed areas to the selected part? All exclusions remain.", "将此面的允许区限于所选部件，保留所有禁区？")))return;
    const areas=rules.areas.filter(r=>(r.face??"front")!==view||r.mode==="deny"||r.part===undefined||r.part===part)
      .map(r=>(r.face??"front")===view&&r.mode==="allow"?{...r,part}:r);
    const next={...rules,areas};
    change(next);focus(view,part,next);
  }
  const closeShape=()=>{
    const xs=vertices.map(p=>p[0]),ys=vertices.map(p=>p[1]);
    const x=Math.min(...xs),y=Math.min(...ys);
    const area:Area={x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y,shape:"polygon",points:vertices,mode,...scope,...flags};
    const next={...rules,areas:[...rules.areas,area]};
    if(!rulesSchema.safeParse(next).success)return say(t("請檢查交叉線、重疊點或區域設定","Check crossings, duplicate points or settings", "请检查交叉线、重叠点或区域设定"));
    pick(rules.areas.length);change(next);draw([]);
  };
  const ready=!vertices.length&&!!draft&&!!fingerprint(rules)&&fingerprint(draft.rules)===fingerprint(rules);
  const dirty=!!vertices.length||fingerprint(rules)!==fingerprint(draft?.rules??live?.rules??template("full"));
  async function commit(stage:"draft"|"live"){
    if(stage==="live"&&!confirm(t("確認已核對型號、比例及加工區？","Release reviewed regions for ", "确认已核对型号、比例及加工区？")+item.code+"?"))return;
    if(!rulesSchema.safeParse(rules).success){
      say(t("請核對尺寸 (1–500 mm)、字級 (0.1–50 mm) 及區域。","Check size (1–500 mm), type (0.1–50 mm) and areas.", "请核对尺寸 (1–500 mm)、字级 (0.1–50 mm) 及区域。"));
      return;
    }
    setBusy(true);
    try{
      say(t("試排中…","Testing…", "试排中…"));
      await new Promise(resolve=>setTimeout(resolve,40));
      const trial=await data?.measure?.(rules);
      await save(item,rules,stage,trial);
      report(trial);say(stage==="draft"?t("草稿已儲存","Draft saved", "草稿已储存"):t("已發布","Released", "已发布"));}
    catch{say(t("儲存失敗，請重新載入並核對版本。","Save failed. Reload and check revision.", "储存失败，请重新载入并核对版本。"));}
    finally{setBusy(false);}
  }
  return <>
    <div className="pd-tools"><button disabled={busy} onClick={()=>{if(!dirty||confirm(t("放棄未儲存變更？","Discard unsaved changes?", "放弃未储存变更？")))back();}}>← {t("返回列表","Products")}</button>
      {item.code} {item.artwork&&!rules.sizeMm?t("試排比例","Preview scale", "试排比例"):extent?.toFixed(2)+" mm"} · {t("發布版本","Release", "发布版本")} {live?.revision??"—"}
      <button disabled={busy||!data||!!vertices.length} onClick={()=>commit("draft")}>{t("儲存草稿","Save draft", "储存草稿")}</button>
      <button className="pd-main" disabled={busy||!data||!ready||!!(item.artwork&&(!rules.sizeMm||!rules.minText||!!data?.measure&&!sample))} onClick={()=>commit("live")}>{t("確認發布","Release", "确认发布")}</button>
    </div>
    {!data?<p>{failed?t("模型載入失敗","Load failed", "模型载入失败"):"…"}</p>:<div className="pd-panel">
      <div className="pd-stage">
      {data.get&&<div className="pd-scope">
        <div className="pd-tools">{faces.map((face,i)=><button key={face} disabled={busy||!!vertices.length}
          aria-pressed={view===face} onClick={()=>focus(face,part)}>
          {t(["正面","背面","左側","右側","頂面","底面"][i],["Front","Back","Left","Right","Top","Bottom"][i])} · {rules.areas.filter(a=>(a.face??"front")===face).length}
        </button>)}
        <select disabled={busy||!!vertices.length} aria-label={t("部件","Part")} value={part??""} onChange={e=>focus(view,e.target.value===""?undefined:+e.target.value)}>
          <option value="">{t("全部部件","All parts")}</option>
          {Array.from({length:item.parts??0},(_,i)=><option key={i} value={i}>{t("部件","Part")} {i+1} · {rules.areas.filter(r=>(r.face??"front")===view&&r.part===i).length}</option>)}
        </select></div>
        <div className="pd-tools">
          <button disabled={busy||!!vertices.length||rules.areas.length>=64} onClick={()=>cover("allow")}>{t("允許整個選區","Allow entire selection", "允许整个选区")}</button>
          <button disabled={busy||!!vertices.length||rules.areas.length>=64} onClick={()=>cover("deny")}>{t("禁止整個選區","Exclude entire selection", "禁止整个选区")}</button>
          {part!==undefined&&<button disabled={busy||!!vertices.length||!rules.areas.some(r=>(r.face??"front")===view&&r.mode==="allow"&&r.part===undefined)} onClick={onlyPart}>{t("只限此部件","Limit to part")}</button>}
        </div>
        {part!==undefined&&!mask?.owner.includes(part)&&<p>{t("所選部件在此面不可見，請切換角度。","Part not visible from this face. Switch views.", "所选部件在此面不可见，请切换角度。")}</p>}
        {view!=="front"&&<p>{t("印刷及 Logo 需逐面開啟。未設定即禁止。","Enable print and logo per face. Default blocked.", "印刷及 Logo 需逐面开启。未设定即禁止。")}</p>}
        {part!==undefined&&<p>{t("套用全部部件的規則，禁區優先。","All-part rules still apply. Denials take priority.", "套用全部部件的规则，禁区优先。")}</p>}
      </div>}
      <div className="pd-frame">
        <canvas ref={canvas} width={384} height={384}/>
        <svg viewBox="0 0 1 1" onPointerDown={e=>{if(busy||rules.areas.length>=64)return;if(shape==="polygon"){
              if(vertices.length<64)draw([...vertices,point(e) as [number,number]]);
              return;
            }
            origin.current=point(e);e.currentTarget.setPointerCapture(e.pointerId);}}
          onPointerMove={e=>{if(!origin.current)return;const [x,y]=origin.current,[u,v]=point(e);
            mark({x:Math.min(x,u),y:Math.min(y,v),w:Math.abs(x-u),h:Math.abs(y-v),mode,shape,...scope,...flags});}}
          onPointerCancel={()=>{origin.current=undefined;mark(undefined);}}
          onPointerUp={()=>{if(ghost&&ghost.w>.01&&ghost.h>.01){pick(rules.areas.length);change({...rules,areas:[...rules.areas,ghost]});}origin.current=undefined;mark(undefined);}}>
          {[...rules.areas,ghost].map((r,i)=>{
            if(!r||!visible(r))return null;
            const attrs={fill:r.mode==="deny"&&part===undefined?"#da533f66":"none",stroke:r.mode==="deny"?"#d44832":"#155c50",strokeWidth:i===idx?.006:.003};
            if(r.shape==="polygon")return <polygon key={i} points={r.points?.join(" ")} {...attrs}/>;
            return r.shape==="rect"?<rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} {...attrs}/>:<ellipse key={i} cx={r.x+r.w/2} cy={r.y+r.h/2} rx={r.w/2} ry={r.h/2} {...attrs}/>;
          })}
          <polyline points={vertices.join(" ")} fill="none" stroke="#f29121" strokeWidth=".006"/>
          {vertices.map(([x,y],i)=><circle key={i} cx={x} cy={y} r=".009" fill="#f29121"/>)}
        </svg>
      </div><p>{t("綠色可加工  /  紅色禁區  /  米色保留 · 灰色非所選部件","Green allowed · Red excluded · Beige protected", "绿色可加工  /  红色禁区  /  米色保留 · 灰色非所选部件")}</p></div>
      <fieldset disabled={busy}>
        {data.measure&&<section className="pd-results">
          <b>{t("前台浮雕試排","Relief preview", "前台浮雕试排")} · WINC + ◇</b>
          {sample?<TrialBadges row={sample} en={en}/>:<p>{t("儲存草稿後重算，發布後同步到前台。","Save to recalculate. Release to sync.", "储存草稿后重算，发布后同步到前台。")}</p>}
          {sample&&!sample.multiFaces&&!sample.combined&&!sample.pairSize&&<p>{t("未找到正面圖文組合。請分開試排或檢查權限及尺寸。","No front pair found. Try separately or review permissions and size.", "未找到正面图文组合。请分开试排或检查权限及尺寸。")}</p>}
          <strong role="status">{note}</strong>
        </section>}
        {item.artwork&&<>
          <strong>{t("工廠確認後才可發布，未填尺寸以 24 mm 試排","Confirm factory values before release. Preview uses 24 mm.", "工厂确认后才可发布，未填尺寸以 24 mm 试排")}</strong>
          {item.review&&<p>{t("原檔有異常，請先核對工廠版本。","Review source exceptions first.", "原档有异常，请先核对工厂版本。")}</p>}
          <label>{t("最大外形尺寸","Largest dimension")} mm
            <input type="number" min="1" max="500" step=".1" value={rules.sizeMm??""} onChange={e=>change({...rules,sizeMm:e.target.value?+e.target.value:undefined})}/></label>
        </>}
        <label>{t("最小字級","Minimum type size", "最小字级")} mm
          <input type="number" min=".1" max="50" step=".1" value={rules.minText??""} onChange={e=>change({...rules,minText:e.target.value?+e.target.value:undefined})}/></label>
        <b>01 {t("預覽加工方式","Preview process", "预览加工方式")}</b>
        <select aria-label={t("預覽加工方式","Preview process", "预览加工方式")} value={op} onChange={e=>preview(e.target.value as Operation)}>
          {["engrave","print","engraveLogo","printLogo"].map((v,i)=><option key={v} value={v}>{enName(i,t)}</option>)}
        </select>
        {op==="engrave"&&data.get&&<p>{t("凹字及平面字須另按實際表面覆核。","Check flat or recessed lettering separately.", "凹字及平面字须另按实际表面覆核。")}</p>}
        <label>{t("安全距離","Margin", "安全距离")} {rules.margin} mm</label>
        <input type="range" min=".5" max="4" step=".1" value={rules.margin} onChange={e=>change({...rules,margin:+e.target.value})}/>
        <b>02 {t("在模型上拖畫","Drag on the model", "在模型上拖画")}</b>
        <div className="pd-tools">{(["rect","ellipse","polygon"] as const).map(s=><button key={s} aria-pressed={shape===s} onClick={()=>{tool(s);draw([]);}}>{s==="polygon"?t("自由輪廓","Polygon", "自由轮廓"):s==="rect"?t("矩形","Box"):t("橢圓","Oval", "椭圆")}</button>)}
        {(["allow","deny"] as const).map(s=><button key={s} aria-pressed={mode===s} onClick={()=>paint(s)}>{s==="allow"?t("允許","Allow", "允许"):t("禁止","Deny")}</button>)}</div>
        {shape==="polygon"&&<div className="pd-tools">{t("按順序點選","Tap vertices", "按顺序点选")} · {vertices.length}/64
          <button disabled={!vertices.length} onClick={()=>draw(vertices.slice(0,-1))}>{t("退一步","Undo")}</button>
          <button disabled={vertices.length<3} onClick={closeShape}>{t("閉合輪廓","Close shape", "闭合轮廓")}</button>
        </div>}
        <b>03 {t("區域與權限","Areas & permissions", "区域与权限")}</b>
        <select aria-label={t("區域與權限","Areas and permissions", "区域与权限")} value={idx} onChange={e=>pick(+e.target.value)}>{!matching.length&&<option value={-1}>{t("此選區未設獨立規則","No specific rules", "此选区未设独立规则")}</option>}{rules.areas.map((r,i)=>visible(r)&&<option key={i} value={i}>#{i+1} {r.mode==="deny"?t("禁止加工","Excluded"):t("可加工","Allowed")} · {r.shape==="polygon"?t("自由輪廓","Polygon", "自由轮廓"):r.shape==="rect"?t("矩形","Box"):t("橢圓","Oval", "椭圆")}</option>)}</select>
        {a?.mode==="allow"&&<div className="pd-tools">{(["engrave","print","logo"] as const).map((k,i)=><label key={k}><input type="checkbox" checked={!!a[k]&&(view==="front"||k==="engrave"||!!a.multiProcess)} onChange={e=>patch({
          ...(view!=="front"&&!a.multiProcess?{print:false,logo:false}:{}),[k]:e.target.checked,multiProcess:!!item.artwork})}/> {[t("刻字","Engrave"),t("印刷","Print"),"Logo"][i]}</label>)}</div>}
        <div className="pd-tools"><button disabled={!a} onClick={()=>{change({...rules,areas:rules.areas.filter((_,i)=>i!==idx)});pick(matching.filter(i=>i!==idx).map(i=>i>idx?i-1:i)[0]??-1);}}>{t("刪除區域","Delete area", "删除区域")}</button>
        <button disabled={!live} onClick={()=>{change(live!.rules);focus("front",undefined,live!.rules);report(live!.trial);}}>{t("載入已發布版","Load release", "载入已发布版")}</button></div>
        <p>{t("禁止優先。Logo 亦須勾選對應工藝。未允許的範圍不可加工。","Exclusions override permissions. Logo also requires a process. Unlisted areas are blocked.", "禁止优先。Logo 亦须勾选对应工艺。未允许的范围不可加工。")}</p>
        {data.fixture==="button"&&<p>{t("四孔鈕原型 · 模擬孔位","Prototype · simulated holes", "四孔钮原型 · 模拟孔位")}</p>}
        {!mask?.cells.some(c=>c>mask.scale*rules.margin)&&<strong>{t("此工藝無可用範圍","No area for this process", "此工艺无可用范围")}</strong>}
        {!data.measure&&<strong role="status">{note}</strong>}
      </fieldset>
    </div>}
  </>;
}
function enName(i:number,t:ReturnType<typeof useArtworkText>){
  return [t("文字 · 凸字","Text · Raised"),t("文字 · 印刷","Text · Print"),t("Logo · 雕刻 / 壓紋","Logo · Relief", "Logo · 雕刻 / 压纹"),t("Logo · 印刷","Logo · Print")][i];
}
