import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Copy, ClipboardPaste, EyeOff, Scan, Pipette, Layers, X } from "lucide-react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { partLabel } from "../lib/artworkInspection";
import { artworkScope } from "../lib/artworkScope";
import { pickCanvasPart, useCanvasParts } from "../store/canvasParts";
import { useEditorStore } from "../store/useEditorStore";

function close() {
  useCanvasParts.setState({menu:null});
  useEditorStore.getState().setHoveredPart(null);
}

export function CanvasPartMenu() {
  const en=useI18n().language==="en";
  const menu=useCanvasParts(s=>s.menu);
  const ref=useRef<HTMLDivElement>(null);
  const report=useEditorStore(s=>s.partsReport);
  const recipe=useEditorStore(s=>s.recipe);
  const multi=useEditorStore(s=>s.multiSelection);
  const clip=useEditorStore(s=>s.copiedPartStyle);
  const picking=useEditorStore(s=>s.eyedropperArmed);
  const isolated=useEditorStore(s=>s.isolatedPartIndex);
  useEffect(()=>()=>{useCanvasParts.setState({menu:null,reveal:null,section:null,focus:null,cycle:null,box:false})},[]);
  useEffect(()=>{
    if (!menu) return;
    const outside=(e:PointerEvent)=>{if (!ref.current?.contains(e.target as Node)) close()};
    const key=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.stopPropagation();close()}};
    window.addEventListener("keydown",key,true);
    window.addEventListener("pointerdown",outside,true);
    window.addEventListener("resize",close);
    window.addEventListener("blur",close);
    return ()=>{
      window.removeEventListener("keydown",key,true);
      window.removeEventListener("pointerdown",outside,true);
      window.removeEventListener("resize",close);
      window.removeEventListener("blur",close);
    };
  },[menu]);
  const state=useEditorStore.getState;
  if (!menu || !report?.inspection) return picking ? <button type="button" data-testid="sample-hint"
    className="absolute bottom-14 left-1/2 z-30 -translate-x-1/2 rounded-full bg-teal-950 px-4 py-2 text-xs text-white"
    onClick={()=>state().setEditorTool("select")}>{en?"Click source material":"點選來源材質"} · Esc ×</button> : null;
  const {inspection}=report;
  const index=menu.hits[0];
  const label=(i:number)=>recipe.part_names?.[i] || partLabel(inspection.key,i,inspection.meshes[i],inspection.largest,en);
  const selected=multi.some(m=>m.kind==="part" && Number(m.id)===index) && multi.every(m=>m.kind==="part");
  const targets=selected ? multi : [{kind:"part",id:String(index)}];
  const scope=artworkScope(recipe,report.groups,null,targets);
  const paste=clip && scope.indices.some(i=>i!==clip.sourceIndex);
  const choose=(i:number,keep=false)=>{
    close();
    state().setEditorTool("select");
    if (!keep || !selected) pickCanvasPart(i);
    else useCanvasParts.setState({reveal:{index:i}});
  };
  const row="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-teal-50 focus-visible:bg-teal-50 disabled:opacity-40";
  return createPortal(<div ref={ref} role="dialog" aria-label={label(index)} data-testid="part-context"
    className="fixed z-[150] w-64 max-w-[96vw] overflow-auto rounded-xl border bg-white p-2 text-sm text-teal-950 shadow-xl"
    style={{left:Math.max(4,Math.min(menu.x,window.innerWidth-264)),top:Math.max(4,Math.min(menu.y,window.innerHeight-460)),maxHeight:"min(450px,95dvh)"}}
    onContextMenu={e=>e.preventDefault()}>
    <div className="flex items-center justify-between rounded-lg bg-teal-950 px-3 py-2 text-white">
      <strong className="truncate">{menu.chooseOnly?(en?"Choose overlapping part":"選取重疊部件"):label(index)}</strong>
      <button type="button" aria-label={en?"Close":"關閉"} onClick={close}><X size={15}/></button>
    </div>
    {!menu.chooseOnly && <>
    <div className="my-2 grid grid-cols-3 gap-1">
      {["colour","finish","custom"].map((tab,i)=><button type="button" key={tab} data-testid={"quick-"+tab}
        disabled={!scope.indices.length} className="rounded-md bg-teal-50 py-2 text-xs font-medium hover:bg-teal-100 disabled:opacity-40"
        onClick={()=>{choose(index,true);useCanvasParts.setState({section:{tab}})}}>
        {(en?["Colour","Finish","Custom"]:["顏色","表面處理","自訂"])[i]}</button>)}
    </div>
    {targets.length>1 && <p className="px-2 text-xs">{en?"Editable":"可編輯"} {scope.indices.length}/{targets.length}</p>}
    <button type="button" className={row} data-testid="quick-sample" disabled={!scope.indices.length}
      onClick={()=>{choose(index,true);state().setEditorTool("eyedropper")}}><Pipette size={15}/>{en?"Sample from…":"吸取其他部件材質…"}</button>
    <button type="button" className={row} data-testid="quick-copy" onClick={()=>{state().copyPartStyle(index);close()}}>
      <Copy size={15}/>{en?"Copy appearance":"複製外觀"} #{index+1}</button>
    <button type="button" className={row} data-testid="quick-paste" disabled={!paste} onClick={()=>{choose(index,true);state().applyCopiedPartStyleToSelection()}}>
      <ClipboardPaste size={15}/>{en?"Paste appearance":"貼上外觀"} {clip && "· #"+(clip.sourceIndex+1)}</button>
    <div className="my-1 flex border-y py-1">
      <button type="button" className={row} data-testid="quick-isolate" onClick={()=>{choose(index);state().toggleIsolatePart(index)}}>
        <Scan size={15}/>{isolated===index?(en?"Show all":"結束隔離"):(en?"Isolate":"隔離")}</button>
      <button type="button" className={row} data-testid="quick-hide" onClick={()=>{close();state().setEditorTool("select");if(isolated!=null)state().toggleIsolatePart(isolated);state().toggleHiddenGroup(index);state().select(null)}}>
        <EyeOff size={15}/>{en?"Hide":"隱藏"}</button>
    </div>
    </>}
    <div className="flex items-center gap-2 px-2 py-1 text-xs text-stone-600"><Layers size={14}/>{en?"Layers here":"此位置的圖層"} · {menu.hits.length}{menu.hits.length>1 && (en?" · Alt + click":" · Alt + 點選")}</div>
    <div className="max-h-28 overflow-y-auto" onMouseLeave={()=>state().setHoveredPart(null)}>
      {menu.hits.map(i=><button type="button" key={i} data-testid="hit-layer" data-index={i} className={row}
        onFocus={()=>state().setHoveredPart(i)} onMouseEnter={()=>state().setHoveredPart(i)} onClick={()=>choose(i)}>{label(i)}</button>)}
    </div>
  </div>,document.body);
}
