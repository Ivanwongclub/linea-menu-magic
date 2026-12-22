import JointLayout from "./JointLayout";
import {missingGlyphs} from "../lib/jointLayout";
import {allowed,operation,type Rules} from "../lib/processingRules";
import { overlapsArtwork } from "../lib/faceSafety";
import { PathChoices, type PathChoice } from "./PathChoices";
import { LayerTextInput } from "./branding/LayerTextInput";
import { trialOrder } from "../lib/layoutTrials";
import { Vector3 } from "three";
import { processFaces as faces, rankLayouts, toFace, type LayoutFace } from "../lib/layoutFaces";
import { lineBreak } from "../lib/textLayout";
import { useCallback, useEffect, useRef, useState } from "react";

import { obscured } from "../lib/surfaceText";
import { layerRelief, type Layer } from "../lib/recipe";
import { useEditorStore } from "../store/useEditorStore";

export function PlacementGuide({logoSources,rules,docked,layer,en,groups,front,eye,multiFace}:{logoSources?:Record<string,import("../hooks/useLogoAssets").LogoSource>;rules?:Rules|null;docked?:boolean;multiFace:boolean;front:(view:LayoutFace)=>void;eye:()=>{x:number;y:number;z:number}|undefined;layer:Layer;en:boolean;groups:{name:string;visible:boolean}[]}) {
  const layers=useEditorStore(s=>s.recipe.layers);
  const check=useEditorStore(s=>s.faceCheck);
  const guide=useEditorStore(s=>s.guide);
  const layoutFonts=useEditorStore(s=>s.layoutFonts);
  const [compact,collapse]=useState(false);
  const [open,toggle]=useState(false);
  const [partSearch,setPartSearch]=useState("");
  const [choice,choose]=useState(layer.placement.targetPart);
  const [result,setResult]=useState("");
  const [options,setOptions]=useState<Layer[]>([]);
  const [active,setActive]=useState(0);
  const [warning,warn]=useState(false);
  const [busy,setBusy]=useState(false);
  const previous=useRef(layer);
  useEffect(()=>{
    if(previous.current!==layer){setResult("");setOptions([]);}
    previous.current=layer;
  },[layer]);
  useEffect(()=>{choose(layer.placement.targetPart)},[layer.placement.targetPart]);
  const [view,setView]=useState<LayoutFace>(layer.placement.face??"front");
  const extent=useEditorStore(s=>s.modelSizeMm);
  const [hint,setHint]=useState<{size:number;fit:Layer}>();
  const [progress,setProgress]=useState("");
  const generation=useRef(0);
  const pending=useRef<{size:number;fit:Layer;before:typeof guide;source:Layer}|null>(null);
  const labels={top:en?"Top":"頂面",bottom:en?"Bottom":"底面",
    upperRight:en?"Front ↗ 5°":"正面 ↗ 5°",upperLeft:en?"Front ↖ 5°":"正面 ↖ 5°",
    lowerRight:en?"Front ↘ 5°":"正面 ↘ 5°",lowerLeft:en?"Front ↙ 5°":"正面 ↙ 5°",
    front:en?"Front":"正面",back:en?"Back":"背面",left:en?"Left":"左側",right:en?"Right":"右側"};
  const cancelSearch=useCallback(()=>{generation.current++;},[]);
  useEffect(()=>{
    setProgress("");setHint(undefined);
    return cancelSearch;
  },[guide,layer,choice,view,extent,cancelSearch]);
  const canScaleLogo=multiFace && layer.kind==="logo";
  const directional=multiFace && layer.kind==="text";
  useEffect(()=>{setView(layer.placement.face??"front");setHint(undefined)},[layer]);
  const face=multiFace?view:"front";
  const authorised=(side:LayoutFace,part?:number)=>!rules||rules.areas.some(a=>
    (a.face??"front")===side && a.mode==="allow" && (side==="front"||(layer.kind==="text"&&layerRelief(layer).type==="emboss")||a.multiProcess) && allowed(a,operation(layer)) &&
    (part===undefined || a.part===undefined || a.part===part));
  const applied = layer.placement.face ?? "front";
  const preview = face !== applied;
  const showFace = (side: LayoutFace) => {
    cancelSearch();
    setBusy(false);
    setView(side);
    setOptions([]);
    setResult("");
    setHint(undefined);
    front(side);
  };
  const candidate={...layer,placement:{...layer.placement,targetPart:choice,face,
    ...(multiFace?{surfaceFit:true,conform:true}:{})}};
  const trialCanvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    if(!guide || !hint || !extent || !trialCanvas.current)return;
    const {map,boxes}=guide(hint.fit);
    const ctx=trialCanvas.current.getContext("2d")!;
    const n=map.size,mid=(n-1)/2,scale=map.scale*extent/hint.size;
    trialCanvas.current.width=trialCanvas.current.height=n;
    const image=ctx.createImageData(n,n);
    map.owner.forEach((part,k)=>{
      if(part>=0)image.data.set([148,121,102,255],4*((n-1-Math.floor(k/n))*n+k%n));
    });
    ctx.putImageData(image,0,0);
    ctx.fillStyle="#093d38";
    ctx.strokeStyle="white";
    ctx.lineWidth=3;
    for(const b of boxes){
      ctx.save();
      ctx.translate(mid+b.x*scale,mid-b.y*scale);
      ctx.rotate(-b.angle);
      ctx.beginPath();
      ctx.rect(-b.w*scale/2,-b.h*scale/2,b.w*scale,b.h*scale);
      ctx.stroke();
      ctx.fill();
      ctx.restore();
    }
  },[hint,guide,extent,compact]);
  const [silhouette,setSilhouette]=useState("");
  const canvas=useRef<HTMLCanvasElement>(null);
  const data=(open||options.length)?guide?.(candidate):undefined;
  const map=data?.map,margin=data?.margin,target=data?.target;
  useEffect(()=>{
    if(!map||!canvas.current)return;
    const ctx=canvas.current.getContext("2d")!;
    const n=map.size,image=ctx.createImageData(n,n);
    map.cells.forEach((value,i)=>{
      if(map.owner[i]<0)return;
      const safe=value>map.scale*margin && (target===undefined||map.owner[i]===target);
      image.data.set(safe?[38,147,127,255]:[200,109,68,255],4*((n-1-Math.floor(i/n))*n+i%n));
    });
    ctx.putImageData(image,0,0);
    setSilhouette(canvas.current.toDataURL());
  },[map,margin,target,open,compact]);
  useEffect(()=>{
    if(!layer.placement.surfaceFit || !guide || layer.kind!=="text") {warn(false);return;}
    const {map,boxes}=guide(layer);
    const relief=layerRelief(layer);
    const check=()=>{
      const camera=eye();
      if(!camera)return;
      const pos=toFace(new Vector3(camera.x,camera.y,camera.z),layer.placement.face);
      warn(boxes.some(b=>[-.35,0,.35].some(t=>obscured(map,b.x+t*b.w*Math.cos(b.angle),
        b.y+t*b.w*Math.sin(b.angle),relief.type==="emboss"?relief.depth_mm:.02,pos))));
    };
    check();
    const timer=setInterval(check,250);
    return ()=>clearInterval(timer);
  },[layer,guide,eye]);
  useEffect(()=>{setOptions([]);setResult("")},[guide]);
  const apply=useCallback((fit:Layer|undefined,index:number)=>{
    const store=useEditorStore.getState();
    if(!fit||fit.kind!==layer.kind||store.faceCheck?.(fit)!==true){
      setResult(en?"No fit on this face":"此面未能排入");
      return;
    }
    store.beginDrag();
    store.updateLayer(layer.id,fit.kind==="text"
      ? {placement:fit.placement,style:fit.style}
      : {placement:fit.placement,content:{width_mm:fit.content.width_mm}});
    store.endDrag();
    previous.current=useEditorStore.getState().recipe.layers.find(l=>l.id===layer.id)??layer;
    setResult("✓");
    setActive(index);
    requestAnimationFrame(()=>front(fit.placement.face??"front"));
    toggle(false);
  },[en,front,layer]);
  // The simulation is advisory. Validate again on the newly rendered model
  // before applying the lettering. Ignore edits or undo during a size switch.
  useEffect(()=>{
    const job=pending.current;
    if(!job || !guide || job.before===guide || !extent)return;
    if(job.source!==layer || !(directional||canScaleLogo)){pending.current=null;return;}
    if(Math.abs(job.size-extent)>.001)return;
    pending.current=null;
    const store=useEditorStore.getState();
    const fit=job.fit.kind==="logo" ? store.fitArtwork?.(job.fit,true)
      : store.faceCheck?.(job.fit)===true ? job.fit : store.fitArtwork?.(job.fit,true);
    if(fit && store.faceCheck?.(fit)===true){
      setOptions([fit]);
      apply(fit,0);
    }else setResult(en?"No fit at this size":"此尺寸未能排入");
  },[guide,extent,layer,directional,canScaleLogo,apply,en]);
  if(!guide)return null;
  if(layer.kind==="text" && (!extent || !layoutFonts?.ready.includes(layer.content.font.key))){
    const failed=layoutFonts?.failed.includes(layer.content.font.key);
    return <div data-testid="layout-preparing" role="status" className="rounded-lg border bg-white p-3 text-teal-900 shadow-sm">
      {failed ? <button type="button" onClick={layoutFonts.retry}>{en?"Font unavailable · Retry":"字體未能載入 · 重試"}</button>
        : en?"Preparing lettering…":"正在準備排字…"}
    </div>;
  }
  const explore=async(auto=false)=>{
    if(!directional || !extent || layer.kind!=="text")return;
    const ticket=++generation.current;
    const store=useEditorStore.getState();
    setOptions([]);setHint(undefined);setResult("");toggle(false);
    let last=-Infinity;
    for(const step of trialOrder(extent,face,layer.content.value)){
      if(!authorised(step.face,choice)||(!faces.some(f=>f===step.face)&&layerRelief(layer).type!=="emboss"))continue;
      if(performance.now()-last>28){
        setProgress(labels[step.face]+" · "+step.size+" mm");
        await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
        last=performance.now();
      }
      if(ticket!==generation.current || useEditorStore.getState().guide!==guide)return;
      const request:Layer={...candidate,placement:{...candidate.placement,face:step.face,
        layout:"straight",twoRows:step.twoRows||undefined,edge:undefined}};
      const fit=step.size===extent ? store.fitArtwork?.(request,true) : store.trialFit?.(request,step.size);
      if(!fit)continue;
      setProgress("");
      if(auto && step.size===extent){
        setOptions([fit]);
        apply(fit,0);
        return;
      }
      setHint({size:step.size,fit});
      return;
    }
    setProgress("");
    setResult(en?"No fit found · check the part or text":"未找到方案 · 請檢查部件或文字");
  };
  const exploreLogo=async()=>{
    if(!canScaleLogo || !extent)return;
    const ticket=++generation.current;
    const store=useEditorStore.getState();
    setResult("");setOptions([]);setHint(undefined);
    const sizes=new Set<number>();
    for(const step of trialOrder(extent,"front","L")){
      if(step.size===extent || sizes.has(step.size))continue;
      sizes.add(step.size);
      setProgress(step.size+" mm");
      await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
      if(ticket!==generation.current || useEditorStore.getState().guide!==guide)return;
      const fit=store.trialFit?.(candidate,step.size);
      if(fit){setProgress("");setHint({size:step.size,fit});return;}
    }
    setProgress("");
    setResult(en?"No fit at tested sizes. Try a different shape.":"試排尺寸均未能放入，請試其他形狀。");
  };
  const accept=()=>{
    if(!hint || !extent || !(directional||canScaleLogo))return;
    const store=useEditorStore.getState();
    if(store.guide!==guide || !store.recipe.layers.includes(layer))return;
    setHint(undefined);
    if(hint.size===extent){setOptions([hint.fit]);apply(hint.fit,0);return;}
    store.setSizeVariantId(String(hint.size),hint.size/extent);
    const source=useEditorStore.getState().recipe.layers.find(l=>l.id===layer.id);
    if(source)pending.current={...hint,source,before:guide};
  };
  const smart=(path?:PathChoice)=>{
    const twoRows=path==="rows";
    cancelSearch();
    setProgress("");
    setHint(undefined);
    const ticket=generation.current;
    setBusy(true);
    setResult("");
    setOptions([]);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      setBusy(false);
      const store=useEditorStore.getState();
      if(ticket!==generation.current || store.guide!==guide || !store.recipe.layers.includes(layer))return;
      const choices:Layer[]=[];
      const request:Layer={...candidate,placement:{...candidate.placement,surfaceFit:true,conform:true,
        twoRows:twoRows||undefined,edge:undefined,
        layout:twoRows || path==="straight" || path==="edge" ? "straight" : path==="circle"?"circle":candidate.placement.layout}};
      store.fitArtwork?.(request,true,choices,twoRows?"straight":path);
      if(!path && !choices.length && request.kind==="text" && lineBreak(Array.from(request.content.value))) {
        store.fitArtwork?.({...request,placement:{...request.placement,layout:"straight",twoRows:true}},true,choices,"straight");
      }
      setOptions(rankLayouts(choices));
      apply(choices[0],0);
      if(!choices.length){
        toggle(true);
        if(path) {
          setResult(en?"This path needs more room. Try Smart Layout.":"這條路徑空間不足，請試智能排版。");
          return;
        }
        if(directional && request.kind==="text" && request.content.value.trim())void explore(true);
      }
    }));
  };
  const fitLogo=(selected?:Layer,index=0)=>{
    cancelSearch();setProgress("");setHint(undefined);
    const store=useEditorStore.getState();
    const picks:Layer[]=[];
    const fit=selected??store.fitArtwork?.(candidate,true,picks);
    if(fit?.kind!=="logo" || store.faceCheck?.(fit)!==true) {
      setResult(en?"No fit on this surface. Try another part or a larger size.":"此面空間不足，請改選部件或較大尺寸。");
      toggle(true);
      return;
    }
    store.beginDrag();
    store.updateLayer(layer.id,{placement:fit.placement,content:{width_mm:fit.content.width_mm}});
    store.endDrag();
    previous.current=useEditorStore.getState().recipe.layers.find(l=>l.id===layer.id)??layer;
    if(!selected)setOptions(picks);
    setActive(index);
    setResult("");toggle(true);front(fit.placement.face??"front");
  };
  const font=layer.kind==="text"?layoutFonts?.fonts[layer.content.font.key]:undefined;
  const missing=layer.kind==="text"&&font?missingGlyphs(font,layer.content.value):[];
  const ready=layer.kind==="logo" || (!!layer.content.value.trim()&&!missing.length);
  const valid=ready ? check?.(layer) : null;
  const overlap=valid && layers.some(other=>other.id!==layer.id && other.visible &&
    (other.placement.face??"front")===(layer.placement.face??"front") && check?.(other) &&
    overlapsArtwork(guide(layer).boxes,guide(other).boxes));
  const activePath=layer.placement.edge?"edge":layer.placement.twoRows?"rows":layer.placement.layout==="circle"?"circle":"straight";
  const n=map?.size,s=map?.scale;
  const letters=layer.kind==="text"?Array.from(layer.content.value):[];
  const split=lineBreak(letters);
  const description=(o:Layer)=>o.kind==="logo"?"Logo":o.placement.twoRows?(en?"2 rows":"雙行")+" "+o.placement.rotation_deg+"°":
    o.placement.edge?(en?"Edge":"沿邊"):o.placement.layout==="circle"?(en?"Arc":"圓弧"):o.placement.rotation_deg+"°";
  if(compact)return <button type="button" onClick={()=>collapse(false)}
    className="rounded-lg border bg-white px-3 py-2 text-teal-900 shadow-sm">{layer.kind==="logo"?(en?"Logo placement":"Logo 定位"):(en?"Smart Layout":"智能排版")} ＋</button>;
  return <div data-testid="layout-guide" className={(docked?"w-full ":"mb-2 max-h-[65vh] w-80 max-w-full overflow-auto shadow-lg ")+"rounded-xl border border-slate-200 bg-white p-3 text-slate-900"}>
    <div className="mb-2 flex items-center justify-between gap-1">
      <strong className="text-sm text-teal-950">{layer.kind==="logo"?(en?"Logo placement":"Logo 定位"):(en?"Lettering":"文字排版")}</strong>
      {ready && !preview && <span data-testid="fit-status" data-valid={String(valid)} className={"rounded-full px-2 py-1 text-[11px] "+(valid?"bg-teal-50 text-teal-800":"bg-amber-50 text-amber-900")}>
        {valid?(en?"Within area":"範圍內"):valid===false?(en?"Needs space":"空間不足"):(en?"Checking":"檢查中")}</span>}
    </div>
    {!!missing.length&&<p role="alert" className="text-xs text-red-800">{en?"Missing glyphs · Change font or text":"缺少字形，請改字體或文字"} · {missing.join(" ")}</p>}
    {multiFace && <div className="mb-3" data-testid="process-faces">
      <div className="mb-1.5 flex items-center justify-between gap-1 text-[11px]">
        <span>{en?"Applied":"已套用"} · <b>{labels[applied]}</b></span>
        <button type="button" data-testid="return-face" className="rounded px-1 py-1 text-teal-800 hover:bg-teal-50"
          onClick={()=>{choose(layer.placement.targetPart);showFace(applied);}}>
          {preview ? (en?"Return to layer":"返回圖層") : (en?"Face view":"正視加工面")} ↗
        </button>
      </div>
      <div className="grid grid-cols-3 gap-1" role="group" aria-label={en?"Process face":"加工面"}>
        {faces.map(side=>{
          const count=layers.filter(l=>l.visible && (l.placement.face??"front")===side).length;
          const available=authorised(side);
          return <button key={side} type="button" data-testid={"face-"+side}
            aria-pressed={face===side} disabled={busy||!available}
            title={!available?(en?"Processing unavailable":"未開放加工"):labels[side]}
            className="flex items-center justify-center gap-1 rounded-md border py-1.5 text-xs hover:bg-teal-50 disabled:opacity-45 aria-pressed:border-teal-800 aria-pressed:bg-teal-50 aria-pressed:font-semibold aria-pressed:text-teal-900"
            onClick={()=>showFace(side)}>
            {labels[side]}
            {!available ? " ×" : count>0 && <span className="rounded-full bg-teal-900 px-1.5 text-[10px] text-white">{count}</span>}
          </button>;
        })}
      </div>
      {preview && <div role="status" data-testid="face-preview-status" className="mt-1 rounded bg-amber-50 px-2 py-1.5 text-amber-950">
        {en?"Preview":"預覽"} · {labels[face]} · {layer.kind==="logo"?(en?"Auto fit to apply":"自動定位以套用"):(en?"Smart Layout to apply":"智能排版以套用")}
      </div>}
    </div>}
    {multiFace&&layoutFonts&&!!extent&&<JointLayout hasOverview={docked} logoSources={logoSources} en={en} layers={layers} context={layoutFonts} extent={extent} rules={rules} front={front} active={layer.id} choice={choice}/>}
    {overlap && <p role="status" data-testid="overlap-warning" className="mb-2 rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-900">
      {en?"Possible overlap · Move a layer or auto-fit the logo.":"圖文可能重疊 · 請移動圖層或自動定位 Logo。"}
    </p>}
    {ready && !preview && valid===false && <p role="status" className="mb-2 text-[11px] leading-relaxed text-amber-900">
      {layer.kind==="logo"?(en?"Logo loaded but hidden. Try Auto fit or select a wider part.":"已載入 Logo，暫未顯示。請自動定位或選擇較闊的部件。"):(en?"Text hidden until it fits. Choose a path or try Smart Layout.":"文字暫未顯示。請選擇路徑或試用智能排版。")}
    </p>}
    {docked && layer.kind==="text" && <LayerTextInput layer={layer} testId="path-text" className="mb-2 w-full rounded-lg border bg-stone-50 px-3 py-2 text-base"/>}
    {layer.kind==="text" && <PathChoices en={en} disabled={!ready || busy || !authorised(face,choice)} rows={split>0} active={activePath} choose={smart}/>}
    {layer.kind==="logo" && <div className="flex items-center justify-between gap-2 pb-2">
      <span>{en?"Width":"寬度"} {layer.content.width_mm.toFixed(2)} mm · {layer.placement.rotation_deg}°</span>
      <button type="button" data-testid="fit-logo" disabled={busy||!authorised(face,choice)} onClick={()=>fitLogo()} className="rounded-md bg-teal-900 px-3 py-2 text-white">{en?"Auto fit logo":"自動定位 Logo"}</button>
    </div>}
    <button type="button" data-testid="safe-area" aria-expanded={open} onClick={()=>toggle(!open)} className="mb-2 flex w-full items-center justify-between rounded-md bg-stone-100 px-3 py-2 font-medium">
      {en?"Safe area":"安全範圍"}<span>{open?"−":"+"}</span>
    </button>
    {!docked&&groups.length>0&&<button type="button" onClick={()=>collapse(true)}
      aria-label={en?"Collapse layout":"收起排版"} className="float-right ml-1 rounded border px-2 py-1">−</button>}
    {!authorised(face,choice)&&<p role="status">{en?"Process unavailable here. Choose another face or part.":"此位置未授權加工，請改選其他面或部件。"}</p>}
    {data&&<div data-testid="safe-map" hidden={!open} className="relative mx-auto mb-2 w-40 rounded-lg bg-slate-100">
      <canvas aria-label={en?"Projected usable surface":"可排版表面投影"} className="w-full" ref={canvas} width={n} height={n}/>
      <svg className="absolute left-0 top-0 aspect-square w-full" viewBox={`0 0 ${n} ${n}`}>
        {!preview&&data.boxes.map((b,i)=><rect key={i} transform={`translate(${n/2+b.x*s} ${n/2-b.y*s}) rotate(${-b.angle*180/Math.PI})`}
          x={-b.w*s/2} y={-b.h*s/2} width={b.w*s} height={b.h*s} fill={valid?"white":"#ffc295"} stroke="#17333a" strokeWidth="2"/>)}
      </svg>
      <div className="py-1 text-center text-[11px]"><span className="text-teal-800"><i className="inline-block size-2 rounded-full bg-[#26937f]"/> {en?"Try here":"可試排"}</span><span className="ml-3 text-orange-800"><i className="inline-block size-2 rounded-full bg-[#c86d44]"/> {en?"Avoid":"避開"}</span></div>
    </div>}
    {open&&<p className="mb-2 text-[11px] leading-relaxed text-slate-600">{en?"Preview only · Keep the whole design away from holes and edges.":"排版預覽 · 整個圖文須避開孔洞及邊緣。"}</p>}
    {groups.length>0&&<div className="flex flex-wrap gap-1 mb-1">
      {groups.length>40&&<input type="search" aria-label={en?"Find part":"搜尋部件"} placeholder={en?"Find part by number or name":"輸入部件編號或名稱"} value={partSearch} onChange={e=>setPartSearch(e.target.value)} className="w-full rounded border px-2 py-1.5"/>}
      <select data-testid="layout-part" aria-label={en?"Layout part":"定位部件"} className="min-w-0 max-w-[55%] rounded-md border border-slate-200 bg-white px-1 py-1.5" value={choice??""}
        disabled={busy} onChange={e=>{setHint(undefined);choose(e.target.value===""?undefined:Number(e.target.value));toggle(true);setResult("");setOptions([])}}>
        <option value="">{en?"Auto · visible parts":"自動 · 可見部件"}</option>
        {groups.map((g,i)=>choice===i || ('#'+(i+1)+' '+g.name).toLowerCase().includes(partSearch.trim().toLowerCase()) ? <option key={i} value={i} disabled={!g.visible||!authorised(face,i)}>#{i+1} {g.name.replace(/^#\d+\s*/,"")}</option> : null)}
      </select>
      {layer.kind==="text"&&<button type="button" data-testid="smart-layout" disabled={!ready || busy || !authorised(face,choice)} onClick={()=>smart()} className="flex-1 rounded-md bg-teal-900 px-2 py-2 text-white disabled:opacity-50">{busy?(en?"Finding…":"排版中…"):(en?"Smart Layout":"智能排版")}</button>}
    </div>}
    {!preview&&choice!==layer.placement.targetPart&&!result&&<div>{layer.kind==="logo"?(en?"Preview · apply with Auto fit logo":"預覽中 · 按自動定位套用"):en?"Preview · apply with Smart Layout":"預覽中 · 按智能排版套用"}</div>}
    {(directional || (canScaleLogo && (valid===false || !!hint || !!progress))) && <div className="mb-1">
      {!faces.some(f=>f===face)&&<span className="font-semibold">{labels[face]}</span>}
      {progress ? <button data-testid="layout-search" type="button" onClick={()=>{cancelSearch();setProgress("");}} className="flex w-full items-center justify-between rounded-lg bg-slate-100 px-2 py-2">
        <span role="status">{en?"Searching":"搜尋中"} · {progress}</span><span>{en?"Stop":"停止"} ×</span>
      </button> : hint && extent ? <div data-testid="size-hint" className="rounded-lg border border-teal-200 bg-teal-50 p-2">
        <div className="mb-1 flex items-center gap-2">
          <canvas ref={trialCanvas} role="img" aria-label={en?"Proposed placement":"建議位置"}
            className="size-16 rounded bg-white"/>
          <div className="grow">
        <div className="flex items-center justify-between gap-2 font-semibold text-teal-950">
          <span>{labels[hint.fit.placement.face??"front"]} · {description(hint.fit)}</span>
          <button type="button" aria-label={en?"Dismiss":"關閉"} onClick={()=>setHint(undefined)}>×</button>
        </div>
        <p className="my-1 text-slate-600">{hint.size===extent?(en?"Current size":"原尺寸"):
          (en?"Rescale design":"整體縮放")+" · "+Number(extent.toFixed(2))+" → "}{hint.size===extent?" · ":""}{hint.size} mm</p>
          </div>
        </div>
        <button type="button" data-testid="apply-trial" onClick={accept} className="w-full rounded-md bg-teal-800 py-1.5 font-medium text-white">
          {hint.size===extent?(en?"Apply layout":"套用排版"):layer.kind==="logo"?(en?"Resize design & fit logo":"調整整體尺寸並定位 Logo"):(en?"Try size & fit text":"試用尺寸並排字")}
        </button>
      </div> : canScaleLogo ? <button type="button" data-testid="find-logo-size" onClick={()=>void exploreLogo()}
        className="w-full rounded-md border border-teal-700 py-2 text-teal-900">{en?"Find a size for this logo":"搜尋可放入 Logo 的尺寸"}</button>
        : <button type="button" data-testid="find-fit" disabled={busy||!letters.join("").trim()} onClick={()=>void explore()}
        className="w-full rounded-md bg-slate-100 py-1.5 font-medium text-teal-900">
        {en?"Find a fit · all faces":"搜尋各面排字方案"}</button>}
    </div>}
    {options.length>0&&<div className="flex gap-1 overflow-x-auto py-1">
      {options.map((o,i)=>{
        const {map,boxes}=guide(o),n=map.size;
        if(o.kind==="logo")return <button key={i} data-testid="logo-option" aria-pressed={i===active}
          onClick={()=>fitLogo(o,i)} className="rounded-lg border p-1 text-[11px] aria-pressed:border-teal-700 aria-pressed:bg-teal-50">
          <svg width="78" height="54" viewBox={`0 0 ${n} ${n}`} aria-hidden>
            <image href={silhouette||undefined} width={n} height={n} opacity=".6"/>
            {boxes.map((b,j)=><rect key={j} transform={`translate(${n/2+b.x*map.scale} ${n/2-b.y*map.scale}) rotate(${-b.angle*180/Math.PI})`}
              x={-b.w*map.scale/2} y={-b.h*map.scale/2} width={b.w*map.scale} height={b.h*map.scale} stroke="white" strokeWidth="3" fill="#124840"/>)}
          </svg>
          {o.content.width_mm.toFixed(2)} mm · {o.placement.rotation_deg}°
        </button>;
        const chars=Array.from(o.content.value).filter(c=>c.trim());
        return <button key={i} data-testid="layout-option" aria-pressed={i===active}
          onClick={()=>apply(o,i)} className="rounded-lg border p-1 text-[11px] aria-pressed:border-teal-700 aria-pressed:bg-teal-50">
          <span className="block text-[10px] font-medium text-teal-800">{i===0?(en?"Recommended":"推薦"):(en?"Option ":"方案 ")+(i+1)}</span>
          <svg width="80" height="54" viewBox={`0 0 ${n} ${n}`} aria-hidden>
            <image href={silhouette||undefined} width={n} height={n} opacity=".6"/>
            {boxes.map((b,j)=><text key={j} transform={`translate(${n/2+b.x*map.scale} ${n/2-b.y*map.scale}) rotate(${-b.angle*180/Math.PI})`}
              textAnchor="middle" dominantBaseline="central" fontSize={b.h*map.scale*1.35} fontWeight="bold" textLength={b.w*map.scale} lengthAdjust="spacingAndGlyphs">{chars[j]}</text>)}
          </svg>
          {description(o)} · {o.style.text_size_mm.toFixed(2)}
        </button>
      })}
    </div>}
    {warning&&!preview&&<span role="status" className="text-amber-800">{en?"Check angle or obstruction":"角度過斜或文字可能被遮擋"}</span>}
    {result&&<div role="status" data-testid="layout-result" className="py-1 text-xs">{result==="✓"&&layer.kind==="text"
      ? "✓ "+labels[layer.placement.face??"front"]+" · "+description(layer)+" · "+layer.style.text_size_mm.toFixed(2)+" mm"
      : result}</div>}
    <div className="flex flex-wrap items-center gap-1 text-[11px]">
      {!multiFace&&(layer.kind==="logo" || layer.placement.surfaceFit)&&!preview&&<button className="rounded px-2 py-1 hover:bg-slate-100" onClick={()=>front(face)}>{en?"Face view":"正視加工面"}</button>}
    </div>
  </div>;
}
