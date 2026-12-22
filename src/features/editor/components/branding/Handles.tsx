import { editCanvasText } from "../../store/canvasParts";
import { rotateSet, nearestGaps, inkBounds, moveInk, snapInk, transformSet, type GuideLine } from "../../lib/artworkAlignment";
import {toModel,toFace} from "../../lib/layoutFaces";
import { useMemo, useEffect, useRef, useState, type MutableRefObject, type PointerEvent as ReactPointerEvent } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useI18n } from "@/features/i18n/I18nProvider";
import { cn } from "@/lib/utils";
import { useEditorStore } from "../../store/useEditorStore";
import {
  HANDLE_HIT_PX,
  dragPatch,
  layerHandles,
  onCircle,
  startProgress,
  type DragProgress,
  type DragStart,
  type FacePoint,
  type HandleKind,
} from "../../lib/handleGeometry";
import type { Rect } from "../../lib/rulerLabelLayout";
import type { Layer } from "../../lib/recipe";

const RING_SEGMENTS = 96;

/**
 * Shared between the canvas (which knows the camera) and the DOM overlay
 * (which takes the pointer): the face-plane raycast, and the handles' screen
 * rects so the ruler labels keep clear of them.
 */
export interface HandleBridge {
  facePoint: ((clientX: number, clientY: number) => FacePoint | null) | null;
  rects: Rect[];
  lines?: GuideLine[];
  gaps?: ReturnType<typeof nearestGaps>;
  span?: number;
}

export interface HandleElements {
  root: SVGSVGElement | null;
  ring: SVGGElement | null;
  arc: SVGGElement | null;
  move: SVGGElement | null;
  size: SVGGElement | null;
}

export function newHandleBridge(): HandleBridge {
  return { facePoint: null, rects: [] };
}

export function newHandleElements(): HandleElements {
  return { root: null, ring: null, arc: null, move: null, size: null };
}

/**
 * Inside the canvas: projects the selected layer's handles to screen each
 * frame and writes them straight onto the overlay's SVG (no React render
 * per frame), and provides the face-plane raycast for drags (4i R1: the
 * plane z = face top, face frame = world, since the model has no parent).
 */
