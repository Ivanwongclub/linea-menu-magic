import { useState } from "react";
import { AlignHorizontalJustifyStart, AlignHorizontalJustifyCenter, AlignHorizontalJustifyEnd,
  AlignVerticalJustifyStart, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd,
  AlignHorizontalDistributeCenter, AlignVerticalDistributeCenter, Minus, Plus } from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import { rotateSet, transformSet, moveInk, type Alignment } from "../lib/artworkAlignment";
import { processFaces, type LayoutFace } from "../lib/layoutFaces";
import type { Rules } from "../lib/processingRules";
import type { Layer } from "../lib/recipe";
import type { LogoSource } from "../hooks/useLogoAssets";
import { FacePreview } from "./LayoutDesk";

const controls = [
  ["x","start",AlignHorizontalJustifyStart,"Left","靠左"],
  ["x","middle",AlignHorizontalJustifyCenter,"Centre X","水平置中"],
  ["x","end",AlignHorizontalJustifyEnd,"Right","靠右"],
  ["x","distribute",AlignHorizontalDistributeCenter,"Equal gaps X","水平等距"],
  ["y","end",AlignVerticalJustifyStart,"Top","靠上"],
  ["y","middle",AlignVerticalJustifyCenter,"Centre Y","垂直置中"],
  ["y","start",AlignVerticalJustifyEnd,"Bottom","靠下"],
  ["y","distribute",AlignVerticalDistributeCenter,"Equal gaps Y","垂直等距"],
] as const;
const button = "flex min-h-8 items-center justify-center rounded-md border bg-white hover:bg-teal-50 disabled:opacity-35";

function Arrange({items,en}:{items:Layer[];en:boolean}) {
  const guide = useEditorStore(s=>s.guide);
  const apply = useEditorStore(s=>s.transformArtwork);
  const [failed, setFailed] = useState(false);
  const fixed = items.some(l=>!l.visible || l.layoutGroup?.pinned);
  const mixed = new Set(items.map(l=>l.placement.face??"front")).size>1;
  const reason = fixed ? (en?"Show and unpin selected layers first":"請先顯示及解除固定")
    : mixed ? (en?"Select layers on one face":"請選取同一加工面的圖層") : "";
  function run(action: Alignment|number, axis:"x"|"y"="x") {
    if (guide) setFailed(!apply(transformSet(items,l=>guide(l).boxes,action,axis)));
  }
  return <section data-testid="arrange-selection" className="mb-3 space-y-2 rounded-xl border bg-stone-50 p-3 text-teal-950">
    <div className="flex items-center justify-between"><b>{en?"Arrange":"整組排版"} · {items.length}</b>
      {!reason && <span className="text-[11px]">{en?"Drag as one":"整組拖動"}</span>}</div>
    <fieldset disabled={!!reason || !guide} className="space-y-2">
      <div className="grid grid-cols-4 gap-1">
        {controls.map(([axis,op,Icon,english,chinese])=>
          <button key={axis+op} type="button" title={en?english:chinese} aria-label={en?english:chinese}
            className={button} data-testid={"align-"+axis+"-"+op} disabled={op==="distribute"&&items.length<3}
            onClick={()=>run(op,axis)}><Icon size={16}/></button>)}
      </div>
      <div className="grid grid-cols-4 gap-1">
        {[-.1,.1].map(n=><button type="button" key={n} className={button} onClick={()=>run(1+n)}
          data-testid={n<0?"scale-down":"scale-up"}>{n<0?<Minus size={12}/>:<Plus size={12}/>}10%</button>)}
        {(["x","y"] as const).map(axis=><div key={axis} className={button}>
          {[-1,1].map(sign=><button type="button" className="flex-1 py-1" key={sign} title={axis.toUpperCase()+" "+sign*.1+" mm"}
            aria-label={axis.toUpperCase()+" "+sign*.1+" mm"} data-testid={"nudge-"+axis+"-"+sign}
            onClick={()=>setFailed(!apply(items.map(l=>moveInk(l,axis==="x"?sign*.1:0,axis==="y"?sign*.1:0))))}>
            {axis==="x"?(sign<0?"←":"→"):(sign<0?"↓":"↑")}</button>)}
        </div>)}
      </div>
      <div className="grid grid-cols-4 gap-1">
        {[-15,-1,1,15].map(n=><button type="button" key={n} className={button} data-testid={"rotate-"+n}
          onClick={()=>guide&&setFailed(!apply(rotateSet(items,l=>guide(l).boxes,n)))}>{n<0?"↶":"↷"} {Math.abs(n)}°</button>)}
      </div>
    </fieldset>
    <div role="status" className={reason||failed?"text-amber-900":"text-slate-500"}>
      {reason || (failed?(en?"Check the safe area and overlap":"請檢查安全範圍及圖文重疊"):(en?"Nudge 0.1 mm · Alt skips snapping":"微調 0.1 mm · Alt 暫停吸附"))}
    </div>
  </section>;
}

