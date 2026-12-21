import { useEditorStore } from "../store/useEditorStore";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Box3, DoubleSide, Vector3, type Mesh } from "three";
import { ChevronLeft, ChevronRight, LayoutGrid, RotateCcw } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { displayBatches } from "../lib/displayBatch";
import { GL_SETTINGS } from "../lib/renderSettings";
import { BALANCED_CALIBRATION_STUDIO } from "../lib/studioEnvironment";
import { compilePreviewFinish, finishNames } from "../lib/materials/approvedPreview";
import { productRelief } from "../lib/materials/productRelief";
import { ProceduralStudio } from "./ProceduralStudio";

type Props = {
  meshes: Mesh[];
  names: string[];
  groups: number[][];
  en: boolean;
  finish: string;
  onInspect: (group: number) => void;
};

function Preview({meshes, groups, finish, overrides, active, columns, reset, angle, relative}: Pick<Props, "meshes"|"groups"|"finish"> & {
  overrides?: Record<string,string>;
  active: number | null; columns: number; reset: number; angle: number; relative: boolean;
}) {
  const {width, height} = useThree(s => s.size);
  const { camera, invalidate } = useThree();
  useLayoutEffect(() => {
    camera.position.set(0, 0, 2000);
    camera.zoom = 1;
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, invalidate, active, reset, angle]);
  const parts = useMemo(() => groups.map(indices => {
    const items = indices.map(i => meshes[i]);
    const bounds = new Box3();
    for (const mesh of items) bounds.union(mesh.geometry.boundingBox!);
    return {
      batches: displayBatches(items, overrides && indices.map(i=>overrides[i])),
      centre: bounds.getCenter(new Vector3()).negate(),
      extent: Math.max(...bounds.getSize(new Vector3()).toArray(), 0.001),
    };
  }), [groups, meshes, overrides]);
  // New draw calls share the original typed arrays. Nothing in the editor's
  // scene, including the visibility flags and material assignments, is moved.
  useEffect(() => () => parts.forEach(part => part.batches.forEach(b => b.geometry.dispose())), [parts]);
  const relief = useMemo(() => productRelief(parts.flatMap(p => p.batches.map(b => b.geometry)), 24), [parts]);
  useEffect(() => () => relief.texture.dispose(), [relief]);
  const metals = useMemo(() => {
    const ids = new Set([finish, ...Object.values(overrides ?? {})]);
    return new Map([...ids].map(id=>{
      const result = compilePreviewFinish(id, relief);
      result.side = DoubleSide;
      return [id,result] as const;
    }));
  }, [finish, relief, overrides]);
  useEffect(() => () => metals.forEach(m=>m.dispose()), [metals]);
  const largest = Math.max(...parts.map(p => p.extent));
  const rows = Math.ceil(parts.length / columns);
  const w = width / columns, h = height / rows;
  return <>
    <ProceduralStudio config={BALANCED_CALIBRATION_STUDIO}/>
    {parts.map(({batches, centre, extent}, i) => {
      if (active != null && i !== active) return null;
      const x = active == null ? (i % columns + .5) * w - width / 2 : 0;
      const y = active == null ? height / 2 - (Math.floor(i / columns) + .5) * h : 0;
      const scale = active == null
        ? Math.min(w,h) * .7 / (relative ? largest : extent)
        : Math.min(width,height) * .78 / extent;
      return <group key={i} position={[x,y,0]} rotation={[.24,angle,0]} scale={scale} dispose={null}>
        {batches.map(({geometry,first}) => <mesh key={geometry.uuid} geometry={geometry} material={metals.get(overrides?.[groups[i][first]] ?? finish)} position={centre} />)}
      </group>;
    })}
    {active != null && <OrbitControls key={active+"-"+reset+"-"+angle} makeDefault enablePan={false} minZoom={.6} maxZoom={5}/>}
  </>;
}