export function HandleProjector({
  layer,
  faceZ,
  bridge,
  elements,
}: {
  layer: Layer | null;
  faceZ: number;
  bridge: MutableRefObject<HandleBridge>;
  elements: MutableRefObject<HandleElements>;
}) {
  const { camera, gl, size } = useThree();
  const selection=useEditorStore(s=>s.multiSelection);
  const layers=useEditorStore(s=>s.recipe.layers);
  const guide=useEditorStore(s=>s.guide);
  const bounds=useMemo(()=>{
    if(!guide||selection.length<2||selection.some(i=>i.kind!=="layer"))return null;
    const items=layers.filter(l=>selection.some(i=>i.id===l.id));
    if(items.some(l=>!l.visible||l.layoutGroup?.pinned||(l.placement.face??"front")!==(layer?.placement.face??"front")))return null;
    const b=inkBounds(items.flatMap(l=>guide(l).boxes));
    return Number.isFinite(b.x.middle)?b:null;
  },[selection,layers,layer,guide]);
  const scratch = useRef({ v: new THREE.Vector3(), raycaster: new THREE.Raycaster(), plane: new THREE.Plane(), ndc: new THREE.Vector2(), hit: new THREE.Vector3() });

  bridge.current.facePoint = (clientX, clientY) => {
    const rect = gl.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const { raycaster, plane, ndc, hit } = scratch.current;
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    plane.set(toModel(new THREE.Vector3(0, 0, 1),layer?.placement.face), -faceZ);
    if(!raycaster.ray.intersectPlane(plane,hit))return null;
    toFace(hit,layer?.placement.face);
    return {x:hit.x,y:hit.y};
  };

  useFrame(() => {
    const { root, ring, arc, move, size: sizeHandle } = elements.current;
    if (!root || !layer) {
      bridge.current.rects = [];
      return;
    }
    const { v } = scratch.current;
    const project = (p: FacePoint) => {
      toModel(v.set(p.x,p.y,faceZ),layer.placement.face).project(camera);
      return { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height };
    };
    const place = (el: SVGGElement | null, p: FacePoint | null) => {
      if (!el) return;
      if (!p) {
        el.style.display = "none";
        return;
      }
      const s = project(p);
      el.style.display = "";
      el.setAttribute("transform", `translate(${s.x.toFixed(1)} ${s.y.toFixed(1)})`);
      el.dataset.x = s.x.toFixed(1);
      el.dataset.y = s.y.toFixed(1);
      rects.push({ x: s.x - HANDLE_HIT_PX / 2, y: s.y - HANDLE_HIT_PX / 2, width: HANDLE_HIT_PX, height: HANDLE_HIT_PX });
    };

    const h = layerHandles(layer);
    const multi = useEditorStore.getState().multiSelection.length>1;
    if (multi && useEditorStore.getState().recipe.artwork_key) {
      h.arcKnob = h.radius = null;
      h.move = bounds?{x:bounds.x.middle,y:bounds.y.middle}:null;
      h.size = null;
    }
    const rects: Rect[] = [];
    const outline=root.querySelector<SVGPathElement>("[data-frame]");
    if(outline){
      const corners=bounds?[bounds.x.start,bounds.x.end].flatMap(x=>[bounds.y.start,bounds.y.end].map(y=>({x,y}))):[];
      outline.setAttribute("d",bounds?[0,1,3,2].map((i,j)=>{
        const p=project(corners[i]);return (j?"L":"M")+p.x+" "+p.y;
      }).join(" ")+"Z":"");
      root.querySelectorAll<SVGGElement>("[data-corner]").forEach((el,i)=>place(el,corners[i]??null));
      const knob=root.querySelector<SVGGElement>("[data-spin]");
      const edge=bounds?project({x:bounds.x.middle,y:bounds.y.end}):null;
      if(knob){
        knob.style.display=edge?"":"none";
        if(edge)knob.setAttribute("transform","translate("+edge.x+" "+(edge.y-30)+")");
      }
    }
    const gaps=root.querySelector<SVGPathElement>("[data-gaps]");
    if(gaps&&bridge.current.gaps?.length){
      gaps.setAttribute("d",bridge.current.gaps.map(({axis,from,to,at})=>{
        const pos=(v:number)=>project(axis==="x"?{x:v,y:at}:{x:at,y:v});
        const a=pos(from),b=pos(to);
        return "M"+a.x+" "+a.y+" L"+b.x+" "+b.y;
      }).join(" "));
    }else if(gaps?.hasAttribute("d"))gaps.removeAttribute("d");
    if(!bounds && multi && useEditorStore.getState().recipe.artwork_key){
      root.style.visibility="hidden";bridge.current.rects=[];return;
    }
    const guides = root.querySelector<SVGPathElement>("[data-guides]");
    if (guides && bridge.current.lines?.length) {
      const extent = bridge.current.span ?? 24;
      guides.setAttribute("d",bridge.current.lines.map(({axis,value})=>{
        const a=project(axis==="x"?{x:value,y:-extent}:{x:-extent,y:value});
        const b=project(axis==="x"?{x:value,y:extent}:{x:extent,y:value});
        return "M"+a.x+" "+a.y+" L"+b.x+" "+b.y;
      }).join(" "));
    } else if (guides?.hasAttribute("d")) guides.removeAttribute("d");
    place(arc, h.arcKnob);
    place(move, h.move);
    place(sizeHandle, h.size);

    if (ring) {
      if (h.radius == null) {
        ring.style.display = "none";
      } else {
        ring.style.display = "";
        let d = "";
        for (let i = 0; i <= RING_SEGMENTS; i++) {
          const s = project(onCircle(h.centre, h.radius, (i / RING_SEGMENTS) * 360));
          d += `${i === 0 ? "M" : "L"}${s.x.toFixed(1)} ${s.y.toFixed(1)}`;
        }
        for (const path of Array.from(ring.querySelectorAll("path"))) path.setAttribute("d", d);
        const grab = project(h.ringGrab as FacePoint);
        const outward = project(onCircle(h.centre, h.radius + 1, layer.placement.arc_position_deg + 180));
        const len = Math.hypot(outward.x - grab.x, outward.y - grab.y) || 1;
        ring.dataset.grab = JSON.stringify({
          x: +grab.x.toFixed(1),
          y: +grab.y.toFixed(1),
          dx: +((outward.x - grab.x) / len).toFixed(4),
          dy: +((outward.y - grab.y) / len).toFixed(4),
        });
      }
    }
    root.style.visibility = "visible";
    bridge.current.rects = rects;
  });

  return null;
}

