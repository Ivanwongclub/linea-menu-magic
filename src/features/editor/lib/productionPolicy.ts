import type {StructureGroup} from "./structureLayout.ts";
import type {DraftRecipe} from "./recipe.ts";
import profiles from "../../../../docs/project/WINC-10.json" with {type:"json"};

export const finishKeys=Object.keys(profiles.finishes);
export const codes=finishKeys.map((_,i)=>String(i+1).padStart(2,"0"));
export const operations=["colour","finish","text","logo","hide"] as const;
export type Operation=typeof operations[number];
export type Policy=Record<Operation,boolean>&{mode:"free"|"linked"|"fixed";link:string;finishes:string[]};
export const free:Policy={mode:"free",link:"",colour:true,finish:true,text:true,logo:true,hide:true,finishes:codes};
export function validPolicy(p:Policy){
  return !!p && ["free","linked","fixed"].includes(p.mode) && typeof p.link==="string" &&
    (p.mode!=="linked" || (!!p.link.trim() && p.link.length<=50)) && operations.every(k=>typeof p[k]==="boolean")
    && Array.isArray(p.finishes) && (p.mode==="fixed"||!p.finish||p.finishes.length>0) && p.finishes.every(code=>codes.includes(code));
}
export function units(groups:StructureGroup[]){
  const result:StructureGroup[]=[], links=new Map<string,StructureGroup>();
  for(const g of groups){
    const p=g.policy;
    if(p?.mode!=="linked"){result.push(g);continue}
    let u=links.get(p.link);
    if(!u){u={...g,name:p.link,indices:[]};links.set(p.link,u);result.push(u)}
    u.indices.push(...g.indices);
  }
  return result;
}
export function expand(groups:StructureGroup[],ids:number[]){
  const chosen=new Set(ids);
  for(const g of groups)if(g.policy?.mode==="linked" && g.indices.some(i=>chosen.has(i)))for(const i of g.indices)chosen.add(i);
  return [...chosen];
}
export function permitted(p:Policy|undefined,k:Operation){
  return !p || (p.mode!=="fixed" && p[k]);
}
const same=(a:unknown,b:unknown)=>a===b || JSON.stringify(a)===JSON.stringify(b);
export function enforce(before:DraftRecipe,after:DraftRecipe,groups:StructureGroup[]):DraftRecipe|null {
  if(before===after || !groups.some(g=>g.policy))return after;
  const next={...after};
  const globalColour=["base_colour_hex","base_colour","base_gradient","base_opacity"].some(k=>!same(before[k as keyof DraftRecipe],after[k as keyof DraftRecipe]));
  const hidden=new Set(after.hidden_groups),prior=new Set(before.hidden_groups);
  const maps=["part_finishes","part_colours","part_gradients"] as const;
  for(const group of groups){
    const p=group.policy;
    if(!p)continue;
    const ids=group.indices;
    const allows=(f:string|null)=>permitted(p,"finish") && !!f && p.finishes.includes(codes[finishKeys.indexOf(f)]);
    if(before.finish_id!==after.finish_id && !allows(after.finish_id))return null;
    if(globalColour && !permitted(p,"colour"))return null;
    if((!permitted(p,"colour")||!permitted(p,"finish")||p.mode==="linked"||p.finishes.length<codes.length)
      && (!same(before.paint_groups,after.paint_groups)||!same(before.zones,after.zones)))return null;
    const visibility=ids.find(i=>hidden.has(i)!==prior.has(i));
    if(visibility!==undefined){
      if(!permitted(p,"hide"))return null;
      if(p.mode==="linked"){
        for(const i of ids)if(hidden.has(visibility))hidden.add(i);else hidden.delete(i);
        next.hidden_groups=[...hidden];
      }
    }
    for(const key of maps){
      if(before[key]===after[key])continue;
      const changed=ids.filter(i=>!same(before[key]?.[i],after[key]?.[i]));
      if(!changed.length)continue;
      if(key==="part_finishes"){
        if(changed.some(i=>!allows(after.part_finishes?.[i]??after.finish_id)))return null;
      }else if(!permitted(p,"colour"))return null;
      if(p.mode==="linked"){
        const value=after[key]?.[changed[0]];
        if(changed.some(i=>!same(after[key]?.[i],value)))return null;
        const map:Record<string,unknown>={...next[key]};
        for(const i of ids)if(value===undefined)delete map[i];else map[i]=value;
        Object.assign(next,{[key]:map});
      }
    }
    if(before.layers!==after.layers)for(const layer of after.layers){
      const old=before.layers.find(l=>l.id===layer.id);
      if(same(layer,old))continue;
      const target=layer.placement.targetPart;
      if((target==null || ids.includes(target)) && !permitted(p,layer.kind==="logo"?"logo":"text"))return null;
    }
  }
  return next;
}

/** Diagnose old drafts without mutating the customer's saved appearance. */
export function reviewProduction(r:DraftRecipe, groups:StructureGroup[]){
  for(const g of groups){
    const p=g.policy;
    if(!p)continue;
    const hidden=new Set(r.hidden_groups);
    const appearance=(i:number)=>[r.part_colours?.[i],r.part_gradients?.[i],r.part_finishes?.[i],hidden.has(i)];
    const first=appearance(g.indices[0]);
    if(p.mode==="linked" && g.indices.some(i=>!same(appearance(i),first)))return g.name;
    if(!permitted(p,"finish") && (r.finish_id && r.finish_id!==finishKeys[3] || g.indices.some(i=>r.part_finishes?.[i])))return g.name;
    if(permitted(p,"finish") && g.indices.some(i=>!p.finishes.includes(codes[finishKeys.indexOf(r.part_finishes?.[i]??r.finish_id??finishKeys[3])])))return g.name;
    const clean:DraftRecipe={...r,base_colour:undefined,colour_id:null,base_colour_hex:undefined,base_gradient:undefined,
      base_opacity:r.base_opacity===1?1:undefined,hidden_groups:[],part_colours:{},part_gradients:{},
      layers:[],zones:[],paint_groups:[]};
    if(!enforce(clean,{...r,zones:r.zones??[],paint_groups:r.paint_groups??[]},[g]))return g.name;
  }
  return null;
}

// On a new design, preserve the requested finish wherever production allows it.
// Only initialise missing overrides. Saved designs are reviewed separately.
export function productionDefaults(recipe:DraftRecipe,groups:StructureGroup[]){
  if(!groups.some(g=>g.policy))return recipe;
  const base=groups.some(g=>!permitted(g.policy,"finish"))?finishKeys[3]:recipe.finish_id??finishKeys[3];
  const parts:Record<string,string>={};
  for(const g of groups){
    const p=g.policy;
    if(!p||!permitted(p,"finish"))continue;
    const desired=recipe.finish_id??base;
    const chosen=p.finishes.includes(codes[finishKeys.indexOf(desired)])?desired:finishKeys[codes.indexOf(p.finishes[0])];
    if(chosen&&chosen!==base)for(const id of g.indices)parts[id]=chosen;
  }
  return {...recipe,finish_id:base,...(Object.keys(parts).length?{part_finishes:parts}:{})};
}
