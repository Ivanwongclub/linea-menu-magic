import {useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import {useI18n} from "@/features/i18n/I18nProvider";
import {free,codes,operations,units,validPolicy,type Policy} from "../../editor/lib/productionPolicy";
import type {StructureGroup} from "../../editor/lib/structureLayout";
import {StructureThumbnail} from "../../editor/components/StructureThumbnail";
import type {Mesh} from "three";

const field="border rounded px-2 py-2 text-sm bg-white disabled:opacity-40";
function useLabels(){
  const {language}=useI18n();
  return (en:string,tw:string,cn=tw)=>language==="en"?en:language==="zh-Hans"?cn:tw;
}
export function usePresets(){
  return useQuery({queryKey:["production-presets"],queryFn:async()=>{
    const {data,error}=await supabase.from("production_presets").select("*").order("name");
    if(error)throw error;
    return data;
  },gcTime:0});
}
export function Presets({policy}:{policy?:Policy}){
  const t=useLabels(),cache=useQueryClient(),{data}=usePresets();
  const [name,set]=useState(""),[error,fail]=useState(false);
  const kind=policy?"template":"type";
  async function save(remove?:string){
    if(remove && !confirm(t("Remove from settings? Saved product rules will remain.","從設定移除？已儲存的產品規則會保留。","从设置移除？已保存的产品规则会保留。")))return;
    const table=supabase.from("production_presets");
    const out=remove?await table.delete().eq("kind",kind).eq("name",remove):await table.insert({kind,name:name.trim(),config:policy?{...policy}:{}});
    fail(!!out.error);
    if(!out.error){set("");await cache.invalidateQueries({queryKey:["production-presets"]})}
  }
  return <div className="space-y-2 p-2">
    <div className="flex flex-wrap gap-2">
      <input className={field} maxLength={50} value={name} onChange={e=>set(e.target.value)}
        placeholder={policy?t("Template name","模板名稱","模板名称"):t("New part type","新增部件類型","新增部件类型")}/>
      <button type="button" className={field} disabled={!name.trim()||!!policy&&!validPolicy(policy)} onClick={()=>save()}>{policy?t("Save template","儲存模板","保存模板"):t("Add type","新增類型","新增类型")}</button>
    </div>
    {error&&<p role="alert">{t("Check duplicate names or permissions.","請檢查名稱是否重複或權限不足。","请检查名称是否重复或权限不足。")}</p>}
    <div className="flex flex-wrap gap-2">{data?.filter(x=>x.kind===kind).map(x=><button type="button" key={x.name} className={field} onClick={()=>save(x.name)}>{x.name} ×</button>)}</div>
  </div>
}
export function Production({preview,groups,change,marked,meshes,modelKey,busy,dirty}:{preview:(ids:number[],finish?:number)=>void;groups:StructureGroup[];change:(g:StructureGroup[])=>void;marked:number[];meshes:Mesh[];modelKey:string;busy:boolean;dirty:boolean}){
  const t=useLabels(),{data=[]}=usePresets();
  const [tab,show]=useState(""),[policy,set]=useState<Policy>(free),[status,msg]=useState("");
  const pending=groups.filter(g=>!g.partType&&!g.customType);
  const parts=pending.reduce((n,g)=>n+g.indices.length,0);
  const selected=groups.filter((_,i)=>marked.includes(i));
  const labels={colour:t("Colour","顏色","颜色"),finish:t("Finish","表面處理","表面处理"),hide:t("Hide","隱藏","隐藏"),text:t("Text","文字"),logo:t("Logo","標誌","标志")};
  function apply(){
    const next=groups.map((g,i)=>marked.includes(i)?{...g,policy:{...policy,link:policy.link.trim()}}:g);
    if(next.some(g=>g.policy?.mode==="linked"&&g.policy.link===policy.link.trim()&&policy.mode==="linked"&&JSON.stringify({...g.policy,link:policy.link.trim()})!==JSON.stringify({...policy,link:policy.link.trim()}))){
      const conflict=next.some((g,i)=>!marked.includes(i)&&g.policy?.mode==="linked"&&g.policy.link===policy.link.trim()&&
        (operations.some(k=>g.policy![k]!==policy[k])||g.policy.finishes.join()!==policy.finishes.join()));
      if(conflict){msg(t("Select all groups in this link first.","請先勾選同一聯動單位的全部組別。","请先勾选同一联动单位的全部组别。"));return}
    }
    change(next);msg(t("Applied. Save & sync to publish.","已套用，請儲存及同步。","已应用，请保存并同步。"));
  }
  const options=[["rules",t("Design rules","設計規則","设计规则")],["types",t("Part types","部件類型","部件类型")],["preview",t("Customer preview","客戶預覽","客户预览")]];
  return <fieldset disabled={busy} className="rounded border bg-stone-50 p-3 space-y-2">
    <div className="flex flex-wrap gap-2 items-center">
      <button className={field} onClick={()=>{preview([]);show(tab==="pending"?"":"pending")}}>{t("Classified","已分類","已分类")} {meshes.length-parts}/{meshes.length} · {t("Review","待覆核","待复核")} {pending.length} {t("groups","組","组")}</button>
      {options.map(([id,label])=><button key={id} data-testid={"prod-"+id} aria-pressed={tab===id} className={field+" aria-pressed:bg-teal-900 aria-pressed:text-white"} onClick={()=>{preview([]);show(tab===id?"":id);msg("")}}>{label}</button>)}
    </div>
    {tab==="pending"&&<div className="max-h-36 overflow-auto">{pending.map(g=><span key={g.name} className="inline-block p-2">{g.name} × {g.indices.length}</span>)}</div>}
    {tab==="types"&&<>
      <Presets/>
      <select className={field} value="" disabled={!marked.length} onChange={e=>change(groups.map((g,i)=>marked.includes(i)?{...g,partType:undefined,customType:e.target.value}:g))}>
        <option value="" disabled>{t("Apply type to checked groups","套用至已勾選組別","应用至已勾选组别")}</option>
        {data.filter(x=>x.kind==="type").map(x=><option key={x.name}>{x.name}</option>)}
      </select>
    </>}
    {tab==="rules"&&<div className="space-y-2 max-h-72 overflow-auto">
      <div className="flex items-center flex-wrap gap-2">
        <b>{t("Checked","已勾選","已勾选")} {marked.length}</b>
        <select className={field} data-testid="rule-template" value="" onChange={e=>{
          const v=e.target.value;
          const saved=data.find(x=>x.kind==="template"&&"saved-"+x.name===v)?.config as Policy|undefined;
          if(saved && validPolicy(saved))set(saved);
          else if(v==="metal")set({...free,mode:"linked",link:t("Metal body","金屬主體","金属主体"),hide:false});
          else if(v==="gem")set({...free,finish:false,logo:false,text:false});
          else if(v==="read" && selected[0])set(selected[0].policy??free);
          else set(free);
        }}>
          <option value="" disabled>{t("Load rules","載入規則","载入规则")}</option>
          <option value="read" disabled={!selected.length}>{t("First checked group","首個已選組別","首个已选组别")}</option>
          <option value="metal">{t("Linked metal body","聯動金屬主體","联动金属主体")}</option>
          <option value="gem">{t("Colour only","只可改色")}</option>
          <option value="free">{t("Unrestricted","自由設計","自由设计")}</option>
          {data.filter(x=>x.kind==="template").map(x=><option key={x.name} value={"saved-"+x.name}>{x.name}</option>)}
        </select>
        <select data-testid="rule-mode" className={field} value={policy.mode} onChange={e=>set({...policy,mode:e.target.value as Policy["mode"]})}>
          <option value="free">{t("Individual","逐件")}</option><option value="linked">{t("Linked","聯動","联动")}</option><option value="fixed">{t("Fixed","固定")}</option>
        </select>
        {policy.mode==="linked"&&<input data-testid="rule-link" className={field} maxLength={50} placeholder={t("Linked unit name","聯動名稱","联动名称")} value={policy.link} onChange={e=>set({...policy,link:e.target.value})}/>}
        <button className={field+" text-teal-900 font-bold"} data-testid="apply-policy" disabled={!marked.length||!validPolicy(policy)} onClick={apply}>{t("Apply to checked","套用至已選","应用至已选")}</button>
      </div>
      {policy.mode!=="fixed"&&<>
        <div className="flex flex-wrap gap-4">{operations.map(k=><label key={k}><input type="checkbox" checked={policy[k]} onChange={()=>set({...policy,[k]:!policy[k]})}/> {labels[k]}</label>)}</div>
        {policy.finish&&<div className="flex flex-wrap gap-1">{codes.map(c=><button key={c} aria-pressed={policy.finishes.includes(c)} className={field+" aria-pressed:bg-teal-900 aria-pressed:text-white"} onClick={()=>set({...policy,finishes:policy.finishes.includes(c)?policy.finishes.filter(x=>x!==c):[...policy.finishes,c].sort()})}>{c}</button>)}</div>}
      </>}
      <p role="status">{status}</p><Presets policy={policy}/>
    </div>}
    {tab==="preview"&&<div className="max-h-52 overflow-auto">
      {!dirty?<a className="underline" href={"/designer-studio/editor/new?artwork="+modelKey} target="_blank" rel="noreferrer">{t("Open published editor","開啟已發布設計器","打开已发布设计器")} ↗</a>:t("Draft · try finishes below","草稿 · 點選編號試看效果","草稿 · 点击编号试看效果")}
      {units(groups).map((g,i)=><div className="flex gap-2 items-center border-t py-1" key={i}><StructureThumbnail meshes={meshes} indices={g.indices}/><button className={field} onClick={()=>preview(g.indices)}>{g.name}</button> × {g.indices.length} · {g.policy?.mode==="fixed"?t("Fixed","固定"):operations.filter(k=>(g.policy??free)[k]).map(k=>labels[k]).join(" / ")} {g.policy?.mode!=="fixed"&&(g.policy??free).finish&&(g.policy??free).finishes.map(code=><button key={code} className={field} onClick={()=>preview(g.indices,Number(code)-1)}>{code}</button>)}</div>)}
    </div>}
  </fieldset>
}
