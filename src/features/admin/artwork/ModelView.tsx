import {viewer} from "../../editor/lib/artworkViewer";
import {useEffect,useRef,useState} from "react";
import * as T from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { parseObjSurfaceParts } from "../../editor/lib/objSurfaceParts";
import { decoratedFaceRotation } from "../../editor/lib/prepareModel";
import {digest,LIMIT} from "./intake";
import type { Card } from "./Catalogue";

async function geometry(card:Card, buffer:ArrayBuffer) {
  if(buffer.byteLength!==card.bytes || buffer.byteLength>LIMIT || await digest(buffer)!==card.sha) throw Error("SHA-256");
  const path=card.paths[0].toLowerCase();
  let root:T.Object3D;
  if(path.endsWith(".stl")){
    if(buffer.byteLength>=84 && (buffer.byteLength-84)%50===0 &&
       new DataView(buffer).getUint32(80,true)!==(buffer.byteLength-84)/50)throw Error("STL");
    root=new T.Mesh(new STLLoader().parse(buffer));
  }else if(path.endsWith(".obj"))root=parseObjSurfaceParts(new TextDecoder().decode(buffer));
  else if(path.endsWith(".glb")){
    const manager=new T.LoadingManager().setURLModifier(url=>{
      if(!/^(blob:|data:)/.test(url))throw Error("External asset");
      return url;
    });
    root=(await new GLTFLoader(manager).parseAsync(buffer,"")).scene;
  }else throw Error("Format");
  const group=new T.Group();
  group.add(root);
  group.quaternion.copy(decoratedFaceRotation(root));
  const box=new T.Box3().setFromObject(group,true);
  const extent=Math.max(...box.getSize(new T.Vector3()).toArray());
  if(!(extent>0 && Number.isFinite(extent)))throw Error("Empty model");
  // The imported archive does not establish manufacturing units.
  const scale=24/extent;
  group.scale.setScalar(scale);
  group.position.copy(box.getCenter(new T.Vector3())).multiplyScalar(-scale);
  group.updateMatrixWorld(true);
  const parts:T.BufferGeometry[]=[];
  const used=new Set<T.BufferGeometry>();
  group.traverse(o=>{
    if(!(o instanceof T.Mesh))return;
    const src=o.geometry;
    const g=src.clone().applyMatrix4(o.matrixWorld);
    used.add(src);
    if(!g.attributes.normal)g.computeVertexNormals();
    g.setAttribute("g1ProductMm",g.attributes.position);
    g.setAttribute("g1ProductNormal",g.attributes.normal);
    parts.push(g);
    for(const m of [o.material].flat()){
      for(const value of Object.values(m))if(value instanceof T.Texture)value.dispose();
      m.dispose();
    }
  });
  used.forEach(g=>g.dispose());
  if(!parts.length)throw Error("No surfaces");
  return parts;
}

export default function ModelView({card,load,finish,en,onReady}:{
  card:Card;load:(sha:string)=>Promise<ArrayBuffer>;finish:string;en:boolean;onReady:(ok:boolean)=>void;
}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const instance=useRef<ReturnType<typeof viewer>|null>(null);
  const [state,setState]=useState("loading");
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let cancelled=false;
    onReady(false);setState("loading");
    (async()=>{
      const data=await load(card.sha);
      if(cancelled)return;
      const parts=await geometry(card,data);
      if(cancelled){parts.forEach(g=>g.dispose());return;}
      instance.current=viewer(canvas.current!,parts);
      setState("loaded");
    })().catch(()=>{if(!cancelled)setState("failed");});
    return ()=>{cancelled=true;instance.current?.dispose();instance.current=null;};
  },[card.sha,load,retry,onReady]);
  useEffect(()=>{
    if(state!=="loaded")return;
    try{instance.current!.apply(finish);onReady(true);}
    catch{setState("failed");onReady(false);}
  },[finish,state,onReady]);
  return <div className="aw-view">
    <canvas ref={canvas} aria-label="3D" />
    {state==="loaded"?<button type="button" onClick={()=>instance.current?.reset()}>{en?"Reset view":"重設視角"}</button>:
      <div role="status">{state==="failed"?<button type="button" onClick={()=>setRetry(v=>v+1)}>{en?"Could not verify or display model · Retry":"無法核實或顯示模型 · 重試"}</button>:(en?"Checking private model…":"正在核對私人模型…")}</div>}
  </div>;
}
