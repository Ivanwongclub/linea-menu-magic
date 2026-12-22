import type { Mesh } from "three";
import { materialKey } from "./partSelection.ts";
import type { DraftRecipe } from "./recipe.ts";
import type { Rules } from "./processingRules.ts";

// A navigation aid only. Keep the source indices for manufacturing, hiding and export.
export function structureSets(meshes:Mesh[], recipe:DraftRecipe, rules?:Rules|null) {
  if(meshes.length<64)return [];
  const ids=meshes.map(m=>m.userData.sourceParent);
  const parents=new Set(ids);
  const useSource=ids.every(Number.isSafeInteger)&&parents.size>1&&parents.size<=48;
  const specific=new Set(rules?.areas.flatMap(a=>a.part==null?[]:[a.part]));
  const groups=new Map<string,number[]>();
  meshes.forEach((m,i)=>{
    if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();
    const box=m.geometry.boundingBox!;
    const x=box.min.x+box.max.x,y=box.min.y+box.max.y;
    const bucket=useSource?ids[i]:(x<0?"L":"R")+(y<0?"B":"T");
    const key=JSON.stringify([bucket,materialKey(recipe,i),specific.has(i)?i:null]);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key)!.push(i);
  });
  if(groups.size>=meshes.length/2)return [];
  return [...groups.values()].map(indices=>{
    let left=Infinity,right=-Infinity,top=-Infinity,bottom=Infinity;
    for(const i of indices){
      const b=meshes[i].geometry.boundingBox!;
      left=Math.min(left,b.min.x);right=Math.max(right,b.max.x);
      bottom=Math.min(bottom,b.min.y);top=Math.max(top,b.max.y);
    }
    const column=right<0?0:left>0?2:1;
    const row=bottom>0?0:top<0?2:1;
    return {indices,column,row,scoped:specific.has(indices[0]),useSource};
  });
}
