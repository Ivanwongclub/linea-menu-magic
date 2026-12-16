import PrivateCatalogue from "./PrivateCatalogue";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { AdminProductRow } from "../hooks/useAdminProducts";
import { digest, type UploadTarget } from "./intake";
import IntakeDesk from "./IntakeDesk";

const vault=supabase.storage.from("artwork-originals");
const target:UploadTarget={
  async exists(fingerprint){
    const {data,error}=await supabase.from("artwork_intakes").select("fingerprint").eq("fingerprint",fingerprint).maybeSingle();
    if(error)throw error;
    return !!data;
  },
  async put(file,asset){
    const key="sha256/"+asset.sha;
    const {data,error}=await vault.list("sha256",{search:asset.sha,limit:1});
    if(error)throw error;
    if(!data.some(o=>o.name===asset.sha)){
      const result=await vault.upload(key,file,{contentType:"application/octet-stream",upsert:false});
      if(result.error)throw result.error;
    }
    const stored=await vault.download(key);
    if(stored.error)throw stored.error;
    if(await digest(await stored.data.arrayBuffer())!==asset.sha)throw Error("SHA-256 mismatch");
  },
  async finish({fingerprint,sku,productId,files}){
    const {error}=await supabase.from("artwork_intakes").insert({fingerprint,sku,product_id:productId,files});
    if(error)throw error;
  }
};
export default function IntakeAdmin({products,close,en}:{products:AdminProductRow[];close:()=>void;en:boolean}){
  const access=useQuery({queryKey:["artwork_access"],queryFn:async()=>{
    const {data,error}=await supabase.rpc("artwork_access");
    if(error)throw error;
    return data;
  },retry:false,gcTime:0});
  return <>
    {access.data===true&&<div className="intake"><PrivateCatalogue en={en}/></div>}
    <IntakeDesk products={products} close={close} en={en} target={access.data===true?target:undefined}/>
  </>;
}
