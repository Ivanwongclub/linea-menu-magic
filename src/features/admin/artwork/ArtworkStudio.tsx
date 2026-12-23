import { useArtworkText } from "@/features/admin/artwork/useArtworkText";
import { useEffect,useRef,useState } from "react";
import { finishNames } from "../../editor/lib/materials/approvedPreview";
import Catalogue,{type Card} from "./Catalogue";
import {digest} from "./intake";
import {catalogue} from "../../editor/lib/displayGeometry";
import ModelView from "./ModelView";

export type Review={sha:string;category:string;subtype:string;finish:string;revision:number;product_id:string|null};
export type ProductFields={name:string;code:string;categoryId:string};
export type Source={
  load:(sha:string)=>Promise<ArrayBuffer>;
  save:(review:Review,product?:ProductFields)=>Promise<Review>;
  categories:{id:string;name:string}[];
  models:Map<string,string|null>;
  demo?:boolean;
};

export default function ArtworkStudio({cards,initial,source,en}:{
  cards:Card[];initial:Review[];source:Source;en:boolean
}){
  const t = useArtworkText(en);
  const [reviews,setReviews]=useState(()=>new Map(initial.map(r=>[r.sha,r])));
  const [selected,select]=useState<Card|null>(null);
  const [edit,setEdit]=useState<Review|null>(null);
  const [product,setProduct]=useState<ProductFields|null>(null);
  const [notice,say]=useState("");
  const [busy,setBusy]=useState(false);
  const [ready,setReady]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const groups=Array.from(new Set(cards.map(c=>c.category)));
  const visible=cards.map(c=>{
    const review=reviews.get(c.sha);
    return review?{...c,category:review.category,subtype:review.subtype}:c;
  });
  const available=(c:Card)=>source.models.has(c.sha);
  const [display,setDisplay]=useState("");
  useEffect(()=>{
    if(!selected||source.demo)return;
    const controller=new AbortController();
    Promise.all([catalogue(controller.signal),digest(new TextEncoder().encode(selected.sha).buffer)])
      .then(([models,key])=>{
        if(!controller.signal.aborted)setDisplay(models.find(m=>m.key===key.slice(0,16))?.id||"");
      }).catch(()=>{});
    return ()=>controller.abort();
  },[selected,source.demo]);
  function open(c:Card){
    setDisplay("");
    setReady(false);say("");select(c);setProduct(null);
    setEdit(reviews.get(c.sha)??{sha:c.sha,category:c.category,subtype:c.subtype,
      finish:finishNames[0],revision:0,product_id:null});
  }
  useEffect(()=>{if(selected)dialog.current?.showModal();},[selected]);
  function close(){
    if(busy)return;
    dialog.current?.close();select(null);setEdit(null);
  }
  async function save(create:boolean){
    if(!edit||busy||!edit.subtype.trim()||(create&&(!ready||!product)))return;
    setBusy(true);say("");
    try{
      const result=await source.save(edit,create?product!:undefined);
      setReviews(old=>new Map(old).set(result.sha,result));
      setEdit(result);setProduct(null);
      say(create?t("已建立非公開草稿","Private draft created", "已建立非公开草稿"):t("分類及表面處理已儲存","Classification and finish saved", "分类及表面处理已储存"));
    }catch(e){
      say((e as {code?:string})?.code==="23505"?t("貨號或紀錄重複，請核對並重新載入。","Duplicate SKU or review. Check and reload.", "货号或纪录重复，请核对并重新载入。"):t("未儲存，請重新載入 3D 素材庫並核對權限。","Not saved. Reload the 3D Artwork Library and check access.", "未储存，请重新载入 3D 素材库并核对权限。"));
    }finally{setBusy(false);}
  }
  const linked=edit?.product_id||source.models.get(edit?.sha??"");
  return <>
    <Catalogue cards={visible} en={en} action={card=>
      <button className="aw-open" onClick={()=>open(card)}>
        {available(card)?t("3D 預覽及產品","3D & product", "3D 预览及产品"):t("未入庫 · 修改分類","Not in vault · Edit category", "未入库 · 修改分类")} ↗
      </button>}/>
    <dialog className="aw-dialog" ref={dialog} onCancel={e=>{e.preventDefault();close();}}>
      {selected&&edit&&<>
        <header><div><small>{source.demo?"OFFLINE DEMO":"PRIVATE"}　 /　{selected.factory}</small>
          <h2>{selected.paths[0].split("/").pop()}</h2></div>
          <button disabled={busy} onClick={close}>{t("關閉","Close", "关闭")} ×</button></header>
        <div className="aw-layout">
          <div>
            {available(selected)?<ModelView card={selected} load={source.load} finish={edit.finish} en={en} onReady={setReady}/>:
              <div className="aw-still">{selected.images.map((src,i)=><img key={i} src={"data:image/jpeg;base64,"+src} alt={selected.subtype}/>)}</div>}
            {display&&<a className="aw-open" target="_blank" rel="noopener noreferrer" href={"/designer-studio/editor/new?artwork="+display}>
              {t("客戶端 3D 圖層","Open customer 3D layers", "客户端 3D 图层")} ↗</a>}
            <p>{available(selected)?t("拖動旋轉 · 滾輪縮放 · 外觀預覽，非生產尺寸","Drag to rotate · Scroll to zoom · Preview scale only", "拖动旋转 · 滚轮缩放 · 外观预览，非生产尺寸"):
              t("未有核實原檔，只可修改分類。","No verified original. Classification only.", "未有核实原档，只可修改分类。")}</p>
            <p>{[selected.status,...selected.issues].join(" · ")}</p>
          </div>
          <fieldset disabled={busy}>
            {available(selected)&&<label>{t("表面處理","Finish", "表面处理")}
              <select value={edit.finish} onChange={e=>{say("");setEdit({...edit,finish:e.target.value});}}>
                {finishNames.map((name,i)=><option key={name} value={name}>{String(i+1).padStart(2,"0")}　{name.slice(5).replace(/-/g," ")}</option>)}
              </select></label>}
            <label>{t("素材分類","Artwork category", "素材分类")}
              <select value={edit.category} onChange={e=>{say("");setEdit({...edit,category:e.target.value});}}>
                {groups.map(g=><option key={g}>{g}</option>)}
              </select></label>
            <label>{t("款式","Style")}<input maxLength={120} value={edit.subtype} onChange={e=>{say("");setEdit({...edit,subtype:e.target.value});}}/></label>
            <button disabled={!edit.subtype.trim()} onClick={()=>save(false)}>{t("儲存私人設定","Save private settings", "储存私人设定")}</button>
            {linked?(source.demo?<strong>{t("示範草稿","Demo draft", "示范草稿")} · {linked}</strong>:<a className="aw-primary" href={"/admin/products/"+linked}>{t("開啟產品","Open product", "开启产品")} ↗</a>):
             available(selected)&&(!product?
              <button className="aw-primary" disabled={!ready} onClick={()=>{say("");setProduct({name:"",code:selected.paths[0].split("/").pop()!.replace(/\.[^.]+$/,""),categoryId:""});}}>{t("新增產品","New product", "新增产品")}</button>:
              <form onSubmit={e=>{e.preventDefault();void save(true);}}>
                <label>{t("產品英文名稱","Product name (English)", "产品英文名称")}<input required maxLength={160} value={product.name} onChange={e=>setProduct({...product,name:e.target.value})}/></label>
                <label>SKU<input required maxLength={120} value={product.code} onChange={e=>setProduct({...product,code:e.target.value})}/></label>
                <label>{t("產品分類","Product category", "产品分类")}<select required value={product.categoryId} onChange={e=>setProduct({...product,categoryId:e.target.value})}>
                  <option value="">{t("請選擇","Choose category", "请选择")}</option>
                  {source.categories.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}
                </select></label>
                <button className="aw-primary" disabled={!ready||!product.name.trim()||!product.code.trim()||!product.categoryId}>{t("建立非公開草稿","Create private draft", "建立非公开草稿")}</button>
              </form>)}
            <p role="status">{busy?"…":notice}</p>
            <p>{source.demo?t("離線示範，只保留至重新整理。","Offline demo. Changes reset on refresh.", "离线示范，只保留至重新整理。"):t("3D 素材庫的原檔、工廠資料及預覽設定僅限獲授權的同事查看。","Only authorised staff can view originals, supplier details and preview settings in the 3D Artwork Library.", "3D 素材库的原档、工厂资料及预览设定仅限获授权的同事查看。")}</p>
          </fieldset>
        </div>
      </>}
    </dialog>
  </>;
}
