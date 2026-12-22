import type {Font} from "three/examples/jsm/loaders/FontLoader.js";
import {clearance,fitLayer,fitsFace,overlapsArtwork,placementBoxes,type FaceMap} from "./faceSafety.ts";
import {processFaces as faces,type LayoutFace} from "./layoutFaces.ts";
import {allowed,operation,restrictFace,type Rules} from "./processingRules.ts";
import {layerRelief,scaleLayers,type Layer} from "./recipe.ts";
import {missingGlyphs,pairAtSize,splitPair} from "./jointLayout.ts";

type Fonts=Record<string,Font>;
type Project=(face:LayoutFace)=>FaceMap;
type Boxes=ReturnType<typeof placementBoxes>;
export function disjoint(layers:Layer[],fonts:Fonts){
  const used=new Map<LayoutFace,Boxes>();
  for(const layer of layers){
    const side=layer.placement.face??"front";
    const boxes=placementBoxes(layer,layer.kind==="text"?fonts[layer.content.font.key]:undefined);
    const previous=used.get(side)??[];
    if(!boxes.length||overlapsArtwork(boxes,previous))return false;
    used.set(side,previous.concat(boxes));
  }
  return true;
}

// Reserve occupied pixels for search only. Always validate again against
// the original mask and the rotated outlines before returning any group.
export function reserve(map:FaceMap,boxes:Boxes){
  if(!boxes.length)return map;
  const {size:n,scale}=map,mid=(n-1)/2,cells=map.cells.slice();
  for(const box of boxes){
    const r=Math.hypot(box.w,box.h)*scale/2+2,c=Math.cos(box.angle),s=Math.sin(box.angle);
    const x=mid+box.x*scale,y=mid+box.y*scale;
    for(let i=Math.max(0,Math.floor(y-r));i<Math.min(n,y+r);i++)
      for(let j=Math.max(0,Math.floor(x-r));j<Math.min(n,x+r);j++)
        if(Math.abs((j-x)*c+(i-y)*s)<=box.w*scale/2+.71&&Math.abs((i-y)*c-(j-x)*s)<=box.h*scale/2+.71)
          cells[i*n+j]=0;
  }
  return {...map,cells};
}

export function arrange(get:Project,rules:Rules,layers:Layer[],fonts:Fonts,extent:number,size:number,onlyGroup?:string){
  const visible=layers.filter(l=>l.visible);
  if(!visible.length||!(size>=extent&&extent>0&&size<=500))return null;
  const words=visible.filter(l=>l.kind==="text"),marks=visible.filter(l=>l.kind==="logo");
  if(words.some(t=>!fonts[t.content.font.key]||!t.content.value.trim()||missingGlyphs(fonts[t.content.font.key],t.content.value).length))return null;
  const fixed=visible.filter(l=>l.layoutGroup?.pinned||(onlyGroup&&l.layoutGroup?.id!==onlyGroup));
  if(fixed.length && (size!==extent||fixed.length===visible.length||!disjoint(fixed,fonts)))return null;
  if(!fixed.length&&words.length===1&&marks.length===1){
    const t=words[0],l=marks[0],font=fonts[t.content.font.key];
    const pair=pairAtSize(get("front"),rules,t,l,font,extent,size)??(size===extent?splitPair(get,rules,t,l,font):null);
    if(pair)return [pair.text,pair.logo];
  }
  const {margin,minText=1}=rules;
  const scaled=scaleLayers(visible.filter(l=>!fixed.includes(l)),size/extent);
  const maps=new Map<string,FaceMap>();
  function solve(order:Layer[]){
    const output:Layer[]=[...fixed];
    const taken=new Map<LayoutFace,Boxes>();
    for(const layer of fixed){
      const side=layer.placement.face??"front";
      const font=layer.kind==="text"?fonts[layer.content.font.key]:undefined;
      const raised=layer.kind==="text"&&layerRelief(layer).type==="emboss"&&!!layer.placement.surfaceFit;
      const mask=restrictFace(clearance(get(side),raised),rules,operation(layer),side,raised);
      if(!fitsFace(mask,layer,font,margin,layer.placement.targetPart)||
        (layer.kind==="text"&&layer.style.text_size_mm<minText))return null;
      taken.set(side,[...taken.get(side)??[],...placementBoxes(layer,font)]);
    }
    for(const layer of order){
      const font=layer.kind==="text"?fonts[layer.content.font.key]:undefined;
      const op=operation(layer),raised=layer.kind==="text"&&layerRelief(layer).type==="emboss";
      const preferred=layer.placement.face??"front";
      let found=false;
      for(const side of [...faces].sort((a,b)=>Number(taken.has(a))-Number(taken.has(b))||Number(b===preferred)-Number(a===preferred))){
        if(!rules.areas.some(a=>a.mode==="allow"&&(a.face??"front")===side&&allowed(a,op)))continue;
        const key=side+op+raised;
        if(!maps.has(key)){
          const raw=get(side);
          maps.set(key,restrictFace(clearance({...raw,scale:raw.scale*extent/size},raised),rules,op,side,raised));
        }
        const map=maps.get(key)!,prior=taken.get(side)??[],target=layer.placement.targetPart;
        const available=reserve(map,prior);
        for(const twoRows of layer.kind==="text"?[false,true]:[false]){
          const candidate={...layer,placement:{...layer.placement,face:side,surfaceFit:true,conform:true,edge:undefined,twoRows,
            layout:layer.kind==="text"?"straight" as const:"free" as const}};
          const fit=fitLayer(available,candidate,font,margin,minText,target,true,undefined,undefined,prior);
          if(!fit||!fitsFace(map,fit,font,margin,target))continue;
          const boxes=placementBoxes(fit,font);
          if(overlapsArtwork(boxes,prior))continue;
          taken.set(side,prior.concat(boxes));output.push(fit);found=true;break;
        }
        if(found)break;
      }
      if(!found)return null;
    }
    return disjoint(output,fonts)?output:null;
  }
  return solve(scaled)??solve([...scaled].reverse());
}
