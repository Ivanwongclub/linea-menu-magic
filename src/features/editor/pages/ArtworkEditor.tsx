import type { Rules } from "../lib/processingRules";
import { examples } from "../lib/artworkExamples";
import { ArtworkMarking } from "./ArtworkMarking";
import { useEffect,useMemo,useRef,useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Eye,EyeOff,RotateCcw } from "lucide-react";
import { catalogue,loadDisplay,type DisplayModel } from "../lib/displayGeometry";
import { viewer } from "../lib/artworkViewer";
import { finishNames } from "../lib/materials/approvedPreview";
import "./artwork.css";

export function ArtworkEditor({samples}:{samples?:Record<string,Rules>}={}){
  const [query,change]=useSearchParams();
  const [models,set]=useState<DisplayModel[]>([]);
  const [failed,fail]=useState(false);
  useEffect(()=>{
    if(samples)return;
    const abort=new AbortController();
    catalogue(abort.signal).then(set).catch(()=>{if(!abort.signal.aborted)fail(true);});
    return ()=>abort.abort();
  },[samples]);
  const id=query.get("artwork");
  const all=[...models,...examples];
  const model=all.find(m=>m.id===id||m.key===id);
  return <main className="ae">
    <header>{samples?<b>WINC　/　3D Editor</b>:<a href="/designer-studio/trim-library">WINC　/　3D Editor</a>}
      <select aria-label="模型" value={model?.id||""} onChange={e=>change({artwork:e.target.value})}>
        <option value="" disabled>選擇模型</option>
        {all.map(m=><option value={m.id} key={m.id}>#{m.id}　{m.category}</option>)}
      </select>
    </header>
    {model?<Workspace key={model.id} model={model} sampleRules={samples?.[model.id]}/>:<p>{failed?"圖鑑載入失敗，請重新整理或選擇示範。":models.length?"請選擇模型":"正在載入圖鑑…"}</p>}
  </main>;
}

function Workspace({model:m,sampleRules}:{model:DisplayModel;sampleRules?:Rules}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const view=useRef<ReturnType<typeof viewer>>();
  const down=useRef([0,0]);
  const [progress,set]=useState(0);
  const [finish,paint]=useState(finishNames[3]);
  const [selected,select]=useState(-1);
  const [hidden,hide]=useState(new Set<number>());
  const [custom,customize]=useState(!m.chunks.length);
  const [opened,setOpened]=useState(!m.chunks.length);
  const [solo,isolate]=useState(false);
  const [page,turn]=useState(0);
  const [attempt,retry]=useState(0);
  const ends=useMemo(()=>{let sum=0;return m.layers.map(n=>sum+=n);},[m]);
  useEffect(()=>{
    const abort=new AbortController();
    set(0);
    loadDisplay(m,abort.signal,n=>set(Math.floor(n*99))).then(parts=>{
      if(abort.signal.aborted){parts.forEach(g=>g.dispose());return;}
      view.current=viewer(canvas.current!,parts);
      set(100);
    }).catch(()=>{if(!abort.signal.aborted)set(-1);});
    return ()=>{abort.abort();view.current?.dispose();view.current=undefined;};
  },[m,attempt]);
  useEffect(()=>{
    if(progress===100)view.current?.apply(finish);
  },[finish,progress]);
  useEffect(()=>{
    if(progress===100)view.current?.show(ends,custom?-1:selected,hidden,solo,m.points.includes(selected));
  },[progress,selected,hidden,solo,ends,m,custom]);
  useEffect(()=>{
    if(selected>=0)document.querySelector(".ae-list [data-active=true]")?.scrollIntoView({block:"nearest"});
  },[selected,page]);
  function choose(i:number){
    if(i<0||i>=ends.length)return;
    select(i);turn(Math.floor(i/50));
    const next=new Set(hidden);next.delete(i);hide(next);
    if(m.points.includes(i))isolate(true);
  }
  function toggle(i:number){
    const next=new Set(hidden);
    if(next.has(i))next.delete(i);else next.add(i);
    hide(next);isolate(false);
  }
  const start=page*50;
  const pages=Math.ceil(ends.length/50);
  return <section>
    <div className="ae-stage">
      <canvas aria-label="3D artwork" ref={canvas} onPointerDown={e=>down.current=[e.clientX,e.clientY]}
        onPointerUp={e=>{
          if(custom||Math.hypot(e.clientX-down.current[0],e.clientY-down.current[1])>4)return;
          const r=e.currentTarget.getBoundingClientRect();
          choose(view.current?.pick((e.clientX-r.left)*2/r.width-1,1-(e.clientY-r.top)*2/r.height,ends)??-1);
        }}/>
      <div>#{m.id}　/　{m.faces.toLocaleString()} 面</div>
      {progress===100?<footer>{custom?"拖動旋轉　於右方正面圖定位":"拖動旋轉　滾輪縮放　點選部件"}<button onClick={()=>{isolate(false);view.current?.reset();}}><RotateCcw size={15}/> 重設視角</button></footer>:
        <strong role="status">{progress<0?<button onClick={()=>retry(attempt+1)}>載入失敗 · 重試</button>:`完整精度　${progress}%`}</strong>}
    </div>
    <aside>
      <small>01　/　FINISH</small>
      <select aria-label="表面處理" value={finish} onChange={e=>paint(e.target.value)}>
        {finishNames.map((n,i)=><option key={n} value={n}>{String(i+1).padStart(2,"0")}　{n.slice(5).replace(/-/g," ")}</option>)}
      </select>
      <div className="ae-tabs">
        <button aria-pressed={!custom} onClick={()=>customize(false)}>圖層</button>
        <button aria-pressed={custom} onClick={()=>{hide(new Set());isolate(false);setOpened(true);customize(true);}}>文字及 Logo</button>
      </div>
      {opened&&<div hidden={!custom}>
        {selected>=0&&<button onClick={()=>select(-1)}>圖層 {selected+1} · 改為全件搜尋</button>}
        {progress===100&&view.current?<ArtworkMarking active={custom} sampleRules={sampleRules} stage={view.current} model={m} target={selected>=0?selected:undefined}/>:<p>等待模型載入…</p>}
      </div>}
      {!custom&&<>
      <small>02　/　LAYERS</small>
      <h2>圖層　{solo?1:ends.length-hidden.size} / {ends.length}</h2>
      <p>{m.kind==="stl"?"STL · 按共用頂點分件":m.kind==="glb"?"GLB · 節點及圖元":"OBJ · 原始群組"}　·　外觀預覽</p>
      {!!m.missing&&<p className="ae-alert">檔頭與實際面數相差 {Math.abs(m.missing)} 面，待工廠覆核。</p>}
      {!!m.points.length&&<p className="ae-alert">{m.points.length} 組零面積，選取後以頂點標示。</p>}
      <nav><button disabled={selected<0||hidden.has(selected)} onClick={()=>isolate(!solo)}>{solo?"退出單獨顯示":"單獨顯示"}</button>
        <button onClick={()=>{hide(new Set());isolate(false);select(-1);}}>顯示全部</button></nav>
      {pages>1&&<nav><button disabled={!page} onClick={()=>turn(page-1)}>‹</button>
        <form onSubmit={e=>{e.preventDefault();choose(Number(new FormData(e.currentTarget).get("layer"))-1);}}>
          <input aria-label="跳至圖層" key={selected} name="layer" type="number" min={1} max={ends.length} defaultValue={selected<0?"":selected+1} placeholder="圖層 #" />
          <button>前往</button>
        </form>
        <button disabled={page+1===pages} onClick={()=>turn(page+1)}>›</button></nav>}
      <div className="ae-list" key={page}>
        {m.layers.slice(start,start+50).map((n,k)=>{
          const i=k+start,visible=solo?selected===i:!hidden.has(i);
          return <div key={i} data-active={selected===i}>
            <button aria-pressed={visible} aria-label={`圖層 ${i+1} 可見`} onClick={()=>solo&&i!==selected?(isolate(false),choose(i)):toggle(i)}>
              {visible?<Eye size={17}/>:<EyeOff size={17}/>}</button>
            <button aria-pressed={selected===i} onClick={()=>choose(i)}>
              {m.kind==="glb"?`節點 ${m.parents[i]+1} · `:""}圖層 {i+1}<span>{m.points.includes(i)?"頂點":n.toLocaleString()+" 面"}</span>
            </button>
          </div>;
        })}
      </div>
      </>}
    </aside>
  </section>;
}
