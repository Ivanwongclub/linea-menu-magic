import { useEffect, useRef, useState, type RefObject } from "react";
import { Scan, SquareDashedMousePointer, Contrast, Blend, Undo2 } from "lucide-react";
import type { OrbitControls } from "three-stdlib";
import type { PerspectiveCamera } from "three";
import { useI18n } from "@/features/i18n/I18nProvider";
import { useEditorStore } from "../store/useEditorStore";
import { selectParts, useCanvasParts, focusPart } from "../store/canvasParts";
import { inMarquee, type ScreenPoint } from "../lib/partSelection";
import { centreOf, cornersOf, diagonalOf, fitDistance } from "../lib/framing";

export function PartActions() {
  const en=useI18n().language==="en";
  const box=useCanvasParts(s=>s.box);
  const selection=useEditorStore(s=>s.selection);
  const index=selection?.kind==="part" ? Number(selection.id) : null;
  const count=useEditorStore(s=>s.multiSelection.some(m=>m.kind==="part"));
  const busy=useEditorStore(s=>!!(s.zoneDraft || s.zonePicking || s.paintZoneId));
  const button="flex items-center justify-center gap-1 rounded-md py-2 text-[11px] text-teal-950 hover:bg-teal-50 disabled:opacity-40 aria-pressed:bg-teal-900 aria-pressed:text-white";
  return <div className="grid grid-cols-4 border-b px-1 py-1" data-testid="part-actions">
    <button className={button} type="button" aria-pressed={box} disabled={busy} data-testid="box-select"
      onClick={()=>{useEditorStore.getState().setEditorTool("select");useCanvasParts.setState({box:!box,menu:null,cycle:null})}}>
      <SquareDashedMousePointer size={14}/>{en?"Box":"框選"}</button>
    <button className={button} type="button" disabled={!count || busy} title={en?"Invert editable layers":"反選可編輯圖層"} data-testid="invert-parts" onClick={()=>selectParts("invert")}>
      <Contrast size={14}/>{en?"Invert":"反選"}</button>
    <button className={button} type="button" disabled={index==null || busy} data-testid="same-material" title={en?"Select same finish, colour and material":"選取相同表面處理、顏色及材質"} onClick={()=>selectParts("same")}>
      <Blend size={14}/>{en?"Match":"同材質"}</button>
    <button className={button} type="button" disabled={index==null || busy} data-testid="focus-part" title={en?"Double-click a layer to focus":"雙擊圖層放大對焦"} onClick={()=>index!=null && focusPart(index)}>
      <Scan size={14}/>{en?"Focus":"對焦"}</button>
  </div>;
}

