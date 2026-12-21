import { useEffect, useMemo, useRef, useState } from "react";
import { Box3, type Mesh } from "three";
import { Layers, Check } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { displayFinishes } from "../lib/displayProduct";
import { finishTargets } from "../lib/partFinishes";
import type { PartSet } from "../lib/partLibrary";
import { useEditorStore } from "../store/useEditorStore";

// Sample only the small navigator. Never transform the original buffers.
function SetTile({meshes, item, active, select}: {
  meshes: Mesh[]; item: PartSet; active: boolean; select: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0,0,144,88);
      const box = new Box3();
      const parts = item.indices.map(i => meshes[i].geometry);
      let vertices = 0;
      for (const part of parts) {
        if (!part.boundingBox) part.computeBoundingBox();
        box.union(part.boundingBox!);
        vertices += part.attributes.position.count;
      }
      const {min,max} = box;
      const scale = Math.min(130/(max.x-min.x+.3*(max.z-min.z)),76/(max.y-min.y+.2*(max.z-min.z)));
      const step = 3*Math.max(1,Math.ceil(vertices/45000));
      for (const part of parts) {
        const {position:p,normal:n} = part.attributes;
        for (let i=0; i+2<p.count; i+=step) {
          const light = Math.abs(.75*n.getZ(i)+.48*n.getY(i)-.32*n.getX(i));
          ctx.fillStyle = ctx.strokeStyle = "hsl(180 18% "+(23+light*40)+"%)";
          ctx.beginPath();
          for (let j=i;j<i+3;j++) {
            const z = p.getZ(j)-(min.z+max.z)/2;
            ctx.lineTo(72+scale*(p.getX(j)-(min.x+max.x)/2+.3*z),44-scale*(p.getY(j)-(min.y+max.y)/2-.2*z));
          }
          ctx.closePath();ctx.fill();ctx.stroke();
        }
      }
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  },[meshes,item.indices]);
  return <button type="button" data-testid="set-tile" title={item.name} aria-pressed={active} onClick={select}
    className="w-[90px] shrink-0 rounded-md border bg-stone-50 p-1 text-[11px] hover:border-teal-600 aria-pressed:border-teal-800 aria-pressed:bg-teal-50">
    <canvas ref={ref} width={144} height={88} className="mx-auto h-11 w-[72px]"/>
    <span className="block truncate text-[10px]">{item.starred?"★ ":""}{item.name}</span>
  </button>;
}

type Props = {
  meshes: Mesh[]; sets: PartSet[]; scope: string; changeScope: (key:string)=>void;
  favorites: number[]; en: boolean; artwork: string;
};

export function SetFinishes({meshes,sets,scope,changeScope,favorites,en,artwork}:Props) {
  const [open,setOpen] = useState(false);
  const [choice,setChoice] = useState<string|null>(null);
  const recipe = useEditorStore(s=>s.recipe);
  const parts = useEditorStore(s=>s.partsReport?.groups);
  const apply = useEditorStore(s=>s.setPartFinish);
  const current = sets.find(s=>s.id===scope);
  const indices = scope==="favorites" ? favorites : current?.indices;
  const targets = useMemo(()=>indices && parts ? finishTargets(recipe,parts,indices) : [],[recipe,parts,indices]);
  const assigned = new Set(targets.map(i=>recipe.part_finishes?.[i]));
  const uniform = assigned.size===1 ? recipe.part_finishes?.[targets[0]] : undefined;
  const name = current?.name ?? (en?"Favorites":"收藏");
  const label = (id:string) => {
    const f = displayFinishes.find(f=>f.id===id);
    return f && (en?f.marketing_name:f.marketing_name_zh_hant);
  };
  const skipped = (indices?.length ?? 0)-targets.length;
  return <>
    {!!sets.length && <div className="flex gap-1.5 overflow-x-auto py-1" data-testid="set-tiles">
      {sets.map(item=><SetTile key={item.id} meshes={meshes} item={item} active={item.id===scope}
        select={()=>changeScope(item.id===scope?"":item.id)}/>)}
    </div>}
    {!!indices?.length && <Dialog open={open} onOpenChange={setOpen}>
      <button type="button" data-testid="set-finish" data-finish={uniform ?? (assigned.size>1?"mixed":"base")}
        className="flex w-full items-center gap-1.5 rounded-md bg-teal-950 px-2 py-2 text-xs text-white"
        onClick={()=>{setChoice(uniform ?? recipe.finish_id);setOpen(true)}}>
        <Layers size={14}/>{en?"Set finish":"分組表面處理"} · {targets.length}
        <span className="ml-auto truncate">{uniform ? label(uniform) : assigned.size>1 ? (en?"Mixed":"混合") : (en?"Choose":"選擇")}</span>
      </button>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl" data-testid="finish-dialog">
        <DialogTitle className="break-words pr-6">{name} · {en?"Set finish":"分組表面處理"}</DialogTitle>
        <DialogDescription>{en?"Apply to the entire set":"套用至整個分組"} · {targets.length} / {indices.length}
          {skipped>0 && (en?" · Skipping hidden, locked or GP layers":" · 略過隱藏、鎖定或 GP 圖層")}
          {choice && targets.some(i=>recipe.part_colours?.[i] || recipe.part_gradients?.[i]) &&
            (en?" · Replaces individual colours and gradients":" · 會取代個別自訂顏色及漸變")}
        </DialogDescription>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {displayFinishes.map(f=><button type="button" key={f.id} data-testid={"set-finish-"+f.cyc_code}
            className="relative rounded-lg border p-2 text-[11px] hover:border-teal-500 aria-pressed:border-teal-900 aria-pressed:bg-teal-50"
            aria-pressed={choice===f.id} onClick={()=>setChoice(f.id)}>
            <img alt="" className="mx-auto mb-2 h-16 w-16 rounded-full object-cover" src={f.swatch_url}/>
            {choice===f.id && <Check size={16} className="absolute right-1 top-1 rounded-full bg-teal-900 text-white"/>}
            {f.cyc_code} · {label(f.id)}
          </button>)}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <button type="button" data-testid="set-inherit" disabled={!targets.some(i=>recipe.part_finishes?.[i])}
            className="rounded border px-3 py-2 aria-pressed:bg-teal-50 disabled:opacity-40" aria-pressed={!choice}
            onClick={()=>setChoice(null)}>{en?"Use model finish":"跟隨模型"}</button>
          <button type="button" data-testid="set-apply" disabled={!targets.length || (assigned.size===1 && (uniform??null)===choice)}
            className="rounded bg-teal-950 px-4 py-2 text-white disabled:opacity-40"
            onClick={()=>{apply(artwork,indices,choice);setOpen(false)}}>{en?"Apply":"套用"} · {targets.length}</button>
        </div>
      </DialogContent>
    </Dialog>}
  </>;
}
