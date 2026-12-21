import { displayChunk } from "./displayChunk";
import { exampleGeometry } from "./artworkExamples";
import * as T from "three";
import { decoratedFaceRotation } from "./prepareModel";

export type DisplayModel={
  pinnedOnly?:boolean;
  trial?:import("./trialIndex").PublishedTrial;
  cards?:string[];id:string;key:string;category:string;kind:"obj"|"stl"|"glb";missing:number;
  layers:number[];parents:number[];points:number[];chunks:string[];faces:number;
};

export async function catalogue(signal:AbortSignal, strict=false):Promise<DisplayModel[]>{
  const response=await fetch("/display/index.json",{signal});
  if(!response.ok)throw Error("Catalogue");
  const base:DisplayModel[]=await response.json();
  const {supabase}=await import("@/integrations/supabase/client");
  const {data,error}=await supabase.rpc("editor_surfaces").abortSignal(signal);
  signal.throwIfAborted();
  if(error || !Array.isArray(data)){if(strict)throw Error("Catalogue unavailable");return base;}
  const additions=data as unknown as DisplayModel[];
  const {registerCards}=await import("./surfaceAssets");
  registerCards(additions);
  const models=additions.concat(base);
  const trials=await supabase.rpc("editor_trials").abortSignal(signal);
  signal.throwIfAborted();
  if(trials.error)return models;
  const {attachTrials}=await import("./trialIndex");
  return attachTrials(models,trials.data);
}

// Each record holds three original vertices and either a facet normal or
// three vertex normals. There are no source file headers or material paths.
export async function loadDisplay(model:DisplayModel,signal:AbortSignal,progress:(n:number)=>void, source?: (hash:string,signal:AbortSignal)=>Promise<Response>){
  const example=exampleGeometry(model);
  if(example)return [example];
  const group=new T.Group();
  const parts:T.BufferGeometry[]=[];
  let count=0;
  const mat=new T.MeshBasicMaterial();
  try{
    const read=source ?? (model.cards ? (await import("./surfaceAssets")).surfaceResponse : undefined);
    for(const hash of model.chunks){
      const bytes=await displayChunk(hash,signal,45000,read);
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      const data=new Float32Array(await new Response(stream).arrayBuffer());
      signal.throwIfAborted();
      const stride=model.kind==="stl"?12:18;
      if(data.length%stride)throw Error("Incomplete geometry");
      const position=new Float32Array(data.length/stride*9);
      const normal=new Float32Array(position.length);
      for(let i=0,j=0;i<data.length;i+=stride,j+=9){
        for(let k=0;k<9;k++){
          position[j+k]=data[i+k];
          normal[j+k]=data[i+9+k%(stride-9)];
        }
      }
      const g=new T.BufferGeometry();
      g.setAttribute("position",new T.BufferAttribute(position,3));
      g.setAttribute("normal",new T.BufferAttribute(normal,3));
      parts.push(g);
      group.add(new T.Mesh(g,mat));
      count+=data.length/stride;
      progress(count/model.faces);
    }
    if(count!==model.faces||model.layers.reduce((a,b)=>a+b,0)!==count||model.layers.some(x=>x<=0))throw Error("Invalid ranges");
    group.quaternion.copy(decoratedFaceRotation(group));
    const box=new T.Box3().setFromObject(group,true);
    const scale=24/Math.max(...box.getSize(new T.Vector3()).toArray());
    group.scale.setScalar(scale);
    group.position.copy(box.getCenter(new T.Vector3())).multiplyScalar(-scale);
    group.updateMatrix();
    for(const g of parts){
      g.applyMatrix4(group.matrix);
      g.setAttribute("g1ProductMm",g.attributes.position);
      g.setAttribute("g1ProductNormal",g.attributes.normal);
    }
    return parts;
  }catch(error){
    parts.forEach(g=>g.dispose());
    throw error;
  }finally{mat.dispose();}
}
