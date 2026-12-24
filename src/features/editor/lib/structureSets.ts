import {units} from "./productionPolicy.ts";
import {validLayout,type StructureGroup} from "./structureLayout.ts";
import type { Mesh } from "three";
import { materialKey } from "./partSelection.ts";
import type { DraftRecipe } from "./recipe.ts";
import type { Rules } from "./processingRules.ts";

// A navigation aid only. Keep the source indices for manufacturing, hiding and export.
export function structureSets(meshes:Mesh[], recipe:DraftRecipe, rules?:Rules|null,layout?:StructureGroup[]|null) {
  const specific=new Set(rules?.areas.flatMap(a=>a.part==null?[]:[a.part]));
  if(validLayout(layout,meshes.length)){
    // A saved label never overrides per-part process rules or a designer's custom finishes.
    return units(layout).flatMap(group=>{
      if(group.policy?.mode==="linked")return [{indices:group.indices,name:"🔗 "+group.name,scoped:false,useSource:false,column:1,row:1}];
      const buckets=new Map<string,number[]>();
      for(const i of group.indices){
        const key=specific.has(i)?"part"+i:materialKey(recipe,i);
        if(!buckets.has(key)) buckets.set(key,[]);
        buckets.get(key)!.push(i);
      }
      return [...buckets.values()].map((indices,i)=>({
        indices,name:group.name+(buckets.size>1?" · "+(i+1):""),scoped:specific.has(indices[0]),
        useSource:false,column:1,row:1
      }));
    });
  }
  if(meshes.length<64)return [];
  const ids=meshes.map(m=>m.userData.sourceParent);
  const parents=new Set(ids);
  const useSource=ids.every(Number.isSafeInteger)&&parents.size>1&&parents.size<=48;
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
    return {indices,name:undefined,column,row,scoped:specific.has(indices[0]),useSource};
  });
}
