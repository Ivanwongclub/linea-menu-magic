import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";

import { rulesSchema, template, type Rules, type Operation } from "../lib/processingRules";
import { fitPath, translate, usableFace, type Layout, type PathKind } from "../lib/artworkPlacement";
import type { viewer } from "../lib/artworkViewer";
import type { DisplayModel } from "../lib/displayGeometry";
import { validateLogoSvg, validateRasterLogo, MAX_LOGO_BYTES } from "../lib/logoSvg";

type Stage=ReturnType<typeof viewer>;
type Logo={image:HTMLImageElement;vector:boolean;name:string};

async function readLogo(file:File):Promise<Logo>{
  const vector=file.type==="image/svg+xml"||(!file.type&&/\.svg$/i.test(file.name));
  if(vector){
    if(file.size>MAX_LOGO_BYTES)throw Error("SVG 上限 200 KB。");
    const svg=await file.text();
    if(!validateLogoSvg(svg,file.size).ok||/<!DOCTYPE|\bhref\s*=|url\s*\(|\bon\w+\s*=/i.test(svg))
      throw Error("請將文字轉外框，使用封閉 SVG 路徑，移除外部連結。");
  }else if(!validateRasterLogo(file.type,file.size).ok)throw Error("請選擇 SVG（200 KB 內）或 PNG、JPEG（2 MB 內）。");
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();
    image.src=url;
    await image.decode();
    if(!image.naturalHeight||!image.naturalWidth)throw Error();
    return {image,vector,name:file.name};
  }catch{throw Error("圖檔無法解碼，請重新匯出。");}
  finally{URL.revokeObjectURL(url);}
}

export function ArtworkMarking({stage,model,target,sampleRules,active}:{active:boolean;stage:Stage;model:DisplayModel;target?:number;sampleRules?:Rules}){
  const [release,setRelease]=useState<Rules|null>();
  const [failed,fail]=useState(false);
  const [retry,again]=useState(0);
  useEffect(()=>{
    if(!model.chunks.length){setRelease(sampleRules??null);return;}
    const c=new AbortController();
    fail(false);
    (async()=>{
      const {supabase}=await import("@/integrations/supabase/client");
      const result=await supabase.from("artwork_processing").select("rules")
        .eq("model_key",model.key).eq("stage","live").abortSignal(c.signal).maybeSingle();
      if(result.error)throw result.error;
      const r=result.data?rulesSchema.parse(result.data.rules):null;
      if(r&&(!r.sizeMm||!r.minText))throw Error("Incomplete release");
      if(!c.signal.aborted)setRelease(r);
    })().catch(()=>{if(!c.signal.aborted)fail(true);});
    return ()=>c.abort();
  },[model,retry,sampleRules]);
  if(failed)return <button onClick={()=>again(retry+1)}>無法核對加工區 · 重試</button>;
  if(release===undefined)return <p>核對加工區…</p>;
  return <MarkForm active={active} stage={stage} model={model} target={target} release={release}/>;
}

