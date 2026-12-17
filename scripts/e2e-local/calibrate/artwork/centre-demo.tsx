import {createRoot} from "react-dom/client";
import {useEffect,useState} from "react";
import {Mesh} from "three";
import {OBJExporter} from "three/examples/jsm/exporters/OBJExporter.js";
import IntakeDesk from "../../../../src/features/admin/artwork/IntakeDesk";
import ReleaseCentre from "../../../../src/features/admin/artwork/ReleaseCentre";
import {digest, type UploadTarget} from "../../../../src/features/admin/artwork/intake";
import type {Centre,Entry} from "../../../../src/features/admin/artwork/releases";
import {convertSurface,parseSurface} from "../../../../src/features/admin/artwork/conversion";
import {examples,exampleGeometry} from "../../../../src/features/editor/lib/artworkExamples";

const entries:Entry[]=[];
const blobs=new Map<string,Blob>();
const api:Centre={
  async list(){return structuredClone(entries)},
  async save(blob){const hash=await digest(await blob.arrayBuffer()); blobs.set(hash,blob);return hash},
  async read(hash){return new Response(blobs.get(hash))},
  async analyse(e){
    const item=entries.find(x=>x.fingerprint===e.fingerprint)!;
    const root=await parseSurface({...e.asset,paths:[e.asset.name]},await blobs.get(e.asset.sha)!.arrayBuffer());
    item.release={...await convertSurface(root,api.save),serial_no:entries.indexOf(item)+1,model_key:e.asset.sha.slice(0,16),
      fingerprint:e.fingerprint,category:"其他 Other",cards:[],stage:"review",revision:1,changed_at:"",changed_by:""};
  },
  async change(rows,action,label,pictures){
    for(const r of rows){
      const saved=entries.find(x=>x.fingerprint===r.fingerprint)!.release!;
      saved.stage=action==="approve"?"approved":action==="publish"?"live":"review";
      if(label&&pictures){saved.category=label;saved.cards=pictures}
    }
  }
};
const sample=()=>examples.map(m=>new File([new OBJExporter().parse(new Mesh(exampleGeometry(m)!))],m.id+".obj"));
function Demo(){
  const [refresh,update]=useState(0);
  const target:UploadTarget={
    async exists(id){return entries.some(e=>e.fingerprint===id)},
    async put(file,asset){blobs.set(asset.sha,file)},
    async finish(m){
      const e={sku:m.sku,asset:m.files[0],fingerprint:m.fingerprint};
      entries.push(e);await api.analyse(e);update(n=>n+1);
    }
  };
  useEffect(()=>{void (async()=>{
    for(const file of sample()){
      const sha=await api.save(file);
      await target.finish({sku:file.name.split(".")[0],fingerprint:sha,files:[{sha,name:file.name,bytes:file.size}],productId:null});
    }
  })()},[]);
  return <>{location.hash!=="#before"&&<ReleaseCentre demo api={api} refresh={refresh} en={false}/>}
    <IntakeDesk sample={sample} target={target} products={[]}/></>;
}
createRoot(document.getElementById("root")!).render(<Demo/>);