const control = "inline-flex h-9 items-center justify-center gap-2 rounded-md border px-3 text-sm hover:bg-stone-100 aria-pressed:bg-teal-950 aria-pressed:text-white";
export function ComponentReview({names,meshes,groups,en,finish,onInspect}:Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<number|null>(null);
  const [reset, setReset] = useState(0);
  const [angle,setAngle] = useState(-.48);
  const [relative,setRelative] = useState(false);
  const overrides = useEditorStore(s=>s.recipe.part_finishes);
  const base = finishNames.includes(finish)?finish:finishNames[0];
  const [choice,setChoice] = useState(finish);
  const count = groups.length;
  const columns = count <= 4 ? 2 : Math.ceil(Math.sqrt(count));
  const title = en ? "Component preview" : "部件集中預覽";
  const step = (delta:number) => setActive(i => ((i ?? 0) + delta + count) % count);
  if (!count) return null;
  return <Dialog open={open} onOpenChange={value=>{
    if(value){setChoice(overrides?"":base);setActive(count===1?0:null);setAngle(-.48);setRelative(false)}
    setOpen(value);
  }}>
    <DialogTrigger type="button" data-testid="component-review" className="my-2 flex w-full items-center gap-2 rounded-md bg-teal-950 px-3 py-2.5 text-xs font-medium text-white">
      <LayoutGrid size={15}/>{title}<span className="ml-auto rounded bg-white/15 px-2">{count===1?groups[0].length:count}</span>
    </DialogTrigger>
    <DialogContent data-testid="component-dialog" className="flex max-h-[95dvh] w-[96vw] max-w-5xl flex-col gap-3 overflow-auto p-4 sm:p-6"
      onKeyDown={e=>{
        if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z") {e.preventDefault();return;}
        if(e.target instanceof HTMLSelectElement) return;
        if(active!=null && (e.key==="ArrowLeft" || e.key==="ArrowRight")) {
          e.preventDefault(); step(e.key==="ArrowLeft"?-1:1);
        }
      }}>
      <div className="flex flex-wrap items-center justify-between gap-2 pr-9">
        <DialogTitle>{title} · {active==null?count:names[active]}</DialogTitle>
        <select aria-label={en?"Preview finish":"預覽表面處理"} className="max-w-full rounded border bg-white p-2 text-xs"
          value={choice} onChange={e=>setChoice(e.target.value)}>
          {overrides && <option value="">{en?"Current finishes":"目前分組表面處理"}</option>}
          {finishNames.map((id,i)=><option key={id} value={id}>{String(i+1).padStart(2,"0")} · {id.slice(5).replace(/-/g," ")}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1">
          {[-.48, -1.18, Math.PI-.48].map((value,i)=><button type="button" key={i} className={control}
            aria-pressed={angle===value} onClick={()=>{setAngle(value);setReset(n=>n+1)}}>
            {(en?["Front","Edge","Back"]:["正面","側面","背面"])[i]}
          </button>)}
        </div>
        {active==null && <button type="button" className={control} data-testid="relative-size"
          aria-pressed={relative} onClick={()=>setRelative(v=>!v)}>{en?"Relative sizes":"按原比例"}</button>}
        <DialogDescription className="text-xs">{en?"Finish preview only":"表面處理僅供預覽"}</DialogDescription>
      </div>
      <div className="relative h-[49dvh] min-h-60 shrink-0 overflow-hidden rounded-xl bg-stone-100 sm:h-[59dvh]">
        {open && <Canvas orthographic frameloop="demand" dpr={[1,1.5]}
          camera={{position:[0,0,2000], near:1, far:5000}} gl={{...GL_SETTINGS,antialias:true}}>
          <Preview meshes={meshes} groups={groups} finish={choice || base} overrides={choice ? undefined : overrides} active={active} columns={columns} reset={reset} angle={angle} relative={relative}/>
        </Canvas>}
        {active==null ? <div className="absolute inset-0 grid" style={{gridTemplateColumns:"repeat("+columns+",1fr)",gridTemplateRows:"repeat("+Math.ceil(count/columns)+",1fr)"}}>
          {groups.map((indices,i)=><button key={i} type="button" data-testid="component-tile" onClick={()=>setActive(i)}
            className="flex items-start justify-between border border-white p-2 text-xs text-teal-950 hover:bg-teal-800/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-700">
            <b className="min-w-0 truncate">{names[i]}</b><span className="hidden text-stone-500 sm:inline">{indices.length} {en?"layers":"層"}</span>
          </button>)}
        </div> : <button className={control+" absolute bottom-3 right-3 bg-white"} onClick={()=>setReset(reset+1)}><RotateCcw size={14}/>{en?"Reset view":"重設視角"}</button>}
      </div>
      {active==null ? <p className="text-center text-sm">{en?"Choose a component to rotate and zoom":"選擇一組以旋轉及縮放"}</p> :
        <div className="flex flex-wrap items-center justify-between gap-2">
          {count>1 && <><button className={control} onClick={()=>setActive(null)}><LayoutGrid size={15}/>{en?"All":"全部"}</button>
          <div className="flex items-center gap-2 text-sm tabular-nums">
            <button className={control} aria-label={en?"Previous":"上一組"} onClick={()=>step(-1)}><ChevronLeft size={15}/></button>
            {active+1} / {count}
            <button className={control} aria-label={en?"Next":"下一組"} onClick={()=>step(1)}><ChevronRight size={15}/></button>
          </div></>}
          <button data-testid="component-layers" className="rounded-md bg-teal-950 px-4 py-2 text-sm text-white" onClick={()=>{onInspect(active);setOpen(false)}}>
            {en?"Show layers":"查看圖層"} · {groups[active].length}
          </button>
        </div>}
    </DialogContent>
  </Dialog>;
}
