import {supabase} from "@/integrations/supabase/client";
import type {Database} from "@/integrations/supabase/types";
import {digest,type Asset} from "./intake";
import type {analyseArtwork} from "./analysis";
import {surfaceResponse} from "../../editor/lib/surfaceAssets";

export type Release=Database["public"]["Tables"]["artwork_releases"]["Row"];
export type Entry={sku:string;fingerprint:string;asset:Asset;release?:Release;job?:Omit<Database["public"]["Tables"]["artwork_jobs"]["Row"],"report"> & {report?:ReturnType<typeof analyseArtwork>}};
export type Centre={
  list:()=>Promise<Entry[]>;
  analyse:(entry:Entry)=>Promise<void>;
  save:(blob:Blob)=>Promise<string>;
  read:typeof surfaceResponse;
  change:(rows:Release[],action:"approve"|"publish"|"withdraw",label?:string,pictures?:string[])=>Promise<void>;
};
async function save(blob:Blob){
  const hash=await digest(await blob.arrayBuffer());
  const {error}=await supabase.storage.from("editor-surfaces").upload(hash,blob,{upsert:false,contentType:"application/octet-stream",cacheControl:"0"});
  // An interrupted conversion can leave an identical immutable chunk.
  const stored=await surfaceResponse(hash,new AbortController().signal);
  if(await digest(await stored.arrayBuffer())!==hash)throw error??Error("Checksum");
  return hash;
}
export const centre:Centre={
  save,read:surfaceResponse,
  async list(){
    const rows:Entry[]=[];
    const response=await fetch("/display/index.json");
    if(!response.ok)throw Error("Catalogue");
    const legacy=new Set((await response.json() as {key:string}[]).map(m=>m.key));
    for(let start=0;;start+=100){
      const {data,error}=await supabase.from("artwork_intakes").select("sku,fingerprint,files")
        .order("created_at",{ascending:false}).order("fingerprint").range(start,start+99);
      if(error)throw error;
      if(!data.length)break;
      for(let i=0;i<data.length;i+=30){
        const items=data.slice(i,i+30);
        const releases=await supabase.from("artwork_releases").select("*").in("fingerprint",items.map(x=>x.fingerprint));
        const jobs=await supabase.from("artwork_jobs").select("fingerprint,family,edition,state,report,note").in("fingerprint",items.map(x=>x.fingerprint));
        if(jobs.error)throw jobs.error;
        if(releases.error)throw releases.error;
        for(const {sku,fingerprint,files} of items){
          const asset=(files as unknown as Asset[])[0];
          const originalKey=await digest(new TextEncoder().encode(asset.sha).buffer);
          const release=releases.data.find(r=>r.fingerprint===fingerprint);
          const job=jobs.data.find(j=>j.fingerprint===fingerprint) as Entry["job"];
          if(!job && !release && legacy.has(originalKey.slice(0,16)))continue;
          rows.push({sku,fingerprint,asset,release,job});
        }
      }
      if(data.length<100)break;
    }
    return rows;
  },
  async analyse({fingerprint}){
    const {error}=await supabase.rpc("retry_artwork",{item:fingerprint});
    if(error)throw error;
  },
  async change(rows,action,label,pictures){
    const {error}=await supabase.rpc("release_artwork",{ids:rows.map(r=>r.fingerprint),versions:rows.map(r=>r.revision),action,label,pictures});
    if(error)throw error;
  }
};
