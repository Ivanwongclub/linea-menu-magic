import {useEffect,useMemo,useRef,useState} from "react";
import {useEditorStore} from "../store/useEditorStore";
import {glyphOutlines} from "../lib/glyphOutlines";
import {logoOutlines,parseLogoSvg} from "../lib/logoGeometry";
import {layoutText,type TypefaceMetrics} from "../lib/textLayout";
import {placementBoxes,type FaceMap} from "../lib/faceSafety";
import {processFaces,type LayoutFace} from "../lib/layoutFaces";
import {nearbyFaces,reviewSize} from "../lib/layoutReview";
import type {Layer} from "../lib/recipe";
import type {Rules} from "../lib/processingRules";
import type {LogoSource} from "../hooks/useLogoAssets";
import {useLayerStrokes} from "../hooks/useLayerStrokes";

type Context=NonNullable<ReturnType<typeof useEditorStore.getState>["layoutFonts"]>;
const images=new WeakMap<FaceMap,HTMLCanvasElement>();
function reliefImage(map:FaceMap){
  const cached=images.get(map);
  if(cached)return cached;
  const n=map.size,canvas=document.createElement("canvas");
  canvas.width=canvas.height=n;
  const ctx=canvas.getContext("2d")!,image=ctx.createImageData(n,n);
  for(let k=0;k<n*n;k++){
    if(map.owner[k]<0)continue;
    const diff=(j:number)=>map.owner[k+j]>=0?Math.max(-1,Math.min(1,map.depth[k]-map.depth[k+j])):1;
    const v=160+50*(diff(-1)+diff(n)-diff(1)-diff(-n))+20*Math.cos(k%n/n*5);
    image.data.set([v+22,v+9,v-13,255],((n-1-Math.floor(k/n))*n+k%n)*4);
  }
  ctx.putImageData(image,0,0);
  images.set(map,canvas);
  return canvas;
}

export function FacePreview({context,side,layers,ratio=1,logoSources=empty}:{logoSources?:Record<string,LogoSource>;context:Context;side:LayoutFace;layers:Layer[];ratio?:number}){
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const frame=requestAnimationFrame(()=>{
      const canvas=ref.current;
      if(!canvas)return;
      const map=context.getMap(side),n=map.size,ctx=canvas.getContext("2d")!;
      canvas.width=canvas.height=n;
      ctx.drawImage(reliefImage(map),0,0);
      ctx.translate(n/2,n/2);
      const scale=map.scale/ratio;
      function trace(x:number,y:number,angle:number,outlines:ReturnType<typeof glyphOutlines>){
        ctx.save();ctx.scale(scale,-scale);ctx.translate(x,y);ctx.rotate(angle);
        for(const outline of outlines){
          ctx.beginPath();
          for(const ring of [outline.outer,...outline.holes]){
            ring.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));
            ctx.closePath();
          }
          ctx.fill("evenodd");
        }
        ctx.restore();
      }
      for(const l of layers){
        if(!l.visible||(l.placement.face??"front")!==side)continue;
        ctx.fillStyle=l.kind==="logo"?"#c43d16":"#00574d";
        if(l.kind==="text"){
          const font=context.fonts[l.content.font.key];
          if(font)for(const g of layoutText(font.data as unknown as TypefaceMetrics,l)){
            if(g.char.trim())trace(g.x,g.y,g.rotationZ,glyphOutlines(font,g.char,l.style.text_size_mm));
          }
          continue;
        }
        const logo=logoSources[l.id];
        if(logo?.kind==="svg"){
          const shape=parseLogoSvg(logo.svg);
          if(shape){
            const {x,y}=l.placement.centre_mm;
            trace(x,y,-l.placement.rotation_deg*Math.PI/180,logoOutlines(shape,l.content.width_mm));
            continue;
          }
        }
        for(const b of placementBoxes(l)){
          const w=Math.max(6,b.w*scale),h=Math.max(6,b.h*scale);
          ctx.save();ctx.translate(b.x*scale,-b.y*scale);ctx.rotate(-b.angle);ctx.fillRect(-w/2,-h/2,w,h);ctx.restore();
        }
      }
    });
    return ()=>cancelAnimationFrame(frame);
  },[context,side,layers,ratio,logoSources]);
  return <canvas aria-hidden ref={ref} className="aspect-square w-full"/>;
}

