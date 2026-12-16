import {createRoot} from "react-dom/client";
import {useState} from "react";
import {MemoryRouter} from "react-router-dom";
import {ArtworkEditor} from "../../../../src/features/editor/pages/ArtworkEditor";
import {examples,exampleGeometry} from "../../../../src/features/editor/lib/artworkExamples";
import {displayFace} from "../../../../src/features/editor/lib/artworkPlacement";
import {rulesSchema} from "../../../../src/features/editor/lib/processingRules";
import ProcessingDesk from "../../../../src/features/admin/processing/ProcessingDesk";
import type {Records,Adapter} from "../../../../src/features/admin/processing/catalogue";

const rows:Records={};
const items=examples.map(m=>({id:m.id,code:m.id,name:m.category,path:m.key,scale:1,family:"示範",artwork:true}));
const adapter:Adapter={
  demo:true,
  async analyse(item){
    const m=examples.find(m=>m.id===item.id)!;
    const g=exampleGeometry(m)!;
    try{return {map:displayFace([g],m.layers),extent:24,fixture:null};}
    finally{g.dispose();}
  },
  async save(item,rules,stage,revision){
    const checked=rulesSchema.parse(rules);
    const current=rows[item.id]??{};
    if((current[stage]?.revision??0)!==revision)throw Error("stale");
    const result={path:item.path!,scale:1,revision:revision+1,rules:checked};
    rows[item.id]={...current,[stage]:result};
    return result;
  }
};
function Demo(){
  const [admin,set]=useState(false);
  const samples=Object.fromEntries(Object.entries(rows).flatMap(([id,row])=>row.live?[[id,row.live.rules]]:[]));
  return <MemoryRouter initialEntries={["/designer-studio/editor/new?artwork=button"]}>
    <div className="switch"><button aria-pressed={!admin} onClick={()=>set(false)}>客戶端 3D Editor</button>
      <button aria-pressed={admin} onClick={()=>set(true)}>CMS 加工區</button>
      <span>離線示範 · 模擬尺寸 · 刷新即重設</span></div>
    {admin?<ProcessingDesk initial={{...rows}} adapter={adapter} items={items}/>:<ArtworkEditor samples={samples}/>}
  </MemoryRouter>;
}
createRoot(document.getElementById("root")!).render(<Demo/>);
