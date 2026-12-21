import {arrange} from "./multiLayout.ts";
import {pairAtSize,pairSizes,missingGlyphs} from "./jointLayout.ts";
import type {BufferGeometry} from "three";
import type {Font} from "three/examples/jsm/loaders/FontLoader.js";
import {displayFace} from "./artworkPlacement.ts";
import {clearance,fitLayer,fitsFace,type FaceMap} from "./faceSafety.ts";
import type {LayoutFace} from "./layoutFaces.ts";
import {trialFit,trialOrder} from "./layoutTrials.ts";
import {allowed,operation,previewRules,restrictFace,type Rules} from "./processingRules.ts";
import {newTextLayer,newLogoLayer,type Layer} from "./recipe.ts";

export function projection(parts:BufferGeometry[],layers:number[]){
  const cache=new Map<LayoutFace,FaceMap>();
  return (face:LayoutFace)=>{
    if(!cache.has(face))cache.set(face,displayFace(parts,layers,face));
    return cache.get(face)!;
  };
}

export function sampleMask(base:FaceMap,rules:Rules,face:LayoutFace,op:ReturnType<typeof operation>,raised=false){
  const raw=clearance({...base,scale:base.scale*24/(rules.sizeMm??24)},raised);
  return restrictFace(raw,rules,op,face);
}

// Same 24-unit projection and physical clearance as the Editor. A larger
// suggestion is a separate preview, never permission at the current size.
export function measureTrial(get:ReturnType<typeof projection>,font:Font,rules:Rules=previewRules,value="WINC"){
  const extent=rules.sizeMm??24, minimum=rules.minText??1;
  const text=newTextLayer("text",extent,value);
  text.placement.surfaceFit=true;
  const logo=newLogoLayer("diamond",extent,1.25);
  const result={engine:1,extent,size:0,face:"",logo:0,combined:false,pairSize:0};
  if(missingGlyphs(font,value).length)return result;
  const permits=(face:LayoutFace,l:Layer)=>rules.areas.some(a=>(a.face??"front")===face && a.mode==="allow" && allowed(a,operation(l)));
  let placed:Layer|null=null;
  for(const {size,face,twoRows} of trialOrder(extent,"front",value)){
    if(!permits(face,text))continue;
    const layer={...text,placement:{...text.placement,face,twoRows}};
    const raw=get(face);
    if(size===extent){
      const mask=sampleMask(raw,rules,face,operation(layer),true);
      placed=fitLayer(mask,layer,font,rules.margin,minimum,undefined,true);
      if(!placed || !fitsFace(mask,placed,font,rules.margin))continue;
    }else if(!trialFit(raw,layer,font,rules,extent,size))continue;
    result.size=size;
    result.face=face;
    break;
  }
  const withFaces=()=>{
    if(result.combined)return result;
    const trial=arrange(face=>{
      const map=get(face);
      return {...map,scale:map.scale*24/extent};
    },rules,[text,logo],{[text.content.font.key]:font},extent,extent);
    if(!trial)return result;
    return {...result,multiFaces:[text,logo].map(l=>trial.find(t=>t.id===l.id)?.placement.face??"front").join("/")};
  };
  if(!permits("front",logo))return withFaces();
  const front=get("front");
  const map=sampleMask(front,rules,"front",operation(logo));
  for(const size of new Set(Array.from(trialOrder(extent,"front","L"),s=>s.size))){
    const fit=size===extent?fitLayer(map,logo,undefined,rules.margin,minimum,undefined,true):
      trialFit(front,logo,undefined,rules,extent,size);
    if(!fit || (size===extent && !fitsFace(map,fit,undefined,rules.margin)))continue;
    result.logo=size;
    break;
  }
  if(result.logo && permits("front",text)){
    for(const size of pairSizes(extent)){
      if(size<result.logo)continue;
      const seed=size===extent&&result.size===extent&&result.face==="front"&&placed?.kind==="text"?placed:undefined;
      const pair=pairAtSize(front,rules,text,logo,font,extent,size,seed);
      if(!pair)continue;
      result.pairSize=size;
      result.combined=size===extent;
      break;
    }
  }
  return withFaces();
}
export type SurfaceTrial=Omit<ReturnType<typeof measureTrial>,"pairSize"> & {pairSize?:number;multiFaces?:string};
