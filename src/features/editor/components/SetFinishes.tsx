import { useEffect, useMemo, useRef, useState } from "react";
import type { Mesh } from "three";
import { drawSetThumbnail } from "../lib/setThumbnail";
import { useFinishTrial, useFinishHover } from "../store/finishHover";
import { Layers, Check } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { displayFinishes } from "../lib/displayProduct";
import { finishTargets } from "../lib/partFinishes";
import type { PartSet } from "../lib/partLibrary";
import { useEditorStore } from "../store/useEditorStore";

// Keep committed thumbnails stable during transient finish previews.
function SetTile({meshes, item, active, select}: {
  meshes: Mesh[]; item: PartSet; active: boolean; select: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const inspection = useEditorStore(s=>s.partsReport?.inspection);
  const recipe = useEditorStore(s=>s.recipe);
  const previewing = useFinishHover(s=>!!s.trial);
  const drawn = useRef<{recipe: typeof recipe; indices:number[]; source:Mesh[]}>();
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !inspection || previewing) return;
    const previous = drawn.current;
    if (previous?.recipe===recipe && previous.indices===item.indices && previous.source===meshes) return;
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      frame = requestAnimationFrame(()=>{
        if (useFinishHover.getState().trial) return;
        drawSetThumbnail(canvas,meshes,item.indices,inspection.gl,inspection.studio);
        drawn.current = {recipe,indices:item.indices,source:meshes};
      });
    });
    observer.observe(canvas);
    return () => {observer.disconnect();cancelAnimationFrame(frame)};
  },[meshes,item.indices,inspection,recipe,previewing]);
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
  const trial = useFinishTrial(targets);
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
    {!!indices?.length && <Sheet modal={false} open={open} onOpenChange={v=>{if(!v)trial.clear();setOpen(v)}}>
      <button type="button" data-testid="set-finish" data-finish={uniform ?? (assigned.size>1?"mixed":"base")}
        className="flex w-full items-center gap-1.5 rounded-md bg-teal-950 px-2 py-2 text-xs text-white"
        onClick={()=>{setChoice(uniform ?? recipe.finish_id);setOpen(true)}}>
        <Layers size={14}/>{en?"Set finish":"分組表面處理"} · {targets.length}
        <span className="ml-auto truncate">{uniform ? label(uniform) : assigned.size>1 ? (en?"Mixed":"混合") : (en?"Choose":"選擇")}</span>
      </button>
      <SheetContent side="bottom" overlay={false} onOpenAutoFocus={e=>e.preventDefault()}
        className="max-h-[54dvh] overflow-y-auto p-4 md:inset-y-0 md:left-auto md:right-0 md:max-h-full md:w-[355px] md:border-l" data-testid="finish-dialog">
        <SheetTitle className="break-words pr-6">{name} · {en?"Set finish":"分組表面處理"}</SheetTitle>
        <SheetDescription>{en?"Apply to the entire set":"套用至整個分組"} · {targets.length} / {indices.length}
          {skipped>0 && (en?" · Skipping hidden, locked or GP layers":" · 略過隱藏、鎖定或 GP 圖層")}
          {choice && targets.some(i=>recipe.part_colours?.[i] || recipe.part_gradients?.[i]) &&
            (en?" · Replaces individual colours and gradients":" · 會取代個別自訂顏色及漸變")}
        </SheetDescription>
        <p className="my-3 text-xs text-teal-800">{en?"Hover to preview · Click to select":"移至色板預覽 · 點選後套用"}</p>
        <div className="grid grid-cols-3 gap-2 md:grid-cols-2">
          {displayFinishes.map(f=><button type="button" key={f.id} data-testid={"set-finish-"+f.cyc_code}
            className="relative rounded-lg border p-2 text-[11px] hover:border-teal-500 aria-pressed:border-teal-900 aria-pressed:bg-teal-50"
            {...trial.events(f.id)} aria-pressed={choice===f.id} onClick={()=>setChoice(f.id)}>
            <img alt="" className="mx-auto mb-2 h-16 w-16 rounded-full object-cover" src={f.swatch_url}/>
            {choice===f.id && <Check size={16} className="absolute right-1 top-1 rounded-full bg-teal-900 text-white"/>}
            {f.cyc_code} · {label(f.id)}
          </button>)}
        </div>
        <div className="sticky bottom-0 mt-2 flex flex-wrap items-center justify-between gap-2 bg-background py-2 text-sm">
          <button type="button" data-testid="set-inherit" disabled={!targets.some(i=>recipe.part_finishes?.[i])}
            className="rounded border px-3 py-2 aria-pressed:bg-teal-50 disabled:opacity-40" aria-pressed={!choice}
            onClick={()=>setChoice(null)}>{en?"Use model finish":"跟隨模型"}</button>
          <button type="button" data-testid="set-apply" disabled={!targets.length || (assigned.size===1 && (uniform??null)===choice)}
            className="rounded bg-teal-950 px-4 py-2 text-white disabled:opacity-40"
            onClick={()=>{trial.clear();apply(artwork,indices,choice);setOpen(false)}}>{en?"Apply":"套用"} · {targets.length}</button>
        </div>
      </SheetContent>
    </Sheet>}
  </>;
}
