import {readFileSync,writeFileSync} from "node:fs";
import {setTimeout as delay} from "node:timers/promises";
import {FontLoader} from "three/examples/jsm/loaders/FontLoader.js";
import {convertSurface,parseSurface} from "../../src/features/admin/artwork/conversion";
import {digest} from "../../src/features/admin/artwork/intake";
import {analyseArtwork} from "../../src/features/admin/artwork/analysis";
import {loadDisplay} from "../../src/features/editor/lib/displayGeometry";
import type {Asset} from "../../src/features/admin/artwork/intake";

Object.assign(globalThis,{self:globalThis});
const font=new FontLoader().parse(JSON.parse(readFileSync("font.json","utf8")));
const auth=()=>({Authorization:"Bearer "+readFileSync("/run/worker.jwt","utf8").trim()});
async function request(url:string,init:RequestInit={}){
  const r=await fetch(url,{...init,headers:{...auth(),...init.headers},signal:AbortSignal.timeout(90000),redirect:"error"});
  if(!r.ok) throw Error("HTTP "+r.status);
  return r;
}
const rpc=(name:string,args:object)=>request("http://rest:3000/rpc/"+name,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(args)});
const storage="http://storage:5000/object/";
const read=(hash:string)=>request(storage+"authenticated/editor-surfaces/"+hash);
async function save(blob:Blob){
  const hash=await digest(await blob.arrayBuffer());
  const res=await fetch(storage+"editor-surfaces/"+hash,{method:"POST",headers:{...auth(),"Content-Type":"application/octet-stream","Cache-Control":"max-age=0"},body:blob,signal:AbortSignal.timeout(90000),redirect:"error"});
  if(!res.ok && ![400,409].includes(res.status))throw Error("Storage "+res.status);
  // loadDisplay reads back and verifies every chunk before accepting this conversion.
  return hash;
}
async function processJob({asset,sku}:{asset:Asset;sku:string}){
  if(!/^[a-f0-9]{64}$/.test(asset.sha))throw Error("Invalid input");
  const data=await request(storage+"authenticated/artwork-originals/sha256/"+asset.sha);
  const root=await parseSurface({...asset,paths:[asset.name]},await data.arrayBuffer());
  const result=await convertSurface(root,save);
  const parts=await loadDisplay({...result,faces:result.layers.reduce((n,a)=>n+a,0),id:"",key:"",kind:"obj",category:"",parents:[],points:[],missing:0},
    new AbortController().signal,()=>{},read);
  try{return {...result,report:analyseArtwork(parts,result.layers,sku+" "+asset.name,font)}}
  finally{parts.forEach(g=>g.dispose())}
}
for(;;){
  try{
    const job=await (await rpc("take_artwork",{})).json();
    // Only report readiness after an authenticated queue poll.
    if(process.env.WINC_HEARTBEAT)writeFileSync("/tmp/poll-ok",String(Date.now()));
    if(!job){await delay(4500);continue}
    const watchdog=setTimeout(()=>process.exit(1),600000);
    try{
      const result=await processJob(job).catch(e=>{
        const network=/HTTP|Storage|fetch|timeout/i.test(e.message);
        console.warn(network?"Storage connection error":"Invalid model",String(e.message).match(/\b\d{3}\b/)?.[0]??"");
        return {failure:network?"network":"geometry"};
      });
      await rpc("finish_artwork",{ticket:job.lease,result});
      console.log("failure" in result?"Check input":"Verified");
    }finally{clearTimeout(watchdog)}
  }catch(e){console.error("Queue unavailable",String(e.message).match(/HTTP \d+/)?.[0]??"");await delay(10000)}
}
