import {useCallback,useEffect,useRef,useState} from "react";
import {useEditorStore} from "../store/useEditorStore";
import {LayoutDesk} from "./LayoutDesk";
import type {LogoSource} from "../hooks/useLogoAssets";
import {isTextLayer,type Layer} from "../lib/recipe";
import {arrange} from "../lib/multiLayout";
import {missingGlyphs,pairSizes} from "../lib/jointLayout";
import {previewRules,type Rules} from "../lib/processingRules";
import type {LayoutFace} from "../lib/layoutFaces";

type Context=NonNullable<ReturnType<typeof useEditorStore.getState>["layoutFonts"]>;
type Offer={size:number;pair:Layer[];layers:Layer[];context:Context};
export default function JointLayout({layers,context,extent,rules,front,en,active,choice,logoSources,hasOverview}:{
  layers:Layer[];context:Context;extent:number;rules?:Rules|null;front:(f:LayoutFace)=>void;
  en:boolean;active:string;choice?:number;hasOverview?:boolean;logoSources?:Record<string,LogoSource>;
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
  if(!visible.length)return null;
  const t=(zh:string,english:string)=>en?english:zh;
  const ok=visible.filter(isTextLayer).every(l=>{
    const font=context.fonts[l.content.font.key];
    return font&&l.content.value.trim()&&!missingGlyphs(font,l.content.value).length;
  });
  const search=async(onlyGroup?:string)=>{
    if(busy){version.current++;wait(false);say("");return}
    if(!ok)return;
    const ticket=++version.current;
    const target=<T extends Layer>(l:T)=>l.id===active&&!l.layoutGroup?.pinned&&(!onlyGroup||l.layoutGroup?.id===onlyGroup)?{...l,placement:{...l.placement,targetPart:choice}}:l;
    const group=visible.map(target);
    const settings=rules??previewRules;
    wait(true);show(undefined);
    try{
      for(const size of (onlyGroup||visible.some(l=>l.layoutGroup?.pinned)?[extent]:pairSizes(extent))){
        say(t("試排","Testing")+" · "+size+" mm");
        await new Promise(resolve=>setTimeout(resolve,20));
        if(version.current!==ticket)return;
        const pair=arrange(context.getMap,settings,group,context.fonts,extent,size,onlyGroup);
        if(pair){show({size,pair,layers,context});say("");return}
      }
      say(t("未找到安全組合，請改選部件或調整圖文。","No safe pair found. Try another part or adjust the artwork."));
    }catch{say(t("試排未完成，請重試。","Search failed. Retry."))}
    finally{if(ticket===version.current)wait(false)}
  };
  const face=offer?.pair.find(l=>l.id===active)?.placement.face??offer?.pair[0]?.placement.face??"front";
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
    store.applyLayout(offer.pair);
    const updated=useEditorStore.getState();
    if(updated.recipe.layers===offer.layers){
      show(undefined);say(t("請重新檢查圖層及加工權限。","Check layers and permissions again."));return;
    }
    // An invalid layer can open the guide without an explicit selection.
    // Keep the designer on that layer when the placement warning clears.
    if(updated.selection?.kind!=="layer")updated.select({kind:"layer",id:active});
    front(face);
  };
  return <section className="mb-2 rounded-lg bg-teal-50 p-2 text-xs text-teal-950">
    <LayoutDesk hasOverview={hasOverview} layers={layers} context={context} active={active} rules={rules??previewRules} extent={extent}
      en={en} front={front} ratio={(offer?.size??extent)/extent} logoSources={logoSources}
      preview={offer?.pair} arrangeGroup={id=>void search(id)}/>
    {visible.length>1&&<button type="button" className="w-full rounded-md bg-teal-900 px-2 py-2 text-white disabled:opacity-50"
      disabled={!busy&&(!ok||visible.every(l=>l.layoutGroup?.pinned))} data-testid="joint-layout" onClick={()=>void search()}>{busy?t("停止","Stop"):t("聯合排版","Arrange layers")+" · "+visible.length}</button>}
    <div role="status">{notice}</div>
    {offer&&<div className="mt-2 space-y-1">
      {offer.size!==extent&&<p>{t("放大後請重新試排，再確認套用。","Run again after resizing to confirm.")}</p>}
      <button type="button" data-testid="apply-pair" className="w-full rounded border border-teal-700 p-2" onClick={apply}>
        {offer.size===extent?t("套用所有可見圖層","Apply layout"):t("試用尺寸","Try size")+" "+offer.size+" mm"}
      </button>
    </div>}
  </section>;
}