/**
 * The DOM side (4i R1): SVG over the canvas, handles for the selected layer
 * only — a ring for the radius, a knob for the arc position, a move handle
 * for straight text and logos, and a corner handle that scales a logo —
 * each with a ≥ 28 px hit area and `touch-action: none`
 * so a finger drags instead of scrolling. Drags write the same store as the
 * numeric fields (live), hold autosave, and commit one undo entry and one
 * write on pointer-up.
 */
export function HandlesOverlay({
  layer,
  bridge,
  elements,
}: {
  layer: Layer;
  bridge: MutableRefObject<HandleBridge>;
  elements: MutableRefObject<HandleElements>;
}) {
  const { t, language } = useI18n();
  const [feedback,feedbackFor] = useState("");
  const artwork=useEditorStore(s=>!!s.recipe.artwork_key);
  const multi=useEditorStore(s=>s.multiSelection.length>1);
  const en=language==="en";
  const drag = useRef<{ start: DragStart; progress: DragProgress; pointerId: number; initial: Layer[]; peers: Layer[] } | null>(null);
  // 4i Q4: a finger gets no hover, so a handle under one says so while it is held.
  const [pressed, setPressed] = useState<HandleKind | null>(null);

  const onDown = (kind: HandleKind) => (event: ReactPointerEvent<SVGGElement>) => {
    const at = bridge.current.facePoint?.(event.clientX, event.clientY);
    const store = useEditorStore.getState();
    const current = store.recipe.layers.find((l) => l.id === layer.id);
    if (!at || !current || drag.current || event.button!==0) return;
    if (artwork && (current.layoutGroup?.pinned || (multi && store.multiSelection.some(i=>i.kind!=="layer")))) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const start: DragStart = { kind, layer: current, at };
    const ids = new Set(store.multiSelection.filter(i=>i.kind==="layer").map(i=>i.id));
    const initial = store.recipe.layers.filter(l=>ids.has(l.id));
    const peers = store.recipe.layers.filter(l=>l.visible && !ids.has(l.id) && (l.placement.face??"front")===(current.placement.face??"front"));
    bridge.current.span=store.modelSizeMm??24;
    drag.current = { start, progress: startProgress(start), pointerId: event.pointerId, initial, peers };
    setPressed(kind);
    store.beginDrag();
  };

  const onMove = (event: ReactPointerEvent<SVGGElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const at = bridge.current.facePoint?.(event.clientX, event.clientY);
    if (!at) return;
    const store = useEditorStore.getState();
    const {start,initial,peers} = active;
    const patch = dragPatch(start, active.progress, at);
    const guide = store.guide;
    if (!artwork || (start.kind!=="move" && !multi)) {
      store.updateLayer(start.layer.id,patch);
      return;
    }
    if (!guide || !initial.length) return;
    const measure = (l:Layer)=>guide(l).boxes;
    if (multi && (start.kind==="size" || start.kind==="arc")) {
      const box=inkBounds(initial.flatMap(measure));
      const x=box.x.middle,y=box.y.middle;
      const ratio=Math.hypot(at.x-x,at.y-y)/Math.hypot(start.at.x-x,start.at.y-y);
      const angle=(Math.atan2(start.at.y-y,start.at.x-x)-Math.atan2(at.y-y,at.x-x))*180/Math.PI;
      const degrees=Math.round((((angle+540)%360)-180)/(event.shiftKey?15:1))*(event.shiftKey?15:1);
      const spin=start.kind==="arc";
      const edits=spin?rotateSet(initial,measure,degrees):transformSet(initial,measure,ratio);
      feedbackFor(store.transformArtwork(edits,true)?(spin?degrees+"°":Math.round(ratio*100)+"%"):(en?"Check boundary or overlap":"請檢查邊界或重疊"));
      return;
    }
    if (start.kind==="size" && start.layer.kind==="logo") {
      const ratio=Math.hypot(at.x-start.layer.placement.centre_mm.x,at.y-start.layer.placement.centre_mm.y) /
        Math.hypot(start.at.x-start.layer.placement.centre_mm.x,start.at.y-start.layer.placement.centre_mm.y);
      feedbackFor(store.transformArtwork(transformSet(initial,measure,ratio),true) ? Math.round(ratio*100)+"%" : (en?"Cannot resize":"未能縮放"));
      return;
    }
    const delta = {x:at.x-start.at.x,y:at.y-start.at.y};
    const right=bridge.current.facePoint?.(event.clientX+6,event.clientY);
    const down=bridge.current.facePoint?.(event.clientX,event.clientY+6);
    const tolerance=(axis:"x"|"y")=>right&&down&&!event.altKey?
      Math.min((bridge.current.span??24)*.025,Math.hypot(right[axis]-at[axis],down[axis]-at[axis])):0;
    const {offset,lines}=snapInk(inkBounds(initial.flatMap(measure)),
      peers.map(l=>inkBounds(measure(l))),delta,{x:tolerance("x"),y:tolerance("y")});
    const apply=(p:FacePoint)=>store.transformArtwork(initial.map(l=>moveInk(l,p.x,p.y)),true);
    const ok=apply(offset);
    bridge.current.lines=ok?lines:[];
    bridge.current.gaps=[];
    if (!ok && !(lines.length && apply(delta))) {
      feedbackFor(en?"Check boundary or overlap":"請檢查邊界或重疊");
      return;
    }
    const gap=lines.find(l=>l.gap!=null)?.gap;
    const moved=ok?offset:delta;
    const gaps=nearestGaps(inkBounds(initial.flatMap(l=>measure(moveInk(l,moved.x,moved.y)))),peers.map(l=>inkBounds(measure(l))));
    bridge.current.gaps=gaps;
    const readings=gaps.map(g=>g.axis.toUpperCase()+" "+(g.to-g.from).toFixed(2)).join(" · ");
    feedbackFor(ok && gap!=null ? (en?"Gap ":"間距 ")+gap.toFixed(2)+" mm" :
      readings?readings+" mm":"Δ "+moved.x.toFixed(2)+" / "+moved.y.toFixed(2)+" mm");
  };

  const onUp = (event: ReactPointerEvent<SVGGElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    drag.current = null;
    bridge.current.lines=[];bridge.current.gaps=[];
    feedbackFor("");
    setPressed(null);
    useEditorStore.getState().endDrag();
  };

  useEffect(()=>()=>{
    bridge.current.lines=[];bridge.current.gaps=[];
    if (drag.current) useEditorStore.getState().endDrag();
  },[bridge]);
  const handlers = (kind: HandleKind, pressedClass = "") => ({
    onPointerDown: onDown(kind),
    onPointerMove: onMove,
    onPointerUp: onUp,
    onPointerCancel: onUp,
    onLostPointerCapture: onUp,
    "data-pressed": pressed === kind,
    // The press state itself: the handle's own shape darkens while it is
    // held, so a finger sees what it has hold of.
    className: cn("pointer-events-auto", pressed === kind && pressedClass),
    style: { touchAction: "none", cursor: kind === "move" ? "move" : kind === "size" ? "nwse-resize" : "grab" } as const,
  });

  const r = HANDLE_HIT_PX / 2;
  return (
    <>
    {feedback && <div data-testid="drag-readout" className="pointer-events-none absolute bottom-16 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-lg bg-teal-950 px-3 py-1.5 text-xs tabular-nums text-white">{feedback}</div>}
    <svg
      ref={(el) => (elements.current.root = el)}
      className={cn("pointer-events-none absolute inset-0 h-full w-full",layer.placement.surfaceFit && !pressed && "opacity-70 hover:opacity-100 focus-within:opacity-100")}
      style={{ visibility: "hidden" }}
      data-testid="layer-handles"
      data-layer-id={layer.id}
    >
      <path data-gaps="" stroke="#ca5415" strokeWidth={2} fill="none"/>
      {multi && artwork && <>
        <path data-frame="" fill="none" stroke="#008476" strokeWidth={1.5} strokeDasharray="4 2"/>
        {[0,1,2,3].map(i=><g data-corner="" key={i} data-testid={"corner-"+i} {...handlers("size","")}>
          <circle r={r} fill="transparent"/><rect x="-5" y="-5" width="10" height="10" fill="white" stroke="#005345"/>
        </g>)}
        <g data-spin="" data-testid="spin-set" {...handlers("arc","")}>
          <circle r={r} fill="#005345"/><text y={5} textAnchor="middle" fill="white" fontSize={16}>↻</text>
        </g>
      </>}
      <path data-guides="" stroke="#00a99a" strokeWidth={1.5} strokeDasharray="6 3" fill="none"/>
      <g ref={(el) => (elements.current.ring = el)} data-testid="handle-radius" aria-label={t("editor.handles.radius")} {...handlers("radius", "[&>path:last-of-type]:stroke-[2.5]")}>
        <path fill="none" stroke="transparent" strokeWidth={HANDLE_HIT_PX} style={{ pointerEvents: "stroke" }} />
        <path fill="none" stroke="hsl(var(--background))" strokeWidth={3} style={{ pointerEvents: "none" }} />
        <path fill="none" stroke="hsl(var(--foreground))" strokeWidth={1.25} strokeDasharray="4 3" style={{ pointerEvents: "none" }} />
      </g>
      <g ref={(el) => (elements.current.arc = el)} data-testid="handle-arc" aria-label={t("editor.handles.arcPosition")} {...handlers("arc", "[&>circle:last-of-type]:fill-foreground")}>
        <circle r={r} fill="transparent" />
        <circle r={6} fill="hsl(var(--background))" stroke="hsl(var(--foreground))" strokeWidth={1.5} />
      </g>
      <g
        ref={(el) => (elements.current.size = el)}
        data-testid="handle-size"
        aria-label={t("editor.handles.size")}
        {...handlers("size", "[&>rect]:fill-foreground")}
      >
        <circle r={r} fill="transparent" />
        <rect x={-5} y={-5} width={10} height={10} fill="hsl(var(--background))" stroke="hsl(var(--foreground))" strokeWidth={1.5} />
      </g>
      <g ref={(el) => (elements.current.move = el)} data-testid="handle-move" onDoubleClick={()=>editCanvasText(layer.id)} aria-label={t("editor.handles.move")} {...handlers("move", "[&>circle:last-of-type]:fill-foreground [&>path]:stroke-background")}>
        <circle r={r} fill="transparent" />
        <circle r={7} fill="hsl(var(--background))" stroke="hsl(var(--foreground))" strokeWidth={1.5} />
        <path d="M-3.5 0H3.5M0 -3.5V3.5" stroke="hsl(var(--foreground))" strokeWidth={1.25} />
      </g>
    </svg>
    </>
  );
}
