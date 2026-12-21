import {useCallback,useEffect,useRef,useState} from "react";
import {useEditorStore} from "../store/useEditorStore";
import {isLogoLayer,isTextLayer,type Layer} from "../lib/recipe";
import {arrange} from "../lib/multiLayout";
import {missingGlyphs,pairSizes} from "../lib/jointLayout";
import {previewRules,type Rules} from "../lib/processingRules";
import type {LayoutFace} from "../lib/layoutFaces";

type Context=NonNullable<ReturnType<typeof useEditorStore.getState>["layoutFonts"]>;
type Offer={size:number;pair:Layer[];layers:Layer[];context:Context};
export default function JointLayout({layers,context,extent,rules,front,en,active,choice}:{
  layers:Layer[];context:Context;extent:number;rules?:Rules|null;front:(f:LayoutFace)=>void;
  en:boolean;active:string;choice?:number;
}){
  const [offer,show]=useState<Offer>();
  const [notice,say]=useState("");
  const [busy,wait]=useState(false);
  const version=useRef(0);
  const cancel=useCallback(()=>{version.current++},[]);
  useEffect(()=>{
    show(undefined);say("");wait(false);
    return cancel;
  },[layers,context,extent,rules,active,choice,cancel]);
  const visible=layers.filter(l=>l.visible);
  const text=visible.find(isTextLayer),logo=visible.find(isLogoLayer);
  if(!text||!logo)return null;
  const t=(zh:string,english:string)=>en?english:zh;
  const ok=visible.filter(isTextLayer).every(l=>{
    const font=context.fonts[l.content.font.key];
    return font&&l.content.value.trim()&&!missingGlyphs(font,l.content.value).length;
  });
  const search=async()=>{
    if(busy){version.current++;wait(false);say("");return}
    if(!ok)return;
    const ticket=++version.current;
    const target=<T extends Layer>(l:T)=>l.id===active?{...l,placement:{...l.placement,targetPart:choice}}:l;
    const group=visible.map(target);
    const settings=rules??previewRules;
    wait(true);show(undefined);
    try{
      for(const size of pairSizes(extent)){
        say(t("試排","Testing")+" · "+size+" mm");
        await new Promise(resolve=>setTimeout(resolve,20));
        if(version.current!==ticket)return;
        const pair=arrange(context.getMap,settings,group,context.fonts,extent,size);
        if(pair){show({size,pair,layers,context});say("");return}
      }
      say(t("未找到安全組合，請改選部件或調整圖文。","No safe pair found. Try another part or adjust the artwork."));
    }catch{say(t("試排未完成，請重試。","Search failed. Retry."))}
    finally{if(ticket===version.current)wait(false)}
  };
  const face=offer?.pair.find(l=>l.id===active)?.placement.face??"front";
  const labels:Partial<Record<LayoutFace,string>>={front:t("正面","Front"),back:t("背面","Back"),left:t("左側","Left"),right:t("右側","Right"),top:t("頂面","Top"),bottom:t("底面","Bottom")};
  const apply=()=>{
    const store=useEditorStore.getState();
    if(!offer||offer.layers!==store.recipe.layers||offer.context!==store.layoutFonts)return;
    if(offer.size!==extent){
      store.setSizeVariantId(String(offer.size),offer.size/extent);
      return;
    }
    if(!offer.pair.every(l=>store.faceCheck?.(l))){
      show(undefined);say(t("請按目前模型重新試排。","Retry on the current model."));return;
    }
    store.applyLayout(offer.pair);front(face);
  };
  return <section className="mb-2 rounded-lg bg-teal-50 p-2 text-xs text-teal-950">
    <button type="button" className="w-full rounded-md bg-teal-900 px-2 py-2 text-white disabled:opacity-50"
      disabled={!ok&&!busy} data-testid="joint-layout" onClick={search}>{busy?t("停止","Stop"):t("聯合排版","Arrange text + logo")+" · "+visible.length}</button>
    <div role="status">{notice}</div>
    {offer&&<div className="mt-2 space-y-1">
      {offer.pair.map(l=><button type="button" key={l.id} onClick={()=>front(l.placement.face??"front")} className="flex w-full justify-between gap-1 rounded border bg-white p-1">
        <span className="truncate">{visible.findIndex(v=>v.id===l.id)+1} · {l.kind==="text"?l.content.value:"Logo"} · {(l.kind==="text"?l.style.text_size_mm:l.content.width_mm).toFixed(2)} mm</span>
        <strong className="shrink-0">{labels[l.placement.face??"front"]} ↗</strong>
      </button>)}
      {offer.size!==extent&&<p>{t("放大後請重新試排，再確認套用。","Run again after resizing to confirm.")}</p>}
      <button type="button" data-testid="apply-pair" className="w-full rounded border border-teal-700 p-2" onClick={apply}>
        {offer.size===extent?t("套用所有可見圖層","Apply layout"):t("試用尺寸","Try size")+" "+offer.size+" mm"}
      </button>
    </div>}
  </section>;
}
