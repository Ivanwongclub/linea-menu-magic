import { Vector3, type Camera } from "three";
import { capturePartStyle } from "./scopedColour.ts";
import type { DraftRecipe } from "./recipe.ts";

export type ScreenPoint = { x:number; y:number };
type PartBox = {index:number; bounds:{minX:number;maxX:number;minY:number;maxY:number;minZ:number;maxZ:number}};

// Select by projected centre, including overlapping parts at other depths.
export function inMarquee(parts:PartBox[], camera:Camera, a:ScreenPoint, b:ScreenPoint) {
  const p=new Vector3();
  camera.updateMatrixWorld();
  const left=Math.min(a.x,b.x), right=Math.max(a.x,b.x);
  const bottom=Math.min(a.y,b.y), top=Math.max(a.y,b.y);
  return parts.filter(({bounds:g})=>{
    p.set((g.minX+g.maxX)/2,(g.minY+g.maxY)/2,(g.minZ+g.maxZ)/2).project(camera);
    return p.z>=-1 && p.z<=1 && p.x>=left && p.x<=right && p.y>=bottom && p.y<=top;
  }).map(g=>g.index);
}

export function nextHit(hits:number[], active:number|null) {
  const unique=[...new Set(hits)];
  if (!unique.length) return null;
  const position=active==null ? -1 : unique.indexOf(active);
  const next=(position+1)%unique.length;
  return {index:unique[next],position:next+1,total:unique.length};
}

// Compare authored material data, never the pixel colour under the cursor.
export function materialKey(recipe:DraftRecipe,index:number) {
  const {artworkFinish,hex,gradient,material}=capturePartStyle(recipe,index,"",null);
  return JSON.stringify([artworkFinish,hex,gradient,material],(_,v)=>
    v && typeof v==="object" && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])) : v);
}
