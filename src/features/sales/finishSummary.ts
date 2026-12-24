import {codes,finishKeys} from "../editor/lib/productionPolicy.ts";

type Snapshot={
  production?:{revision:number;linked:number;fixed:number;parts?:number};
  recipe?:{finish_id?:string;part_finishes?:Record<string,string>;hidden_groups?:number[]};
};

// A selected finish can override the base on every part. Report the actual visible mix.
export function finishSummary(s:Snapshot){
 const r=s.recipe;
 if(!r)return "—";
 const hidden=new Set(r.hidden_groups);
 const overrides=Object.entries(r.part_finishes??{}).filter(([id])=>!hidden.has(Number(id)));
 const names=new Set(overrides.map(([,v])=>v));
 if(!s.production?.parts||overrides.length+hidden.size<s.production.parts){
   if(r.finish_id)names.add(r.finish_id);
 }
 return Array.from(names,x=>{
   const index=finishKeys.indexOf(x);
   return index<0?"—":"#"+codes[index];
 }).sort().join(" / ")||"—";
}
