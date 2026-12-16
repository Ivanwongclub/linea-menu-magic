import {useEffect,useRef,useState} from "react";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { parseObjSurfaceParts } from "../../editor/lib/objSurfaceParts";
import { decoratedFaceRotation } from "../../editor/lib/prepareModel";
import { productRelief } from "../../editor/lib/materials/productRelief";
import { compilePreviewFinish } from "../../editor/lib/materials/approvedPreview";
import { buildStudioScene,BALANCED_CALIBRATION_STUDIO } from "../../editor/lib/studioEnvironment";
import { GL_SETTINGS } from "../../editor/lib/renderSettings";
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

function viewer(canvas:HTMLCanvasElement,parts:T.BufferGeometry[]){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,stencil:true});
  Object.assign(renderer,GL_SETTINGS);
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  const scene=new T.Scene();
  const camera=new T.OrthographicCamera(-20,20,20,-20,0.1,300);
  camera.position.set(30,21,90);
  const controls=new OrbitControls(camera,canvas);
  controls.enablePan=false;
  controls.minZoom=.45;controls.maxZoom=4;
  controls.update();controls.saveState();
  const studio=buildStudioScene(BALANCED_CALIBRATION_STUDIO);
  const pmrem=new T.PMREMGenerator(renderer);
  const env=pmrem.fromScene(studio,.02,.1,500);
  scene.environment=env.texture;
  pmrem.dispose();
  studio.traverse(obj=>{
    if(obj instanceof T.Mesh){obj.geometry.dispose();[obj.material].flat().forEach(m=>m.dispose());}
  });
  const render=()=>renderer.render(scene,camera);
  const resize=()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const ratio=w/h;
    camera.right=17*Math.max(1,ratio);camera.left=-camera.right;
    camera.top=17*Math.max(1,1/ratio);camera.bottom=-camera.top;
    camera.updateProjectionMatrix();renderer.setSize(w,h,false);render();
  };
  const observer=new ResizeObserver(resize);
  observer.observe(canvas);
  controls.addEventListener("change",render);
  const relief=productRelief(parts,24);
  let material:ReturnType<typeof compilePreviewFinish>;
  return {
    apply(name:string){
      const next=compilePreviewFinish(name,relief);
      scene.clear();material?.dispose();material=next;
      for(const g of parts)scene.add(new T.Mesh(g,next));
      resize();
    },
    reset:()=>controls.reset(),
    dispose(){
      observer.disconnect();controls.dispose();material?.dispose();relief.texture.dispose();
      parts.forEach(g=>g.dispose());env.dispose();renderer.dispose();
    }
  };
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
