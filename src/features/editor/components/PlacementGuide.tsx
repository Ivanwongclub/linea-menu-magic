import { Vector3 } from "three";
import { faces, rankLayouts, toFace, type LayoutFace } from "../lib/layoutFaces";
import { lineBreak } from "../lib/textLayout";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { obscured } from "../lib/surfaceText";
import { layerRelief, type Layer } from "../lib/recipe";
import { useEditorStore } from "../store/useEditorStore";

export function PlacementGuide({layer,en,groups,front,eye,multiFace}:{multiFace:boolean;front:(view:LayoutFace)=>void;eye:()=>{x:number;y:number;z:number}|undefined;layer:Layer;en:boolean;groups:{name:string;visible:boolean}[]}) {
  const guide=useEditorStore(s=>s.guide);
  const [compact,collapse]=useState(false);
  const [open,toggle]=useState(false);
  const [choice,choose]=useState(layer.placement.targetPart);
  const [result,setResult]=useState("");
  const [options,setOptions]=useState<Layer[]>([]);
  const [active,setActive]=useState(0);
  const [warning,warn]=useState(false);
  const [busy,setBusy]=useState(false);
  const previous=useRef(layer);
  useEffect(()=>{
    if(previous.current!==layer){setResult("");setOptions([]);}
    previous.current=layer;
  },[layer]);
  useEffect(()=>{choose(layer.placement.targetPart)},[layer.placement.targetPart]);
  const [view,setView]=useState<LayoutFace>(layer.placement.face??"front");
  const [hint,setHint]=useState<number>();
  const directional=multiFace && layer.kind==="text" && layerRelief(layer).type==="emboss";
  useEffect(()=>{setView(layer.placement.face??"front");setHint(undefined)},[layer]);
  const face=directional?view:"front";
  const preview=face!==(layer.placement.face??"front");
  const candidate={...layer,placement:{...layer.placement,targetPart:choice,face,
    ...(directional?{surfaceFit:true,conform:true}:{})}};
  const [silhouette,setSilhouette]=useState("");
  const canvas=useRef<HTMLCanvasElement>(null);
  const data=(open||options.length)?guide?.(candidate):undefined;
  const map=data?.map,margin=data?.margin,target=data?.target;
  useEffect(()=>{
    if(!map||!canvas.current)return;
    const ctx=canvas.current.getContext("2d")!;
    const n=map.size,image=ctx.createImageData(n,n);
    map.cells.forEach((value,i)=>{
      if(map.owner[i]<0)return;
      const safe=value>map.scale*margin && (target===undefined||map.owner[i]===target);
      image.data.set(safe?[38,147,127,255]:[200,109,68,255],4*((n-1-Math.floor(i/n))*n+i%n));
    });
    ctx.putImageData(image,0,0);
    setSilhouette(canvas.current.toDataURL());
  },[map,margin,target,open,compact]);
  useEffect(()=>{
    if(!layer.placement.surfaceFit || !guide || layer.kind!=="text") {warn(false);return;}
    const {map,boxes}=guide(layer);
    const relief=layerRelief(layer);
    const check=()=>{
      const camera=eye();
      if(!camera)return;
      const pos=toFace(new Vector3(camera.x,camera.y,camera.z),layer.placement.face);
      warn(boxes.some(b=>[-.35,0,.35].some(t=>obscured(map,b.x+t*b.w*Math.cos(b.angle),
        b.y+t*b.w*Math.sin(b.angle),relief.type==="emboss"?relief.depth_mm:.02,pos))));
    };
    check();
    const timer=setInterval(check,250);
    return ()=>clearInterval(timer);
  },[layer,guide,eye]);
  useEffect(()=>{setOptions([]);setResult("")},[guide]);
  if(!guide)return null;
  const apply=(fit:Layer|undefined,index:number)=>{
    const store=useEditorStore.getState();
    if(!fit||fit.kind!=="text"||store.faceCheck?.(fit)!==true){
      setResult(en?"No fit · try another part or shorter text":"未能排入 · 請換部件或縮短文字");
      return;
    }
    store.beginDrag();
    store.updateLayer(layer.id,{placement:fit.placement,style:fit.style});
    store.endDrag();
    previous.current=useEditorStore.getState().recipe.layers.find(l=>l.id===layer.id)??layer;
    setResult("✓");
    setActive(index);
    requestAnimationFrame(()=>front(fit.placement.face??"front"));
    toggle(false);
  };
  const smart=(twoRows=false)=>{
    setHint(undefined);
    setBusy(true);
    setResult("");
    setOptions([]);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      setBusy(false);
      const store=useEditorStore.getState();
      if(store.guide!==guide || !store.recipe.layers.includes(layer))return;
      const choices:Layer[]=[];
      const request:Layer={...candidate,placement:{...candidate.placement,surfaceFit:true,conform:true,
        twoRows:twoRows||undefined,edge:undefined,
        layout:twoRows?"straight":candidate.placement.layout}};
      store.fitArtwork?.(request,true,choices);
      setOptions(rankLayouts(choices));
      apply(choices[0],0);
      if(!choices.length){
        toggle(false);
        if(directional && !twoRows && request.kind==="text" && request.content.value.trim())
          setHint(store.sizeHint?.(request));
      }
    }));
  };
  const change=(reset:boolean)=>{
    const store=useEditorStore.getState();
    let next=reset?{...layer,placement:{...layer.placement,edge:undefined}}:store.traceEdge?.(candidate);
    if(reset&&next&&store.faceCheck?.(next)===false){
      const centre=store.suggestPlacement?.(next);
      if(centre)next={...next,placement:{...next.placement,centre_mm:centre}};
    }
    if(!next||store.faceCheck?.(next)!==true){
      toast.error(en?"No safe fit. Shorten the text or reduce its size.":"空間不足，請縮短文字或縮小字級。");
      return;
    }
    setResult("");
    store.beginDrag();
    store.updateLayer(layer.id,{placement:next.placement});
    store.endDrag();
    toggle(true);
  };
  const n=map?.size,s=map?.scale;
  const letters=layer.kind==="text"?Array.from(layer.content.value):[];
  const split=lineBreak(letters);
  const description=(o:Layer)=>o.placement.twoRows?(en?"2 rows":"雙行")+" "+o.placement.rotation_deg+"°":
    o.placement.edge?(en?"Edge":"沿邊"):o.placement.layout==="circle"?(en?"Arc":"圓弧"):o.placement.rotation_deg+"°";
  if(compact)return <button type="button" onClick={()=>collapse(false)}
    className="rounded-lg border bg-white px-3 py-2 text-teal-900 shadow-sm">Smart Layout ＋</button>;
  return <div className="mb-2 max-h-[65vh] w-fit max-w-full overflow-auto rounded-xl border border-slate-200 bg-white p-3 text-slate-900 shadow-lg">
    {groups.length>0&&<button type="button" onClick={()=>collapse(true)}
      aria-label={en?"Collapse layout":"收起排版"} className="float-right ml-1 rounded border px-2 py-1">−</button>}
    {directional && <div className="mb-2 flex w-fit gap-0.5 rounded-lg bg-slate-100 p-1" aria-label={en?"Text face":"排字面"}>
      {faces.map((side,i)=><button key={side} type="button" data-testid={"face-"+side}
        aria-pressed={face===side} disabled={busy}
        className="rounded-md px-2.5 py-1 text-slate-600 aria-pressed:bg-white aria-pressed:font-semibold aria-pressed:text-teal-800 aria-pressed:shadow-sm"
        onClick={()=>{setView(side);setOptions([]);setResult("");setHint(undefined);front(side);toggle(false)}}>
        {(en?["Front","Back","Left","Right"]:["正面","背面","左側","右側"])[i]}</button>)}
    </div>}
    {data&&<div hidden={!open} className="relative mx-auto mb-2 w-36 rounded-lg bg-slate-100">
      <canvas className="w-full" ref={canvas} width={n} height={n}/>
      <svg className="absolute inset-0" viewBox={`0 0 ${n} ${n}`}>
        {!preview&&data.boxes.map((b,i)=><rect key={i} transform={`translate(${n/2+b.x*s} ${n/2-b.y*s}) rotate(${-b.angle*180/Math.PI})`}
          x={-b.w*s/2} y={-b.h*s/2} width={b.w*s} height={b.h*s} fill="white" stroke="#17333a" strokeWidth="2"/>)}
      </svg>
      <div className="py-1 text-center text-[11px]"><span className="text-teal-800"><i className="inline-block size-2 rounded-full bg-[#26937f]"/> {en?"Try here":"可試排"}</span>　<span className="text-orange-800"><i className="inline-block size-2 rounded-full bg-[#c86d44]"/> {en?"Avoid":"避開"}</span></div>
    </div>}
    {groups.length>0&&layer.kind==="text"&&<div className="flex flex-wrap gap-1 mb-1">
      <select aria-label={en?"Layout part":"排字部件"} className="max-w-32 rounded-md border border-slate-200 bg-white px-1 py-1.5" value={choice??""}
        disabled={busy} onChange={e=>{setHint(undefined);choose(e.target.value===""?undefined:Number(e.target.value));toggle(true);setResult("");setOptions([])}}>
        <option value="">{en?"Auto · visible parts":"自動 · 可見部件"}</option>
        {groups.map((g,i)=><option key={i} value={i} disabled={!g.visible}>#{i+1} {g.name.replace(/^#\d+\s*/,"")}</option>)}
      </select>
      <button data-testid="smart-layout" disabled={busy} onClick={()=>smart()} className="rounded-md bg-teal-800 px-2 py-1 text-white">{busy?(en?"Finding layouts…":"排版中…"):"Smart Layout"}</button>
      {split>0&&<button type="button" data-testid="two-row-layout" disabled={busy}
        title={letters.slice(0,split).join("").trim()+" / "+letters.slice(split).join("").trim()}
        onClick={()=>smart(true)} className="rounded-md border border-teal-700 px-2 py-1 text-teal-900">
        {en?"2 rows":"雙行"}</button>}
    </div>}
    {(preview||choice!==layer.placement.targetPart)&&!result&&<div>{en?"Preview · apply with Smart Layout":"預覽中 · 按 Smart Layout 套用"}</div>}
    {hint&&<p data-testid="size-hint" className="rounded bg-amber-50 px-2 py-1 text-amber-900">
      {en?"Try a larger model":"試排尺寸建議"} · {hint} mm {en?"(preview only)":"（僅供預覽）"}</p>}
    {options.length>0&&<div className="flex gap-1 overflow-x-auto py-1">
      {options.map((o,i)=>{
        if(o.kind!=="text")return null;
        const {map,boxes}=guide(o),n=map.size;
        const chars=Array.from(o.content.value).filter(c=>c.trim());
        return <button key={i} data-testid="layout-option" aria-pressed={i===active}
          onClick={()=>apply(o,i)} className="rounded-lg border p-1 text-[11px] aria-pressed:border-teal-700 aria-pressed:bg-teal-50">
          <span className="block text-[10px] font-medium text-teal-800">{i===0?(en?"Recommended":"推薦"):(en?"Option ":"方案 ")+(i+1)}</span>
          <svg width="80" height="54" viewBox={`0 0 ${n} ${n}`} aria-hidden>
            <image href={silhouette||undefined} width={n} height={n} opacity=".6"/>
            {boxes.map((b,j)=><text key={j} transform={`translate(${n/2+b.x*map.scale} ${n/2-b.y*map.scale}) rotate(${-b.angle*180/Math.PI})`}
              textAnchor="middle" dominantBaseline="central" fontSize={b.h*map.scale*1.35} fontWeight="bold" textLength={b.w*map.scale} lengthAdjust="spacingAndGlyphs">{chars[j]}</text>)}
          </svg>
          {description(o)} · {o.style.text_size_mm.toFixed(2)}
        </button>
      })}
    </div>}
    {warning&&!preview&&<span role="status" className="text-amber-800">{en?"Check angle or obstruction":"角度過斜或文字可能被遮擋"}</span>}
    {result&&<div role="status" data-testid="layout-result" className="py-1">{result==="✓"&&layer.kind==="text"
      ? "✓ "+description(layer)+" · "+layer.style.text_size_mm.toFixed(2)+" mm"
      : result}</div>}
    <div className="mt-1 flex flex-wrap items-center gap-1 border-t pt-1 text-[11px]">
      {layer.placement.surfaceFit&&!preview&&<button className="rounded px-2 py-1 hover:bg-slate-100" onClick={()=>front(face)}>{en?"Face view":"正視排字面"}</button>}
      <button aria-pressed={open} className="rounded-md px-2 py-1 hover:bg-slate-100" onClick={()=>toggle(!open)}>{en?"Safe area":"安全範圍"} {open?"−":"+"}</button>
      {!preview&&layer.kind==="text"&&<button className="rounded-md px-2 py-1 text-teal-800 hover:bg-teal-50" onClick={()=>change(!!layer.placement.edge)}>
        {layer.placement.edge?(en?"Straighten":"回復直線"):(en?"Follow edge":"沿輪廓排字")}</button>}
    </div>
  </div>;
}
