import { CatalogueImage } from "@/features/images/CatalogueImage";
import {useEffect,useRef,useState} from "react";
import {cardHash,surfaceResponse} from "../lib/surfaceAssets";

export function SurfaceImage({id,code,className}:{id:string;code:string;className?:string}){
  const ref=useRef<HTMLImageElement>(null);
  const [src,set]=useState("");
  const hash=cardHash(id,code);
  useEffect(()=>{
    set("");
    if(!hash)return;
    const controller=new AbortController();
    let url="";
    const observer=new IntersectionObserver(entries=>{
      if(!entries.some(e=>e.isIntersecting))return;
      observer.disconnect();
      surfaceResponse(hash,controller.signal).then(r=>r.blob()).then(blob=>{
        if(!controller.signal.aborted)set(url=URL.createObjectURL(blob));
      }).catch(()=>{});
    });
    observer.observe(ref.current!);
    return ()=>{controller.abort();observer.disconnect();URL.revokeObjectURL(url);};
  },[hash]);
  if (/^\d{3}$/.test(id) && !hash) return <CatalogueImage loading="lazy" alt="" className={className} src={'/artwork-cards/'+id+'-'+code+'.webp?v=g'} />;
  return <img ref={ref} loading="lazy" alt="" className={className} src={src || '/finish-previews/'+code+'.webp?v=g'} />;
}
