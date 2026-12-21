import {clearance, fitLayer, fitsFace, type FaceMap} from "./faceSafety.ts";
import {processFaces as faces,fitFaces, type LayoutFace} from "./layoutFaces.ts";
import {lineBreak} from "./textLayout.ts";
import {scaleLayers, type Layer} from "./recipe.ts";
import {operation, restrictFace, type Rules} from "./processingRules.ts";
import type {Font} from "three/examples/jsm/loaders/FontLoader.js";

// Try every allowed view at the requested size before offering larger previews.
// Prefer the selected face and a single line at equal size.
export function* trialOrder(extent:number, selected:LayoutFace, text:string) {
  if(!(extent>0 && extent<=500) || !text.trim())return;
  const sizes=new Set([extent,...[1.04,1.08,1.16,1.25,1.32,1.5,5/3,2,2.5,3,4].map(f=>Math.ceil(extent*f-1e-7))]);
  const split=lineBreak(Array.from(text));
  for(const size of sizes){
    if(size>500)break;
    for(const face of [selected,...(size===extent?fitFaces:faces).filter(f=>f!==selected)]){
      yield {size,face,twoRows:false};
      if(split)yield {size,face,twoRows:true};
    }
  }
}

// Uniform scaling leaves projected coordinates and depth in pixels unchanged.
// Recompute physical clearance and permissions. Never reuse an eroded old mask.
export function trialFit(base:FaceMap, layer:Layer, font:Font|undefined, rules:Rules|undefined|null,
  extent:number, size:number, target?:number) {
  if(!(size>extent && extent>0 && size<=500))return null;
  const scaled=scaleLayers([layer],size/extent)[0];
  if(scaled.kind==="logo"){
    // Logos retain the stricter flat clearance on every enabled face.
    if(scaled.placement.face && scaled.placement.face!=="front" && !rules)return null;
    const raw=clearance({...base,scale:base.scale*extent/size},false);
    const map=rules?restrictFace(raw,rules,operation(scaled),scaled.placement.face):raw;
    const fit=fitLayer(map,scaled,undefined,rules?.margin??.5,1,target,true);
    return fit && fitsFace(map,fit,undefined,rules?.margin,target)?fit:null;
  }
  if(!font)return null;
  const floor=rules?.minText??1, margin=rules?.margin??.5;
  const mask=clearance({...base,scale:base.scale*extent/size},scaled.relief?.type==="emboss"&&!!scaled.placement.surfaceFit);
  const map=rules?restrictFace(mask,rules,operation(scaled),scaled.placement.face,scaled.relief?.type==="emboss"):mask;
  const probe={...scaled,style:{...scaled.style,text_size_mm:floor}};
  const fit=fitLayer(map,probe,font,margin,floor,target,true);
  return fit && fitsFace(map,fit,font,margin,target) ? fit : null;
}
