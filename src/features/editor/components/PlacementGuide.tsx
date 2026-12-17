import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { Layer } from "../lib/recipe";
import { useEditorStore } from "../store/useEditorStore";

export function PlacementGuide({layer,en}:{layer:Layer;en:boolean}) {
  const guide=useEditorStore(s=>s.guide);
  const blocked=useEditorStore(s=>s.faceBlocked);
  const [open,toggle]=useState(false);
  const canvas=useRef<HTMLCanvasElement>(null);
  const data=(open||blocked)?guide?.(layer):undefined;
  const map=data?.map,margin=data?.margin,target=data?.target;
  useEffect(()=>{
    if(!(open||blocked)||!map||!canvas.current)return;
    const ctx=canvas.current.getContext("2d")!;
    const n=map.size,image=ctx.createImageData(n,n);
    map.cells.forEach((value,i)=>{
      if(map.owner[i]<0)return;
      const safe=value>map.scale*margin && (target===undefined||map.owner[i]===target);
      image.data.set(safe?[38,147,127,255]:[200,109,68,255],4*((n-1-Math.floor(i/n))*n+i%n));
    });
    ctx.putImageData(image,0,0);
  },[map,margin,target,open,blocked]);
  if(!guide)return null;
  const change=(reset:boolean)=>{
    const store=useEditorStore.getState();
    let next=reset?{...layer,placement:{...layer.placement,edge:undefined}}:store.traceEdge?.(layer);
    if(reset&&next&&store.faceCheck?.(next)===false){
      const centre=store.suggestPlacement?.(next);
      if(centre)next={...next,placement:{...next.placement,centre_mm:centre}};
    }
    if(!next||store.faceCheck?.(next)!==true){
      toast.error(en?"No safe fit. Shorten the text or reduce its size.":"空間不足，請縮短文字或縮小字級。");
      return;
    }
    store.beginDrag();
    store.updateLayer(layer.id,{placement:next.placement});
    store.endDrag();
    toggle(true);
  };
  const n=map?.size,s=map?.scale;
  return <div className="mb-2 w-fit rounded-xl border bg-white p-2 text-slate-900 shadow-md">
    {data&&<div className="relative mx-auto mb-2 w-36 rounded-lg bg-slate-100">
      <canvas className="w-full" ref={canvas} width={n} height={n}/>
      <svg className="absolute inset-0" viewBox={`0 0 ${n} ${n}`}>
        {data.boxes.map((b,i)=><rect key={i} transform={`translate(${n/2+b.x*s} ${n/2-b.y*s}) rotate(${-b.angle*180/Math.PI})`}
          x={-b.w*s/2} y={-b.h*s/2} width={b.w*s} height={b.h*s} fill="white" stroke="#17333a" strokeWidth="2"/>)}
      </svg>
      <div className="py-1 text-center text-[11px]"><span className="text-teal-800">{en?"Front · usable":"正面 · 可用"}</span>　<span className="text-orange-800">{en?"Avoid":"避開"}</span></div>
    </div>}
    <div className="flex flex-wrap gap-2">
      <button aria-pressed={open} className="rounded-md px-2 py-1 hover:bg-slate-100" onClick={()=>toggle(!open)}>{en?"Safe area":"安全範圍"} {open?"−":"+"}</button>
      {layer.kind==="text"&&<button className="rounded-md bg-teal-800 px-2 py-1 text-white" onClick={()=>change(!!layer.placement.edge)}>
        {layer.placement.edge?(en?"Straighten":"回復直線"):(en?"Follow edge":"沿輪廓排字")}</button>}
    </div>
  </div>;
}
