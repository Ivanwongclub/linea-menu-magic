import type { FaceMap } from "./faceSafety.ts";
import { TessellateModifier } from "three/examples/jsm/modifiers/TessellateModifier.js";
import type { BufferGeometry } from "three";

export function surfaceZ(map: FaceMap, x: number, y: number, fallback: number) {
  const { size, scale, depth } = map;
  const mid = (size-1)/2;
  const u = x*scale+mid, v = y*scale+mid;
  if (!(u>=0 && v>=0 && u<size-1 && v<size-1)) return fallback;
  const k = Math.floor(v)*size + Math.floor(u);
  const a = u%1, b = v%1;
  const h = (1-b)*((1-a)*depth[k]+a*depth[k+1])+b*((1-a)*depth[k+size]+a*depth[k+size+1]);
  return Number.isFinite(h) ? (h-mid)/scale : fallback;
}

// Keep the original glyph cache immutable. Only subdivide the added lettering.
// Seat the foot on the relief and smooth the cap over fine ribs for legibility.
export function drape(map: FaceMap, source: BufferGeometry, x:number, y:number, z:number, angle:number, height:number) {
  const g=new TessellateModifier(Math.max(.09,1/map.scale),9).modify(source);
  const pos=g.getAttribute("position");
  const c=Math.cos(angle),s=Math.sin(angle), step=1/map.scale;
  for(let i=0;i<pos.count;i++){
    const u=x+c*pos.getX(i)-s*pos.getY(i), v=y+s*pos.getX(i)+c*pos.getY(i);
    const h=pos.getZ(i), base=surfaceZ(map,u,v,z);
    let peak=base;
    for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++)
      peak=Math.max(peak,surfaceZ(map,u+a*step,v+b*step,base));
    const f=Math.min(1,Math.max(0,h/Math.max(height,.001)));
    pos.setZ(i,h+base-z+f*Math.min(peak-base,.24));
  }
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

// March the projected sightline against the front depth buffer. This is a
// conservative visibility hint for the current view, never a production mask.
export function obscured(map:FaceMap,x:number,y:number,lift:number,eye:{x:number;y:number;z:number}){
  const z=surfaceZ(map,x,y,NaN)+lift;
  if(!Number.isFinite(z)||eye.z<=z)return true;
  const dx=eye.x-x,dy=eye.y-y,dz=eye.z-z;
  const steps=Math.ceil(Math.hypot(dx,dy)*map.scale);
  if(steps>dz*map.scale*1.5)return true;
  for(let i=1;i<steps && i<=map.size*1.42;i++){
    const f=i/steps;
    if(surfaceZ(map,x+dx*f,y+dy*f,-Infinity)>z+dz*f+.02)return true;
  }
  return false;
}
