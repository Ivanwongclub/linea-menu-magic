import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { centre, drawingPoints, neutral, transformPoint, type Point } from "../../lib/contourEdit";

interface Props {
  initial: Point[];
  aspect: number;
  en: boolean;
  cancel: () => void;
  renderModel: (canvas: HTMLCanvasElement) => void;
  apply: (points: Point[], mask: ImageData) => boolean;
}

export function ContourEditor({initial, aspect, en, cancel, renderModel, apply}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const backdrop = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id:number; point:number; from:Point; offset:Point }>();
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const w = Math.max(1,Math.round(1600*Math.min(1,ratio)));
  const h = Math.max(1,Math.round(1600/Math.max(1,ratio)));
  const [original] = useState(() => drawingPoints(initial,w,h));
  const [points,setPoints] = useState(original);
  const [selected,select] = useState(0);
  const [settings,set] = useState(neutral);
  const [miss,setMiss] = useState(false);
  const pivot = centre(original);
  const path = points.map(p=>transformPoint(p,pivot,settings));
  const outside = path.some(([x,y])=> x<0 || x>w || y<0 || y>h);
  const label = (a:string,b:string) => en ? a : b;
  useLayoutEffect(()=>{
    const el = dialog.current!;
    el.showModal();
    el.querySelector("svg")?.focus();
    return ()=>el.close();
  },[]);
  useLayoutEffect(()=>{ renderModel(backdrop.current!); },[renderModel]);

  function save() {
    const canvas = document.createElement("canvas");
    canvas.width=w;
    canvas.height=h;
    const ctx=canvas.getContext("2d")!;
    for (const [x,y] of path) ctx.lineTo(x,y);
    ctx.closePath();
    ctx.fill("evenodd");
    if (!apply(path.map(([x,y])=>[2*x/w-1,1-2*y/h]),ctx.getImageData(0,0,w,h))) setMiss(true);
  }
  function location(e:PointerEvent<SVGSVGElement>):Point {
    const r=e.currentTarget.getBoundingClientRect();
    return [(e.clientX-r.left)*w/r.width,(e.clientY-r.top)*h/r.height];
  }
  function move(i:number,p:Point) {
    setMiss(false);
    setPoints(points.map((old,j)=>i===j ? transformPoint(p,pivot,settings,true) : old));
  }
  function insert() {
    const [x,y]=points[selected], [a,b]=points[(selected+1)%points.length];
    const copy=points.slice();
    copy.splice(selected+1,0,[(x+a)/2,(y+b)/2]);
    setPoints(copy);
    select(selected+1);
  }
  const button="rounded-md border px-3 py-2 hover:bg-slate-100 disabled:opacity-40";
  const controls = [
    ["scale",label("Scale","縮放"),10,300,"%"], ["angle",label("Rotate","旋轉"),-180,180,"°"],
    ["x","X",-w,w,"px"], ["y","Y",-h,h,"px"],
  ] as const;
  return <dialog ref={dialog} aria-label={label("Edit outline","編輯輪廓")} data-testid="outline-editor"
    className="m-auto w-[min(94vw,1000px)] rounded-2xl bg-white text-sm text-slate-800 shadow-2xl backdrop:bg-slate-950/65"
    onCancel={e=>{ e.preventDefault(); cancel(); }} onClick={e=>e.stopPropagation()}
    onKeyDown={e=>{
      e.stopPropagation();
      if (e.target instanceof HTMLInputElement || !e.key.startsWith("Arrow")) return;
      e.preventDefault();
      const step=e.shiftKey?10:1;
      const [x,y]=path[selected];
      move(selected,[x+step*(Number(e.key==="ArrowRight")-Number(e.key==="ArrowLeft")),
        y+step*(Number(e.key==="ArrowDown")-Number(e.key==="ArrowUp"))]);
    }}>
    <header className="flex items-center justify-between border-b px-5 py-3">
      <strong className="text-lg">{label("Edit outline","編輯輪廓")}</strong>
      <button className={button} onClick={()=>{set(neutral);setPoints(original);select(0);setMiss(false);}}>{label("Reset","重設")}</button>
    </header>
    <div className="grid md:grid-cols-[1fr_280px]">
      <div className="grid place-items-center bg-[#19282e] p-3">
        <div className="relative" style={{width:"min(100%, "+ratio*60+"vh)",aspectRatio:ratio,
          backgroundImage:"radial-gradient(#ffffff25 1px,transparent 1px)",backgroundSize:"16px 16px"}}>
          <canvas ref={backdrop} width={w} height={h} className="absolute inset-0 h-full w-full"/>
          <svg viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 h-full w-full touch-none" tabIndex={0}
            onPointerDown={e=>{
              if (!e.isPrimary || e.button!==0 || e.target===e.currentTarget) return;
              const point=Number((e.target as SVGElement).dataset.point ?? -1);
              if (point>=0) select(point);
              e.currentTarget.focus();
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current={id:e.pointerId,point,from:location(e),offset:[settings.x,settings.y]};
            }}
            onPointerMove={e=>{
              const d=drag.current;
              if (!d || d.id!==e.pointerId) return;
              const [x,y]=location(e);
              setMiss(false);
              if (d.point<0) set({...settings,x:Math.round(d.offset[0]+x-d.from[0]),y:Math.round(d.offset[1]+y-d.from[1])});
              else move(d.point,[Math.max(0,Math.min(w,x)),Math.max(0,Math.min(h,y))]);
            }} onLostPointerCapture={()=>{drag.current=undefined;}}>
            <polygon points={path.map(p=>p.join(",")).join(" ")} fillRule="evenodd" fill="#14b8a655" stroke="#63ffdf"
              strokeWidth={5} className="cursor-move"/>
            {path.map(([x,y],i)=><circle key={i} data-point={i} cx={x} cy={y} r={i===selected?17:10}
              stroke="#134e4a" strokeWidth={3} fill={i===selected?"#ffbc53":"white"} className="cursor-grab"/>)}
          </svg>
        </div>
      </div>
      <section className="space-y-4 p-5">
        <div className="flex items-center justify-between">
          <strong>{label("Point","控制點")} {selected+1} / {points.length}</strong>
          <div className="flex gap-1">{[-1,1].map(d=><button key={d} className={button}
            onClick={()=>select((selected+d+points.length)%points.length)}>{d<0?"‹":"›"}</button>)}</div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button className={button} disabled={points.length>=64} onClick={insert}>{label("+ Insert","＋ 加點")}</button>
          <button className={button} disabled={points.length<=3} onClick={()=>{setPoints(points.filter((_,i)=>i!==selected));select(0);}}>{label("− Remove","− 刪點")}</button>
        </div>
        <p className="text-xs text-slate-500">{label("Drag inside to move. Arrow keys nudge a point. Hold Shift for 10 px.","拖動區內移位。方向鍵微調控制點，按住 Shift 移動 10 px。")}</p>
        {controls.map(([key,title,min,max,unit])=><label key={key} className="block">
          <span className="flex items-center justify-between font-medium">{title}
            <span className="text-teal-800">{settings[key]} {unit}</span></span>
          <span className="mt-1 flex items-center gap-2">
            {[-1,0,1].map(d=>{
              const update=(value:number)=>{setMiss(false);set({...settings,[key]:Math.min(max,Math.max(min,value))});};
              return d ? <button key={d} className="h-7 w-7 rounded border" aria-label={title+(d<0?" −":" +")}
                onClick={()=>update(settings[key]+d)}>{d<0?"−":"+"}</button> :
                <input key={d} type="range" data-testid={"outline-"+key} className="min-w-0 flex-1 accent-teal-700"
                  min={min} max={max} value={settings[key]} onChange={e=>update(Number(e.target.value))}/>;
            })}
          </span>
        </label>)}
      </section>
    </div>
    <footer className="flex items-center justify-end gap-3 border-t px-5 py-3">
      <span role="status" className="mr-auto text-xs text-red-700">{outside ? label("Keep the outline in frame.","輪廓超出畫框。") : miss ? label("No surface selected.","未選中表面。") : ""}</span>
      <button className={button} onClick={cancel}>{label("Cancel","取消")}</button>
      <button data-testid="outline-apply" disabled={outside} className="rounded-md bg-teal-800 px-5 py-2 text-white disabled:opacity-40" onClick={save}>{label("Apply","套用")}</button>
    </footer>
  </dialog>;
}
