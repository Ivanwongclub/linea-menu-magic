import { materialLibraries, rewriteMaterialTextures } from "../../editor/lib/modelMaterials.ts";
import { parseObjSurfaceParts } from "../../editor/lib/objSurfaceParts.ts";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";

export const LIMIT = 100 * 1024 * 1024;
export type Asset = { folder?:string; name:string; bytes:number; sha:string };
export type Manifest = { sku:string; productId:string|null; files:Asset[]; fingerprint:string };
export interface UploadTarget {
  exists:(hash:string)=>Promise<boolean>;
  put:(file:File,asset:Asset)=>Promise<void>;
  finish:(manifest:Manifest)=>Promise<void>;
}
export type Job = { model:File; sku:string; folder:string; files:Map<string,File>; conflict:boolean };
const path = (f:File) => (f.webkitRelativePath || f.name).split("\\").join("/");
const dir = (p:string) => p.slice(0,p.lastIndexOf("/")+1);
export function inventory(files:File[]) {
  const byPath = new Map<string,File>();
  const dup = new Set<string>();
  for(const f of files) {
    if(byPath.has(path(f))) dup.add(path(f));
    byPath.set(path(f),f);
  }
  const jobs:Job[]=[];
  for(const [key,model] of byPath) {
    if(!/\.(obj|glb|stl)$/i.test(key))continue;
    const folder=dir(key);
    jobs.push({model,folder,files:byPath,sku:model.name.replace(/\.[^.]+$/,"").trim(),conflict:[...dup].some(p=>p.startsWith(folder))});
  }
  return jobs;
}
export async function digest(data:ArrayBuffer) {
  const bytes = await crypto.subtle.digest("SHA-256",data);
  return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,"0")).join("");
}
function checkSize(f:File) {
  if(!f.size || f.size>LIMIT) throw Error("0 B / > 100 MiB · "+f.name);
}
function verifyGlb(data:ArrayBuffer) {
  if(data.byteLength<20)throw Error("GLB");
  const view=new DataView(data);
  const u=(n:number)=>view.getUint32(n,true);
  if(u(0)!==0x46546c67 || u(4)!==2 || u(8)!==data.byteLength || u(16)!==0x4e4f534a)throw Error("GLB");
  const end=20+u(12);
  const json=JSON.parse(new TextDecoder().decode(data.slice(20,end)));
  if(!json.meshes?.length || end+8>data.byteLength || u(end+4)!==0x004e4942 || end+8+u(end)>data.byteLength ||
    [...json.images??[],...json.buffers??[]].some(entry=>entry.uri&&!entry.uri.startsWith("data:")))throw Error("GLB · embedded assets required");
}
export async function inspect(job:Job, sku:string, productId:string|null) {
  if(job.conflict || !sku.trim() || sku.length>120)throw Error("SKU / duplicate path");
  const {model,folder,files}=job;
  const chosen=new Map([[model.name,model]]);
  const add=(base:string,raw:string,ext:RegExp)=>{
    const relative=raw.split("\\").join("/").replace(/^\.\//,"");
    const name=base+relative;
    if(!ext.test(name)|| /(^|\/)\.\.?\/|:|^\//.test(name))throw Error("Path · "+name);
    const f=files.get(folder+name);
    if(!f)throw Error("Missing · "+name);
    checkSize(f); chosen.set(name,f);
    return f;
  };
  checkSize(model);
  if(/\.obj$/i.test(model.name)){
    const text=await model.text();
    const root=parseObjSurfaceParts(text);
    for(const child of root.children) {
      const mesh=child as import("three").Mesh;
      mesh.geometry.dispose();
      [mesh.material].flat().forEach(m=>m.dispose());
      if(!mesh.geometry.attributes.position.array.every(Number.isFinite))throw Error("OBJ · coordinates");
    }
    for(const ref of materialLibraries(text,[...files.keys()])){
      const mtl=add("",ref,/\.mtl$/i);
      const base=dir(path(mtl).slice(folder.length));
      rewriteMaterialTextures(await mtl.text(),name=>{
        add(base,name,/\.(png|jpe?g|webp|bmp|tga|tiff?)$/i);
        return name;
      });
    }
  }else if(/\.stl$/i.test(model.name)){
    const geometry=new STLLoader().parse(await model.arrayBuffer());
    geometry.dispose();
    const pos=geometry.attributes.position;
    if(!pos||pos.count<3||!pos.array.every(Number.isFinite))throw Error("STL");
  }else verifyGlb(await model.arrayBuffer());
  const assets:Asset[]=[];
  for(const [name,file] of chosen) assets.push({...(file===model&&folder?{folder:folder.split("/").filter(Boolean).at(-1)}:{}),name,bytes:file.size,sha:await digest(await file.arrayBuffer())});
  const fingerprint=await digest(new TextEncoder().encode(JSON.stringify([sku.trim(),productId,assets])).buffer);
  return {manifest:{sku:sku.trim(),productId,files:assets,fingerprint},chosen};
}

export async function transfer(target:UploadTarget,bundle:Awaited<ReturnType<typeof inspect>>,progress:(bytes:number)=>void,paused:()=>boolean) {
  const {manifest,chosen}=bundle;
  let done=0;
  if(await target.exists(manifest.fingerprint)) return "duplicate";
  for(const asset of manifest.files){
    if(paused())return "paused";
    await target.put(chosen.get(asset.name)!,asset);
    progress(done+=asset.bytes);
  }
  await target.finish(manifest);
  return "done";
}
