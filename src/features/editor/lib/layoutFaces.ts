import {Vector3} from "three";
import type {Layer} from "./recipe.ts";

export const faces=["front","back","left","right"] as const;
export const processFaces=[...faces,"top","bottom"] as const;
export const slopes=["upperRight","upperLeft","lowerRight","lowerLeft"] as const;
export const fitFaces=[...processFaces,...slopes];
export type LayoutFace=typeof fitFaces[number];
const tilt=5*Math.PI/180;
const across=new Vector3(1,0,0);
export function facePitch(face?:LayoutFace){
  if(face==="top"||face==="bottom")return face==="top"?-Math.PI/2:Math.PI/2;
  return face==="upperRight"||face==="upperLeft" ? -tilt :
    face==="lowerRight"||face==="lowerLeft" ? tilt : 0;
}
const up=new Vector3(0,1,0);

export function faceAngle(face?:LayoutFace) {
  if(face==="upperLeft"||face==="lowerLeft")return -tilt;
  if(face==="upperRight"||face==="lowerRight")return tilt;
  return face==="back"?Math.PI:face==="right"?Math.PI/2:face==="left"?-Math.PI/2:0;
}
export function toModel(v:Vector3,face?:LayoutFace){
  if(facePitch(face))v.applyAxisAngle(across,facePitch(face));
  return v.applyAxisAngle(up,faceAngle(face));
}
export function toFace(v:Vector3,face?:LayoutFace){
  v.applyAxisAngle(up,-faceAngle(face));
  return facePitch(face)?v.applyAxisAngle(across,-facePitch(face)):v;
}

// Prefer larger letters, then a baseline closer to horizontal. Keep the
// solver's original order as the tie breaker (proximity and clearance).
export function rankLayouts(options:Layer[]) {
  const score=(l:Layer)=>{
    if(l.kind!=="text")return -Infinity;
    const p=l.placement;
    const tilt=p.edge?.length ? p.edge.reduce((n,g)=>n+Math.abs(g.angle),0)/p.edge.length :
      (p.layout==="circle"?p.arc_position_deg:p.rotation_deg)*Math.PI/180;
    return l.style.text_size_mm*(1-.14*Math.abs(Math.sin(tilt)));
  };
  return options.sort((a,b)=>score(b)-score(a));
}
