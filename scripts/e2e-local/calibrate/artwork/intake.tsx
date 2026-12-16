import {createRoot} from "react-dom/client";
import IntakeDesk from "../../../../src/features/admin/artwork/IntakeDesk";
import type {UploadTarget} from "../../../../src/features/admin/artwork/intake";

declare const models:string[];
const seen=new Set<string>();
const target:UploadTarget={
  async exists(hash){return seen.has(hash);},
  async put(){await new Promise(resolve=>setTimeout(resolve,550));},
  async finish(m){seen.add(m.fingerprint);}
};
const codes=["BTN-04","PLT-01","EYE-01","DR-02"];
const sample=()=>[
  ...models.map((model,i)=>new File([model],codes[i]+".obj")),
  new File(["mtllib missing.mtl\n"+models[1]],"REVIEW-05.obj")
];
createRoot(document.getElementById("root")!).render(<IntakeDesk sample={sample} target={target}
  products={codes.map(id=>({id,item_code:id}))}/>);