const empty:Record<string,LogoSource>={};
export function LayoutDesk({context,layers,preview,active,rules,extent,en,front,ratio,logoSources=empty,arrangeGroup,hasOverview}:{
  hasOverview?:boolean;context:Context;layers:Layer[];preview?:Layer[];active:string;rules:Rules;extent:number;en:boolean;
  front:(face:LayoutFace)=>void;ratio:number;logoSources?:Record<string,LogoSource>;arrangeGroup:(id:string)=>void;
}){
  const [picked,pick]=useState<string[]>([]);
  const [note,say]=useState("");
  const [open,expand]=useState(false);
  useEffect(()=>{if(preview)expand(true)},[preview]);
  const visible=useMemo(()=>layers.filter(l=>l.visible),[layers]);
  const shown=preview??visible;
  const strokes=useLayerStrokes(shown,logoSources);
  const risks=useMemo(()=>ratio===1&&nearbyFaces(shown,context.getMap,context.fonts,rules.margin),[shown,context,ratio,rules]);
  const t=(a:string,b:string)=>en?b:a;
  const store=useEditorStore.getState;
  const groups=[...new Map(layers.flatMap(l=>l.layoutGroup?[[l.layoutGroup.id,l.layoutGroup] as const]:[])).values()];
  const selected=visible.filter(l=>!l.layoutGroup&&picked.includes(l.id));
  const faceNames=en?["Front","Back","Left","Right","Top","Bottom"]:["正面","背面","左側","右側","頂面","底面"];
  const cls="rounded border border-teal-900/20 bg-white px-2 py-1 disabled:opacity-40 hover:border-teal-700";
  return <div className="mb-2 space-y-2" data-testid="layout-desk">
    {(!hasOverview||preview)&&<>
    <button type="button" aria-expanded={open} className="flex w-full items-center justify-between font-semibold" onClick={()=>expand(!open)}>
      {preview?t("試排預覽","Proposed layout"):t("加工面預覽","Face previews")} <span>{open?"−":"＋"}</span></button>
    {open&&<div className="grid grid-cols-3 gap-1">
      {processFaces.map((f,i)=>{
        const count=shown.filter(l=>(l.placement.face??"front")===f).length;
        const enabled=rules.areas.some(a=>(a.face??"front")===f&&a.mode==="allow"&&(a.engrave||a.print));
        return <button type="button" key={f} data-testid={"preview-"+f} onClick={()=>front(f)}
          className={cls+(count?" ring-1 ring-teal-700":"")}><FacePreview context={context} layers={shown} ratio={ratio} side={f} logoSources={logoSources}/>
          {faceNames[i]} {count||(!enabled?"×":"")}</button>;
      })}
      <small className="col-span-3">{t("位置示意　綠 · 文字　橙 · Logo　× 未開放","Footprints · Teal text / Orange logo / × Closed")}</small>
    </div>}
    </>}
    {risks&&<p role="status" className="text-amber-900">{t("跨面位置接近，請覆核間距及凹刻深度。","Nearby faces · review spacing and cut depth.")}</p>}
    {shown.map(l=>{
      const {small,span,stroke}=reviewSize(l,rules.minText??1,strokes[l.id]?.strokeMm);
      const label=l.kind==="logo"?"Logo":l.content.value;
      const row=layers.find(r=>r.id===l.id);
      return <div key={l.id} className="flex flex-wrap items-center gap-1">
        {visible.length>1&&!row?.layoutGroup&&<input type="checkbox" aria-label={t("分組選取 ","Group ")+label} checked={picked.includes(l.id)}
          onChange={e=>pick(e.target.checked?[...picked,l.id]:picked.filter(id=>id!==l.id))}/>}
        <button type="button" className={"max-w-[45%] truncate "+(l.id===active?"font-bold underline":"")} onClick={()=>{
          if(!preview)store().select({kind:"layer",id:l.id});
          front(l.placement.face??"front");
        }}>{label||"Aa"}</button>
        {preview&&<button type="button" className="font-semibold" onClick={()=>front(l.placement.face??"front")}>
          {faceNames[processFaces.findIndex(side=>side===(l.placement.face??"front"))]??t("斜面","Tilt")} ↗</button>}
        <span className="ml-auto">{l.kind==="logo"?t("短邊","Short"):t("字高","Type")} {span.toFixed(2)} mm</span>
        {small&&<small className="w-full rounded bg-amber-50 px-1 text-amber-900">{t("細節偏小，建議放大覆核","Review small details")}{stroke!=null?" · "+t("筆畫 ","Stroke ")+stroke+" mm":""}</small>}
      </div>;
    })}
    {selected.length>0&&<button type="button" className={cls} disabled={selected.length<2} onClick={()=>{
      store().groupLayout(selected.map(l=>l.id),t("圖文組 ","Set ")+(groups.length+1));pick([]);say("");
    }}>{t("建立分組","Group")} · {selected.length}</button>}
    {groups.map(g=><div className="flex flex-wrap gap-1 rounded-lg bg-white p-1" key={g.id}>
      <input className="w-full rounded border px-1 font-semibold" aria-label={t("分組名稱","Group name")} maxLength={40} key={g.name} defaultValue={g.name}
        onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();e.currentTarget.blur()}}}
        onBlur={e=>{const name=e.target.value.trim();if(name&&name!==g.name)store().editLayoutGroup(g.id,{name});else e.target.value=g.name}}/>
      <div className="flex w-full gap-1 overflow-x-auto">{layers.filter(l=>l.layoutGroup?.id===g.id).map(l=>
        <button type="button" key={l.id} className="shrink-0 rounded bg-teal-50 px-1" disabled={!l.visible}
          onClick={()=>{store().select({kind:"layer",id:l.id});front(l.placement.face??"front")}}>
          {l.visible?"":"◌ "}{l.kind==="text"?l.content.value:"Logo"} ↗</button>)}</div>
      <button type="button" className={cls} onClick={()=>store().editLayoutGroup(g.id,"pin")}>{g.pinned?t("解除固定","Unpin"):t("固定排版","Pin layout")}</button>
      <button type="button" className={cls} disabled={g.pinned||!visible.some(l=>l.layoutGroup?.id===g.id)} onClick={()=>arrangeGroup(g.id)}>{t("只排此組","Arrange set")}</button>
      <button type="button" className={cls} onClick={()=>say(store().copyLayoutGroup(g.id,extent,rules)?t("已複製並排位","Copy placed"):t("請顯示全組並確認有足夠空間","Show all members and check space"))}>{t("複製","Copy")}</button>
      <button type="button" className={cls} onClick={()=>store().editLayoutGroup(g.id,"unpack")}>{t("解組","Ungroup")}</button>
    </div>)}
    <div role="status">{note}</div>
  </div>;
}
