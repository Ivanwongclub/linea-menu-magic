import {useCallback,useEffect,useRef,useState} from "react";
import {useEditorStore} from "../store/useEditorStore";
import {isLogoLayer,isTextLayer,type Layer} from "../lib/recipe";
import {missingGlyphs,pairAtSize,pairSizes,splitPair,type Pair} from "../lib/jointLayout";
import {previewRules,type Rules} from "../lib/processingRules";
import type {LayoutFace} from "../lib/layoutFaces";

type Context=NonNullable<ReturnType<typeof useEditorStore.getState>["layoutFonts"]>;
type Offer={size:number;pair:Pair;layers:Layer[];context:Context};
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
  if(visible.length!==2)return <p className="text-xs">{t("聯合排版請只顯示一組文字與 Logo。","Keep one text and one logo visible to pair.")}</p>;
  const font=context.fonts[text.content.font.key];
  const ok=font&&text.content.value.trim()&&!missingGlyphs(font,text.content.value).length;
  const search=async()=>{
    if(busy){version.current++;wait(false);say("");return}
    if(!ok)return;
    const ticket=++version.current;
    const target=<T extends Layer>(l:T)=>l.id===active?{...l,placement:{...l.placement,targetPart:choice}}:l;
    const word=target(text),mark=target(logo);
    const settings=rules??previewRules;
    wait(true);show(undefined);
    try{
      for(const size of pairSizes(extent)){
        say(t("試排","Testing")+" · "+size+" mm");
        await new Promise(resolve=>setTimeout(resolve,20));
        if(version.current!==ticket)return;
        const pair=pairAtSize(context.getMap("front"),settings,word,mark,font,extent,size)
          ??(size===extent?splitPair(context.getMap,settings,word,mark,font):null);
        if(pair){show({size,pair,layers,context});say("");return}
      }
      say(t("未找到安全組合，請改選部件或調整圖文。","No safe pair found. Try another part or adjust the artwork."));
    }catch{say(t("試排未完成，請重試。","Search failed. Retry."))}
    finally{if(ticket===version.current)wait(false)}
  };
  const face=offer?.pair.text.placement.face??"front";
  const apply=()=>{
    const store=useEditorStore.getState();
    if(!offer||offer.layers!==store.recipe.layers||offer.context!==store.layoutFonts)return;
    if(offer.size!==extent){
      store.setSizeVariantId(String(offer.size),offer.size/extent);
      return;
    }
    if(!store.faceCheck?.(offer.pair.text)||!store.faceCheck(offer.pair.logo)){
      show(undefined);say(t("請按目前模型重新試排。","Retry on the current model."));return;
    }
    store.applyPair(offer.pair);front(face);
  };
  return <section className="mb-2 rounded-lg bg-teal-50 p-2 text-xs text-teal-950">
    <button type="button" className="w-full rounded-md bg-teal-900 px-2 py-2 text-white disabled:opacity-50"
      disabled={!ok&&!busy} data-testid="joint-layout" onClick={search}>{busy?t("停止","Stop"):t("文字 + Logo 聯合排版","Pair text + logo")}</button>
    <div role="status">{notice}</div>
    {offer&&<div className="mt-2 space-y-1">
      <strong>{face==="back"?t("背面文字","Back text"):face==="left"?t("左側文字","Left text"):face==="right"?t("右側文字","Right text"):t("正面文字","Front text")} · {t("正面 Logo","Front logo")}</strong>
      <p>{t("字高","Type")} {offer.pair.text.style.text_size_mm.toFixed(2)} mm · Logo {offer.pair.logo.content.width_mm.toFixed(2)} mm</p>
      {offer.size!==extent&&<p>{t("放大後請重新試排，再確認套用。","Run again after resizing to confirm.")}</p>}
      <button type="button" data-testid="apply-pair" className="w-full rounded border border-teal-700 p-2" onClick={apply}>
        {offer.size===extent?t("套用兩層","Apply both"):t("試用尺寸","Try size")+" "+offer.size+" mm"}
      </button>
    </div>}
  </section>;
}