export function PartNavigation({controls}:{controls:RefObject<OrbitControls>}) {
  const en=useI18n().language==="en";
  const {box,focus,cycle}=useCanvasParts();
  const active=useEditorStore(s=>s.selection);
  const isolated=useEditorStore(s=>s.isolatedPartIndex);
  const start=useRef<ScreenPoint|null>(null);
  const [end,setEnd]=useState<ScreenPoint|null>(null);

  // Restore the exact pre-focus view, including the user's orbit and zoom limits.
  const restore=useRef<(()=>void)|null>(null);
  useEffect(()=>useCanvasParts.subscribe((next,prev)=>{
    if (next.focus===prev.focus) return;
    const orbit=controls.current;
    if (!orbit) return;
    const camera=orbit.object as PerspectiveCamera;
    if (!next.focus) {
      restore.current?.();
      restore.current=null;
      return;
    }
    if (!restore.current) {
      const eye=camera.position.clone(), target=orbit.target.clone();
      const {minDistance,maxDistance}=orbit;
      const near=camera.near;
      restore.current=()=>{
        Object.assign(orbit,{minDistance,maxDistance});
        camera.near=near;
        camera.position.copy(eye);
        orbit.target.copy(target);
        camera.updateProjectionMatrix();
        orbit.update();
      };
    }
    const part=useEditorStore.getState().partsReport?.groups.find(p=>p.index===next.focus?.index);
    if (!part) return;
    const box=part.bounds;
    const centre=centreOf(box);
    const direction=camera.position.clone().sub(orbit.target).normalize();
    const distance=Math.max(.001,fitDistance(camera,centre,cornersOf(box),direction,diagonalOf(box)*2));
    orbit.target.copy(centre);
    orbit.minDistance=distance*.2;
    orbit.maxDistance=Math.max(orbit.maxDistance,distance*3);
    camera.near=Math.min(camera.near,distance/100);
    camera.position.copy(centre).addScaledVector(direction,distance);
    camera.lookAt(centre);
    camera.updateProjectionMatrix();
    orbit.update();
  }),[controls]);

  useEffect(()=>{
    if(isolated!=null) useCanvasParts.setState({focus:null});
  },[isolated]);
  useEffect(()=>{
    const cancel=(ev:KeyboardEvent)=>{
      if (ev.key==="Escape") useCanvasParts.setState(box?{box:false}:{focus:null,cycle:null});
    };
    window.addEventListener("keydown",cancel);
    return ()=>window.removeEventListener("keydown",cancel);
  },[box]);
  useEffect(()=>{if(!box){start.current=null;setEnd(null)}},[box]);
  const status="absolute bottom-16 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-teal-950 px-4 py-2 text-xs text-white shadow";
  if(box) return <div data-testid="marquee" className="absolute inset-0 z-40 touch-none cursor-crosshair"
    onPointerDown={e=>{
      if(e.button!==0 || !e.isPrimary) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      start.current={x:e.clientX,y:e.clientY};setEnd(start.current);
    }}
    onPointerMove={e=>{if(start.current && e.isPrimary)setEnd({x:e.clientX,y:e.clientY})}}
    onPointerCancel={()=>useCanvasParts.setState({box:false})}
    onPointerUp={e=>{
      const a=start.current, orbit=controls.current;
      if(!a || !e.isPrimary || !orbit) return;
      const s=useEditorStore.getState();
      const rect=s.partsReport?.inspection?.gl.domElement.getBoundingClientRect();
      if(rect && s.partsReport && Math.hypot(e.clientX-a.x,e.clientY-a.y)>4){
        const toNdc=(x:number,y:number)=>({x:2*(x-rect.left)/rect.width-1,y:1-2*(y-rect.top)/rect.height});
        const hits=inMarquee(s.partsReport.groups,orbit.object,toNdc(a.x,a.y),toNdc(e.clientX,e.clientY));
        selectParts("box",hits,e.shiftKey || s.partAdditive);
      }
      useCanvasParts.setState({box:false});
    }}>
    {start.current && end && <div className="pointer-events-none fixed border-2 border-teal-600 bg-teal-500/15"
      style={{left:Math.min(start.current.x,end.x),top:Math.min(start.current.y,end.y),width:Math.abs(end.x-start.current.x),height:Math.abs(end.y-start.current.y)}}/>}
    <div className={status+" pointer-events-none"}>{en?"Drag over centres · Includes back layers · Esc":"框住部件中心 · 包括後方圖層 · Esc 取消"}</div>
  </div>;
  if(isolated!=null) return <button type="button" className={status} data-testid="exit-isolated-view"
    onClick={()=>useEditorStore.getState().toggleIsolatePart(isolated)}><Undo2 size={14}/> #{isolated+1} · {en?"Exit isolation":"結束隔離"}</button>;
  if(focus) return <div className={status}>
    <button type="button" className="flex items-center gap-2" data-testid="back-from-focus" onClick={()=>useCanvasParts.setState({focus:null})}>
      <Undo2 size={14}/> #{focus.index+1} · {en?"Previous view":"返回原視角"}</button>
    <button type="button" className="border-l border-white/40 pl-2" data-testid="focus-isolate"
      onClick={()=>{
        useCanvasParts.setState({focus:null});
        useEditorStore.getState().toggleIsolatePart(focus.index);
      }}>{en?"Isolate":"隔離"}</button>
  </div>;
  if(cycle && active?.kind==="part" && +active.id===cycle.index) return <div data-testid="depth-position" className={status}>
    Alt · {cycle.position}/{cycle.total} · #{cycle.index+1}
    <button type="button" className="border-l border-white/40 pl-2" data-testid="depth-isolate"
      onClick={()=>useEditorStore.getState().toggleIsolatePart(cycle.index)}>{en?"Isolate":"隔離"}</button>
  </div>;
  return null;
}
