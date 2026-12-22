import {useCallback,useEffect,useRef,useState} from "react";
import {useEditorStore} from "../store/useEditorStore";
import {pairOptions,upright} from "../lib/layoutOptions";
import {disjoint} from "../lib/multiLayout";
import {fitsFace} from "../lib/faceSafety";
import {scaleLayers} from "../lib/recipe";
import {processFaces} from "../lib/layoutFaces";
import {LayoutDesk,FacePreview} from "./LayoutDesk";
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
  const [offers,setOffers]=useState<Offer[]>([]);
  const [index,pick]=useState(0);
  const [keepAngle,keep]=useState(false);
  const offer=offers[index];
  const show=(items:Offer[]=[])=>{pick(0);setOffers(items)};
  const [notice,say]=useState("");
  const [busy,wait]=useState(false);
  const version=useRef(0);
  const cancel=useCallback(()=>{version.current++},[]);
  useEffect(()=>{
    show(undefined);say("");wait(false);
    return cancel;
  },[layers,context,extent,rules,active,choice,cancel,keepAngle]);
  const visible=layers.filter(l=>l.visible);
  if(!visible.length)return null;
  const t=(zh:string,english:string)=>en?english:zh;
  const ok=visible.filter(isTextLayer).every(l=>{
    const font=context.fonts[l.content.font.key];
    return font&&l.content.value.trim()&&!missingGlyphs(font,l.content.value).length;
  });
  const duo=visible.length===2 && visible.filter(isTextLayer).length===1 && !visible.some(l=>l.layoutGroup?.pinned);
  const search=async(onlyGroup?:string,larger=false)=>{
    if(busy){version.current++;wait(false);say("");return}
    if(!ok)return;
    const ticket=++version.current;
    const target=<T extends Layer>(l:T)=>l.id===active&&!l.layoutGroup?.pinned&&(!onlyGroup||l.layoutGroup?.id===onlyGroup)?{...l,placement:{...l.placement,targetPart:choice}}:l;
    const group=visible.map(target);
    const settings=rules??previewRules;
    wait(true);show(undefined);
    try{
      for(const size of (onlyGroup||visible.some(l=>l.layoutGroup?.pinned)?[extent]:pairSizes(extent))){
        if(larger&&size===extent)continue;
        say(t("試排","Testing")+" · "+size+" mm");
        await new Promise(resolve=>setTimeout(resolve,20));
        if(version.current!==ticket)return;
        if(duo&&!onlyGroup){
          const gen=pairOptions(context.getMap,settings,group,context.fonts,extent,size,keepAngle);
          let step=gen.next();
          while(!step.done){
            await new Promise(resolve=>setTimeout(resolve,0));
            if(ticket!==version.current)return;
            step=gen.next();
          }
          if(step.value.length){
            show(step.value.map(pair=>({size,pair,layers,context})));say("");return;
          }
          if(size===extent && group.every(l=>useEditorStore.getState().faceCheck?.(l)) && disjoint(group,context.fonts)){
            show([{size,pair:group,layers,context}]);say("");return;
          }
          continue;
        }
        const pair=arrange(context.getMap,settings,group,context.fonts,extent,size,onlyGroup);
        if(pair){show([{size,pair,layers,context}]);say("");return}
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
      const ratio=offer.size/extent;
      const valid=offer.pair.every(l=>{
        if(!store.guide)return false;
        const {map,margin,target,minimum}=store.guide(l,ratio);
        return (l.kind!=="text"||l.style.text_size_mm>=minimum)&&fitsFace(map,l,l.kind==="text"?context.fonts[l.content.font.key]:undefined,margin,target);
      });
      if(!valid||!disjoint(offer.pair,context.fonts)){
        show();say(t("請按目前模型重新試排。","Retry on the current model."));return;
      }
      const fitted=scaleLayers(layers,ratio).map(l=>offer.pair.find(item=>item.id===l.id)??l);
      store.setSizeVariantId(String(offer.size),ratio,fitted);
      front(face);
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
    {duo&&<div className="mb-2 flex items-center justify-between gap-1">
      <label><input type="checkbox" checked={keepAngle} onChange={e=>keep(e.target.checked)}/> {t("保留 Logo 角度","Keep logo angle")}</label>
      <button type="button" disabled={busy||!ok||extent>=500} data-testid="larger-options" className="rounded border bg-white p-1.5" onClick={()=>void search(undefined,true)}>{t("試較大尺寸","Suggest larger size")}</button>
    </div>}
    {offer&&<div className="mb-2">
      <b>{offer.size} mm · {t("選擇方案","Choose layout")}</b>
      <div className="flex gap-1">{offers.map(({pair,size},i)=>{
        const sides=[...new Set(pair.map(l=>l.placement.face??"front"))];
        return <button type="button" key={i} data-testid={"option-"+i} aria-pressed={i===index} onClick={()=>pick(i)}
          className="min-w-0 flex-1 rounded-md border bg-white p-1 text-[11px] aria-pressed:ring-2 aria-pressed:ring-teal-700">
          {sides.map(side=><div key={side}>
            <FacePreview context={context} side={side} layers={pair} ratio={size/extent} logoSources={logoSources}/>
            {en?side:["正面","背面","左側","右側","頂面","底面"][processFaces.findIndex(f=>f===side)]??side}
          </div>)}
          {pair.every(upright)?t("正向","Upright"):t("檢查角度","Check angle")}
        </button>
      })}</div>
      <p className="mt-1">{offer.pair.map(l=>(l.kind==="logo"?"Logo":t("文字","Text"))+" "+l.placement.rotation_deg.toFixed(1)+"°").join(" · ")}</p>
    </div>}
    <LayoutDesk hasOverview={hasOverview} layers={layers} context={context} active={active} rules={rules??previewRules} extent={extent}
      en={en} front={front} ratio={(offer?.size??extent)/extent} logoSources={logoSources}
      preview={offer?.pair} arrangeGroup={id=>void search(id)}/>
    {visible.length>1&&<button type="button" className="w-full rounded-md bg-teal-900 px-2 py-2 text-white disabled:opacity-50"
      disabled={!busy&&(!ok||visible.every(l=>l.layoutGroup?.pinned))} data-testid="joint-layout" onClick={()=>void search()}>{busy?t("停止","Stop"):t("聯合排版","Arrange layers")+" · "+visible.length}</button>}
    <div role="status">{notice}</div>
    {offer&&<div className="mt-2 space-y-1">
      {offer.size!==extent&&<p>{t("將一併變更產品尺寸與排版，請先核對實際規格。","Check product availability before resizing.")}</p>}
      <button type="button" data-testid="apply-pair" className="w-full rounded border border-teal-700 p-2" onClick={apply}>
        {offer.size===extent?t("套用所有可見圖層","Apply layout"):t("套用排版及尺寸","Apply layout at")+" "+offer.size+" mm"}
      </button>
    </div>}
  </section>;
}
