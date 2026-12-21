import {Box3,Vector3} from "three";
import type {Font} from "three/examples/jsm/loaders/FontLoader.js";
import {toModel,type LayoutFace} from "./layoutFaces.ts";
import {placementBoxes,type FaceMap} from "./faceSafety.ts";
import {layerRelief,logoHeightMm,type Layer} from "./recipe.ts";
import {surfaceZ} from "./surfaceText.ts";

export function reviewSize(layer:Layer,minimum:number,stroke?:number|null){
  const span=layer.kind==="logo"?Math.min(layer.content.width_mm,logoHeightMm(layer)):layer.style.text_size_mm;
  // A visual cue relative to the lettering scale, never a logo production rule.
  return {span,small:span<=minimum+1e-6,stroke:stroke==null?null:Number(stroke.toFixed(3))};
}

// Sample the centre and corners of each footprint in the common model frame.
// Inflated axis-aligned bounds are intentionally advisory for curved surfaces.
export function nearbyFaces(layers:Layer[],get:(side:LayoutFace)=>FaceMap,fonts:Record<string,Font>,margin:number){
  const previous:{face:LayoutFace;box:Box3}[]=[];
  const side=(l:Layer)=>l.placement.face??"front";
  if(new Set(layers.map(side)).size<2)return false;
  for(const layer of layers){
    const face=side(layer),map=get(face);
    const depth=layerRelief(layer).type==="deboss"?layerRelief(layer).depth_mm:0;
    for(const b of placementBoxes(layer,layer.kind==="text"?fonts[layer.content.font.key]:undefined)){
      const box=new Box3(),c=Math.cos(b.angle),s=Math.sin(b.angle);
      for(const i of [-.5,0,.5])for(const j of [-.5,0,.5]){
        const x=b.x+i*b.w*c-j*b.h*s,y=b.y+i*b.w*s+j*b.h*c;
        const z=surfaceZ(map,x,y,NaN);
        if(!Number.isFinite(z))continue;
        box.expandByPoint(toModel(new Vector3(x,y,z),face));
        if(depth)box.expandByPoint(toModel(new Vector3(x,y,z-depth),face));
      }
      if(box.isEmpty())continue;
      box.expandByScalar(margin/2);
      if(previous.some(other=>other.face!==face&&other.box.intersectsBox(box)))return true;
      previous.push({face,box});
    }
  }
  return false;
}
