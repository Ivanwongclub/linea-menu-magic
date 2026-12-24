import {strToU8,zipSync} from "fflate";
import type {Ticket} from "./Sales";

// Package only the immutable submission. Never fetch a mutable draft or a factory source.
export function orderPackage(ticket:Ticket){
 const s=ticket.snapshot,sign=s?.signoff;
 const order=ticket.events.find(e=>e.kind==="ordered")?.data;
 if(!s||!sign||!order?.text||order.designVersion!==sign.design||order.quoteNumber!==sign.quote)
   throw Error("Missing signed order");
 const files:Record<string,Uint8Array>={};
 const production={order:order.text,enquiry:ticket.ref,quotation:ticket.ref+"-Q"+String(sign.quote).padStart(2,"0"),
   designVersion:sign.design,confirmedAt:sign.at,quantity:sign.terms.quantity,
   product:s.code||ticket.product,name:ticket.name,production:s.production,components:s.details,recipe:s.recipe};
 files["design.json"]=strToU8(JSON.stringify(production,null,2));
 for(const [name,url] of Object.entries({front:s.proof,back:s.angles?.back,side:s.angles?.side})){
   if(url?.startsWith("data:image/jpeg;base64,"))files[name+".jpg"]=Uint8Array.from(atob(url.split(",")[1]),c=>c.charCodeAt(0));
 }
 return zipSync(files,{level:1});
}