export function ArtworkArrange({layers,items,en,front,logoSources,rules}:{
  rules:Rules;layers:Layer[];items:Layer[];en:boolean;front:(side:LayoutFace)=>void;logoSources:Record<string,LogoSource>
}) {
  const context = useEditorStore(s=>s.layoutFonts);
  const [expanded,setExpanded] = useState(false);
  const [zoom,setZoom]=useState<LayoutFace>();
  const check=useEditorStore(s=>s.faceCheck);
  const labels = en ? ["Front","Back","Left","Right","Top","Bottom"] : ["正面","背面","左側","右側","頂面","底面"];
  const visible=layers.filter(l=>l.visible&&check?.(l)===true);
  const sides=[...processFaces, ...new Set(visible.map(l=>l.placement.face).filter((f):f is LayoutFace=>!!f&&!processFaces.some(side=>side===f)))];
  return <>
    {items.length>1 && <Arrange key={items.map(l=>l.id).join(":")} items={items} en={en}/>}
    {context && visible.length>0 && <section className="mb-2 rounded-xl border bg-white p-2" data-testid="design-overview">
      <button className="flex w-full items-center justify-between p-1 font-semibold text-teal-950" type="button"
        aria-expanded={expanded} onClick={()=>setExpanded(!expanded)} data-testid="show-overview">
        {en?"Design overview":"設計總覽"} · {visible.length}<span>{expanded?"−":"＋"}</span>
      </button>
      {expanded && <>
        <div className="grid grid-cols-3 gap-1.5 py-1">
          {sides.map((side,i)=>{
            const enabled=rules.areas.some(a=>(a.face??"front")===side && a.mode==="allow" && (a.engrave||a.print));
            const count=visible.filter(l=>(l.placement.face??"front")===side).length;
            return <button type="button" key={side} data-testid={"overview-"+side}
              className="rounded-lg border p-1 text-[11px] hover:bg-teal-50 focus-visible:ring-2"
              onClick={()=>{front(side);setZoom(side)}}>
              <FacePreview context={context} side={side} layers={visible} logoSources={logoSources}/>
              {labels[i]??side} {!enabled&&"×"} {count>0 && <b className="text-teal-800">{count}</b>}
            </button>;
          })}
        </div>
        {zoom&&sides.includes(zoom)&&<div className="relative rounded-lg bg-stone-50" data-testid="face-zoom">
          <FacePreview context={context} side={zoom} layers={visible} logoSources={logoSources}/>
          <button className="absolute right-1 top-1 rounded bg-white px-2 py-1" type="button"
            aria-label={en?"Close enlarged view":"收起放大預覽"} onClick={()=>setZoom(undefined)}>×</button>
        </div>}
        <p className="px-1 text-[11px] text-slate-500">{en?"View only · × Closed":"只轉視角 · × 未開放"} · <span className="text-teal-800">{en?"Text":"文字"}</span> / <span className="text-orange-800">Logo</span></p>
      </>}
    </section>}
  </>;
}
