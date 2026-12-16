import {createRoot} from "react-dom/client";
import ProcessingDesk from "../../../../src/features/admin/processing/ProcessingDesk";
import {parseObjSurfaceParts} from "../../../../src/features/editor/lib/objSurfaceParts";
import type {Adapter,Records} from "../../../../src/features/admin/processing/catalogue";
declare const samples:string[];
const items=["四孔鈕","長方金屬牌","D 形環","雞眼扣","繩扣","啪鈕","Polo 鈕","待補模型"].map((name,i)=>({
  id:String(i),name,code:["BTN-04","PLT-01","DR-02","EYE-01","CORD-01","SNAP-01","POLO-01","PEND-01"][i],
  family:["鈕扣","金屬牌","環扣","環扣","繩扣","鈕扣","鈕扣","其他"][i],
  path:samples[i]?String(i):null,scale:[12,32/1.631544,15,16,18,null,1,null][i]
}));
const key="winc-regions-demo-1";
function records():Records{return JSON.parse(localStorage.getItem(key)||"{}");}
const adapter:Adapter={
  demo:true,
  async load(item){return parseObjSurfaceParts(samples[+item.id]);},
  async save(i,rules,stage,revision){
    const rows=records();
    const old=rows[i.id]??{};
    if((old[stage]?.revision??0)!==revision) throw Error("Revision");
    const entry={path:i.path!,scale:i.scale!,revision:revision+1,rules};
    rows[i.id]={...old,[stage]:entry};
    localStorage.setItem(key,JSON.stringify(rows));
    return entry;
  }
};
createRoot(document.getElementById("root")!).render(<ProcessingDesk items={items} initial={records()} adapter={adapter}/>);
