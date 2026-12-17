const loads = new Map<string,number>();
const listeners=new Set<()=>void>();
export function reportLoad(key:string, progress?:number){
  if(progress===undefined)loads.delete(key);
  else loads.set(key,progress);
  listeners.forEach(fn=>fn());
}
export function loading(key:string){ return loads.get(key); }
export function subscribeLoad(fn:()=>void){
  listeners.add(fn);
  return ()=>{listeners.delete(fn);};
}