function MarkForm({stage,model,target,release,active}:{active:boolean;stage:Stage;model:DisplayModel;target?:number;release:Rules|null}){
  const rules=useMemo(()=>release??template("full"),[release]);
  const min=rules.minText??1;
  const [size,resize]=useState(rules.sizeMm??24);
  const [text,write]=useState("WINC");
  const [height,setHeight]=useState(Math.max(min,Math.round(size*.95)/10));
  const [width,setWidth]=useState(Math.round(size*2)/10);
  const [kind,path]=useState<PathKind>("auto");
  const [process,setProcess]=useState<"print"|"engrave">("engrave");
  const [logo,load]=useState<Logo>();
  const [mode,tab]=useState<"text"|"logo">("text");
  const [error,say]=useState("");
  const [blocked,block]=useState(false);
  const [manual,move]=useState<{base:Layout;value:Layout}>();
  const [reset,auto]=useState(0);
  const request=useRef(0);
  const drag=useRef(false);
  const canvas=useRef<HTMLCanvasElement>(null);
  const art=mode==="logo"?logo:undefined;
  const op:Operation=mode==="text"?process:process==="print"?"printLogo":"engraveLogo";
  const base=useMemo(()=>stage.face(model.layers),[stage,model]);
  const valid=size>=1&&size<=500;
  const map=useMemo(()=>usableFace(base,rules,op,valid?size:24),[base,rules,op,size,valid]);
  const n=map.size;
  const glyphs=useMemo(()=>{
    if(!valid)return [];
    if(art){
      if(width<.1||width>size)return [];
      const w=width*map.scale;
      return [{w,h:w*art.image.naturalHeight/art.image.naturalWidth,char:""}];
    }
    if(mode==="logo"||height<min||height>size||!text.trim())return [];
    const ctx=document.createElement("canvas").getContext("2d")!;
    ctx.font="bold 100px Arial, sans-serif";
    const ratio=height*map.scale/100;
    return Array.from(text.trim()).map(char=>{
      const m=ctx.measureText(char);
      return {char,w:Math.max(m.width,m.actualBoundingBoxLeft+m.actualBoundingBoxRight)*ratio+1,
        h:Math.max(100,m.actualBoundingBoxAscent+m.actualBoundingBoxDescent)*ratio+1};
    });
  },[art,text,mode,height,width,min,map,size,valid]);
  const initial=useMemo(()=>fitPath(map,glyphs,rules.margin,kind,target),[map,glyphs,rules,kind,target,reset]);
  const layout=initial&&manual?.base===initial?manual.value:initial;
  useEffect(()=>{block(false);},[initial]);
  useEffect(()=>()=>stage.mark(null),[stage]);
  useEffect(()=>{
    if(!active){stage.mark(null);return;}
    const ctx=canvas.current!.getContext("2d")!;
    const pixels=ctx.createImageData(n,n);
    for(let i=0;i<n*n;i++){
      const k=(n-1-Math.floor(i/n))*n+i%n;
      if(map.owner[k]<0)continue;
      const safe=map.cells[k]>rules.margin*map.scale+.71&&(target===undefined||target===map.owner[k]);
      pixels.data.set(safe?[110,201,178,255]:[208,200,183,255],4*i);
    }
    ctx.putImageData(pixels,0,0);
    if(!layout){stage.mark(null);return;}
    const sheet=document.createElement("canvas");
    sheet.width=sheet.height=n*4;
    const ink=sheet.getContext("2d")!;
    ink.scale(4,4);
    ink.fillStyle=process==="engrave"?"#261b17":"#f8f4df";
    ink.font="bold "+height*map.scale+"px Arial, sans-serif";
    layout.marks.forEach((p,i)=>{
      ink.save();
      ink.translate(p.x+.5,n-.5-p.y);
      ink.rotate(-p.angle);
      if(art)ink.drawImage(art.image,-p.w/2,-p.h/2,p.w,p.h);
      else{
        const char=glyphs[i].char;
        const m=ink.measureText(char);
        ink.fillText(char,(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2,
          (m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2);
      }
      ink.restore();
    });
    ctx.drawImage(sheet,0,0,n,n);
    stage.mark(sheet);
  },[layout,map,target,rules,stage,height,art,glyphs,n,process,active]);
  function position(e:PointerEvent<HTMLCanvasElement>){
    if(!initial||!drag.current)return;
    const r=e.currentTarget.getBoundingClientRect();
    const point={x:(e.clientX-r.left)*n/r.width-.5,y:n-.5-(e.clientY-r.top)*n/r.height};
    const candidate=translate(map,initial,point,rules.margin);
    if(candidate)move({base:initial,value:candidate});
    block(!candidate);
  }
  function adapt(){
    if(!glyphs.length)return;
    const current=art?width:height;
    const floor=art?Math.min(width,Math.max(.1,size*.025)):min;
    for(let i=1;i<=6;i++){
      const next=Math.max(floor,Math.floor((current-(current-floor)*i/6)*10)/10);
      const ratio=next/current;
      const scaled=glyphs.map(g=>({w:art?g.w*ratio:(g.w-1)*ratio+1,h:art?g.h*ratio:(g.h-1)*ratio+1}));
      if(fitPath(map,scaled,rules.margin,kind,target)){
        if(art)setWidth(next);else setHeight(next);
        say("");return;
      }
    }
    say("已試至下限，仍無安全位置。請換部件或縮短文字。");
  }
  const limit=mode==="text"&&height<min;
  useEffect(()=>{say("");},[size,text,width,height,kind,target,process,mode]);
  return <div className="ae-mark">
    <nav><button aria-pressed={mode==="text"} onClick={()=>{request.current++;tab("text");say("");}}>文字</button>
      <button aria-pressed={mode==="logo"} onClick={()=>{tab("logo");if(logo&&!logo.vector)setProcess("print");}}>Logo</button></nav>
    <div className="ae-fields">
      <label>最大尺寸 mm<input type="number" min={1} max={500} value={size} onChange={e=>{
        const next=+e.target.value;
        resize(next);
        if(next>=1&&next<=500){
          setHeight(Math.max(min,Math.round(next*.095*10)/10));
          setWidth(Math.round(next*2)/10);
        }
      }}/></label>
      <label>{art||mode==="logo"?"圖寬":"字級"} mm<input type="number" step=".1" min={mode==="text"?min:.1} value={mode==="text"?height:width}
        onChange={e=>mode==="text"?setHeight(+e.target.value):setWidth(+e.target.value)}/></label>
    </div>
    {mode==="text"?<>
      <input autoComplete="off" aria-label="訂製文字" placeholder="輸入文字" maxLength={32} value={text} onChange={e=>write(e.target.value)}/>
      <select aria-label="文字路徑" value={kind} onChange={e=>path(e.target.value as PathKind)}>
        <option value="auto">自動尋找路徑</option><option value="straight">直線</option><option value="curve">弧線</option>
      </select></>:<>
      <label className="ae-file">選取 Logo<input type="file" accept=".svg,.png,.jpg,.jpeg" onChange={async e=>{
        const file=e.target.files?.[0];
        e.target.value="";
        if(!file)return;
        const token=++request.current;
        load(undefined);say("讀取中…");
        try{
          const result=await readLogo(file);
          if(request.current!==token)return;
          load(result);say("");
          if(!result.vector)setProcess("print");
        }catch(err){if(token===request.current)say((err as Error).message);}
      }}/></label>
      <p>{logo?.name}　SVG ≤ 200 KB · PNG / JPEG ≤ 2 MB，點陣圖只供印刷。圖檔只在本機預覽。</p>
    </>}
    <select aria-label="加工方式" value={process} onChange={e=>setProcess(e.target.value as typeof process)}>
      <option disabled={!!art&&!art.vector} value="engrave">雕刻位置預覽</option><option value="print">印刷位置預覽</option>
    </select>
    {!!model.missing&&<p className="ae-alert">檔頭面數不符，待工廠覆核。</p>}
    <p>{release&&size===release.sizeMm?"使用已發布尺寸及加工區":release?"變更尺寸試排，須重新確認":"試排參考值，未經工廠確認"} · 安全距離 {rules.margin} mm · 最小字級 {min} mm</p>
    <canvas width={n} height={n} aria-label="加工位置" ref={canvas}
      onPointerDown={e=>{drag.current=true;e.currentTarget.setPointerCapture(e.pointerId);position(e);}}
      onPointerMove={position} onLostPointerCapture={()=>{drag.current=false;}}/>
    <p role="status" className={error||blocked||!layout?"ae-alert":""}>
      {error||(!valid?"尺寸須為 1 至 500 mm。":limit?"字級低於下限，請調大。":mode==="logo"&&!art?"請選取 Logo。":
       !layout?"未找到安全位置。請縮短文字、調整大小或更換部件。":blocked?"超出可加工區，已保留上次位置。":
       "在綠色區拖動定位 · 圖層 "+(layout.owner+1))}</p>
    {!layout&&glyphs.length>0?<button onClick={adapt}>縮小至可用尺寸</button>:
      <button onClick={()=>auto(reset+1)}>重新自動定位</button>}
  </div>;
}
