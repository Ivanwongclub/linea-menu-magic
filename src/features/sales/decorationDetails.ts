// Read the frozen enquiry snapshot, never the customer's current draft.
export function decorationDetails(layers:unknown[], hidden:number[]=[]){
 const excluded=new Set(hidden);
 const rows=[];
 for(const item of layers){
   if(!item||typeof item!=="object")continue;
   const layer=item as {kind?:string;visible?:boolean;opacity?:number;placement?:{targetPart?:number;face?:string;centre_mm?:{x:number;y:number};rotation_deg?:number};relief?:{type?:string;depth_mm?:number}};
   const index=layer.placement?.targetPart;
   if(layer.visible===false||layer.opacity===0||index!==undefined&&excluded.has(index))continue;
   if(layer.kind!=="text"&&layer.kind!=="logo")continue;
   const method=layer.relief?.type;
   const point=layer.placement?.centre_mm;
   rows.push({...(point&&Number.isFinite(point.x)&&Number.isFinite(point.y)?{position:point,face:layer.placement?.face??"front",angle:layer.placement?.rotation_deg??0}:{}),kind:layer.kind,part:typeof index==="number"?index+1:null,method,
     depth:(method==="emboss"||method==="deboss")&&Number.isFinite(layer.relief?.depth_mm)?layer.relief?.depth_mm:null});
 }
 return rows;
}
