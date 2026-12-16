import { useMemo, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Boxes, ChevronLeft, ChevronRight } from "lucide-react";
import { DoubleSide, type Mesh } from "three";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { spreadLayout } from "../lib/artworkInspection";
import { ProceduralStudio } from "./ProceduralStudio";
import { PartThumbnail } from "./PartThumbnail";

const PAGE = 16;

function Assembly({meshes, spread, active, choose}:{
  meshes: Mesh[]; spread: number; active: number; choose:(i:number)=>void;
}) {
  const size = useThree(s=>s.size);
  const layout = useMemo(()=>spreadLayout(meshes,spread),[meshes,spread]);
  return <>
    <ProceduralStudio />
    <ambientLight intensity={.65} />
    <directionalLight position={[2,3,4]} intensity={1.2} />
    <group scale={Math.min(size.width,size.height)/3.4}>
      {meshes.map((mesh,i)=>{
        const {position,scale}=layout[i];
        const colour=active===i ? "#1dc5b4" : "#cd9471";
        const pick={onClick:(e:{delta:number; stopPropagation:()=>void})=>{
          if(e.delta<=4) {e.stopPropagation();choose(i);}
        }};
        return mesh.userData.pointLayer ?
          <points key={mesh.uuid} geometry={mesh.geometry} position={position} scale={scale} {...pick}>
            <pointsMaterial color={colour} size={6} sizeAttenuation={false}/>
          </points> :
          <mesh key={mesh.uuid} geometry={mesh.geometry} position={position} scale={scale} {...pick}>
            <meshStandardMaterial color={colour} metalness={.66} roughness={.32} side={DoubleSide}/>
          </mesh>;
      })}
    </group>
    <OrbitControls makeDefault enablePan={false} minZoom={.45} maxZoom={10}/>
  </>;
}

interface Props {
  meshes: Mesh[];
  label:(i:number)=>string;
  en:boolean;
  selected:number;
  onPick:(i:number)=>void;
}

// An inspection camera and separate Object3Ds share only immutable geometry.
// No changes to the product, export transforms, finish, undo stack or draft.
export function ExplodedParts({meshes,label,en,selected,onPick}:Props) {
  const [open,setOpen]=useState(false);
  const [active,setActive]=useState(0);
  const [amount,setAmount]=useState(100);
  const [reset,setReset]=useState(0);
  const start=Math.floor(active/PAGE)*PAGE;
  const page=useMemo(()=>meshes.slice(start,start+PAGE),[meshes,start]);
  const title=en?"Exploded view":"爆炸圖";
  if(meshes.length<2) return <p className="py-1 text-[11px] text-muted-foreground">{en?"One piece":"單一部件"}</p>;
  return <Dialog open={open} onOpenChange={value=>{
    if(value){setActive(selected>=0 && selected<meshes.length ? selected : 0);setAmount(100);}
    setOpen(value);
  }}>
    <DialogTrigger data-testid="explode-parts" className="my-1 flex w-full items-center justify-center gap-2 rounded bg-slate-900 px-2 py-2 text-xs text-white">
      <Boxes size={15}/>{title}
    </DialogTrigger>
    <DialogContent className="flex max-h-[95dvh] w-[96vw] max-w-6xl flex-col gap-3 overflow-auto p-4" data-testid="exploded-view">
      <div className="flex flex-wrap items-center gap-x-4 pr-9">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="text-xs">{en?"Inspection colours · Parts enlarged for clarity":"檢視用色 · 分開檢視時個別縮放"}</DialogDescription>
      </div>
      <div className="flex shrink-0 flex-col gap-3 sm:flex-row">
        <div className="relative h-[46dvh] shrink-0 overflow-hidden rounded-lg bg-[#e9edef] sm:h-[64dvh] sm:flex-1">
          <Canvas key={reset} orthographic camera={{position:[-140,130,1200],near:1,far:5000}} frameloop="demand" dpr={[1,1.5]}>
            <Assembly meshes={page} spread={amount/100} active={active-start} choose={i=>setActive(start+i)}/>
          </Canvas>
          <button className="absolute bottom-3 right-3 rounded bg-white px-3 py-2 text-xs text-black" onClick={()=>setReset(reset+1)}>{en?"Reset view":"重設視角"}</button>
        </div>
        <div className="flex max-h-[64dvh] gap-1 overflow-auto sm:w-48 sm:flex-col">
          {page.map((mesh,i)=><button key={mesh.uuid} data-testid="exploded-part" aria-pressed={start+i===active}
            className="flex shrink-0 items-center gap-2 rounded border border-transparent p-2 text-left text-xs aria-pressed:border-teal-600 aria-pressed:bg-teal-50 aria-pressed:text-teal-950"
            onClick={()=>setActive(start+i)}><PartThumbnail geometry={mesh.geometry}/>{label(start+i)}</button>)}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        {meshes.length>PAGE && <div className="flex items-center gap-2">
          <button disabled={!start} aria-label={en?"Previous":"上一頁"} onClick={()=>setActive(start-PAGE)}><ChevronLeft size={18}/></button>
          {start+1}–{start+page.length} / {meshes.length}
          <button disabled={start+PAGE>=meshes.length} aria-label={en?"Next":"下一頁"} onClick={()=>setActive(start+PAGE)}><ChevronRight size={18}/></button>
          <input aria-label={en?"Jump to part":"跳至部件"} className="w-20 rounded border p-1" type="number" min={1} max={meshes.length} placeholder="#"
            onKeyDown={e=>{if(e.key==="Enter" && e.currentTarget.checkValidity() && e.currentTarget.value) setActive(Number(e.currentTarget.value)-1);}}/>
        </div>}
        <label className="flex flex-1 items-center gap-2">{en?"Spread":"展開"}
          <input type="range" min={0} max={100} value={amount} className="min-w-24 flex-1 accent-teal-700" onChange={e=>setAmount(Number(e.target.value))}/>
          {amount}%</label>
        <button data-testid="pick-exploded" className="rounded bg-teal-800 px-4 py-2.5 text-white" onClick={()=>{onPick(active);setOpen(false);}}>
          {en?"Select":"選取"} · {label(active)}
        </button>
      </div>
    </DialogContent>
  </Dialog>;
}
