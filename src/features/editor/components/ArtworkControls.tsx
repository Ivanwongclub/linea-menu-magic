import { reflow, hasArtwork } from "../lib/designFit";
import { scaleLayers } from "../lib/recipe";
import { toast } from "sonner";
import { ArtworkFit } from "./ArtworkFit";
import { finishNames } from "../lib/materials/approvedPreview";
import { SurfaceImage } from "@/features/editor/components/SurfaceImage";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight, RotateCcw, Search } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useI18n } from "@/features/i18n/I18nProvider";
import { useDisplayProduct, type EditorProduct } from "../hooks/useEditorProduct";
import type { DisplayModel } from "../lib/displayGeometry";
import { matchesTrial, originalArtwork } from "../lib/artworkCatalogue";
import { useEditorStore } from "../store/useEditorStore";

function Picture({ model, code }: { model: DisplayModel; code: string }) {
  if (model.chunks.length) return <SurfaceImage id={model.id} code={code} className="h-full w-full object-contain" />;
  return <svg viewBox="0 0 100 100" className="h-full w-full" fill="#928975" fillRule="evenodd">
    {model.id==="button" ? <><circle cx="50" cy="50" r="38"/>{[40,60].flatMap(x=>[40,60].map(y=><circle key={x+'-'+y} cx={x} cy={y} r="5" fill="white"/>))}</>
      : <path d={model.id==="plate"?"M5 26H95V74H5Z":"M28 12H72L65 88H35ZM40 20V37H60V20Z"}/>}
  </svg>;
}

type Props = { models: DisplayModel[]; product:EditorProduct; size:number; disabled?:boolean;
  onSize:(id:string)=>void; onSwitch?:(product:EditorProduct)=>Promise<void> };

export function ArtworkControls({models,product,size,disabled,onSize,onSwitch}:Props) {
  const en=useI18n().language==="en";
  const navigate=useNavigate();
  const finish=useEditorStore(s=>s.recipe.finish_id);
  const index=finishNames.indexOf(finish ?? "");
  const code=index<0 ? "04" : String(index+1).padStart(2,"0");
  const current=models.find(m=>m.key===product.id.slice(8));
  const [open,setOpen]=useState(false);
  const [filter,setFilter]=useState("");
  const [intent,setIntent]=useState("");
  const [category,setCategory]=useState("");
  const [pending,setPending]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const [input,setInput]=useState(String(size));
  const next=useDisplayProduct(pending);
  useEffect(()=>setInput(String(size)),[size,product.id]);
  useEffect(()=>{
    if (!pending || busy || disabled) return;
    if (next.error) { setPending(null);setFailed(true);return; }
    const target=next.data;
    if (!target) return;
    setPending(null);
    if (!onSwitch) {
      setOpen(false);
      navigate("/designer-studio/editor/new?artwork="+pending+"&finish="+code);
      return;
    }
    setBusy(true);
    onSwitch(target).then(()=>setOpen(false)).catch(()=>setFailed(true)).finally(()=>setBusy(false));
  },[pending,busy,disabled,next.data,next.error,onSwitch,navigate,code]);
  if(!current) return null;
  const results=models.filter(m=>!m.pinnedOnly && matchesTrial(m,intent) && (category==="examples" ? !m.chunks.length : m.chunks.length && (!category||category===m.category)) &&
    (['#'+m.id,m.productName,m.productCode,m.category].join(' ')).toLowerCase().includes(filter.trim().toLowerCase()));
  function change(n:number) {
    setInput(String(size));
    if (!(n>=1 && n<=500 && n!==size)) return;
    const {recipe,guide,layoutFonts,setSizeVariantId} = useEditorStore.getState();
    if (!recipe.artwork_key || !recipe.layers.some(hasArtwork)) return onSize(String(n));
    if (!layoutFonts || !guide) return toast.info(en?"Wait for the model to load.":"請等待模型載入。");
    const ratio = n/size;
    const scaled = scaleLayers(recipe.layers,ratio);
    const fitted = reflow(scaled,l=>guide(l,ratio),layoutFonts.fonts);
    if (!fitted) return toast.warning(en?"No safe layout. Size unchanged. Try a larger size or shorter text.":"未找到安全排版，已保留原尺寸。請試較大尺寸或縮短文字。");
    setSizeVariantId(String(n),ratio,fitted);
    if (fitted.some((l,i)=>l!==scaled[i])) toast.success(en?"Layout adjusted to fit "+n+" mm":"已按 "+n+" mm 重新排版");
  }
  function reset() {
    if (!window.confirm(en?"Reset size, finish, colours and layers for this design? You can undo this.":"還原此設計的尺寸、表面處理、顏色及圖層？可使用復原撤銷。")) return;
    const state=useEditorStore.getState();
    if(state.isolatedPartIndex!=null) state.isolatePart(state.isolatedPartIndex);
    state.setEditorTool("select");
    state.loadRecipe(originalArtwork(product));
  }
  return <div className="space-y-3 text-xs">
    <button type="button" aria-label="Artwork" disabled={disabled} onClick={()=>{setOpen(true);setIntent("");setFailed(false);setCategory(current.chunks.length?"":"examples");setFilter("")}}
      className="flex w-full items-center gap-3 text-left disabled:opacity-50">
      <span className="h-16 w-16 shrink-0 rounded bg-stone-100"><Picture code={code} model={current}/></span>
      <span className="flex-1"><b className="break-words">{current.productName || "#"+current.id}</b><span className="block">{current.productCode} {current.sizeText}</span><span className="mt-1 block">{current.category}</span></span><ChevronRight size={16}/>
    </button>
    <div className="flex items-center justify-between gap-2">
      <span>{en?"Size (mm)":"尺寸 (mm)"}</span>
      <div className="flex items-center rounded border">
        <button className="h-8 w-8" type="button" aria-label={en?"Decrease size":"減小尺寸"} disabled={size<=1} onClick={()=>change(Math.max(1,+(size-1).toFixed(6)))}>−</button>
        <input className="w-16 border-x bg-transparent py-2 text-center tabular-nums" aria-label="Size (mm)" inputMode="decimal"
          value={input} onChange={e=>{const v=e.target.value;if(/^\d{0,3}(\.\d{0,6})?$/.test(v)){setInput(v)}}}
          onBlur={()=>change(+input)} onKeyDown={e=>{if(e.key==="Enter") e.currentTarget.blur()}}/>
        <button className="h-8 w-8" type="button" aria-label={en?"Increase size":"加大尺寸"} disabled={size>=500} onClick={()=>change(Math.min(500,+(size+1).toFixed(6)))}>+</button>
      </div>
    </div>
    <div className="flex justify-between gap-2 text-muted-foreground">
      <span>{en?"Scale":"比例"} {+(100*size/product.size_variants[0].size_primary_mm).toFixed(1)}%</span>
      <button type="button" className="flex items-center gap-1 underline" onClick={reset}><RotateCcw size={12}/>{en?"Reset design":"重設設計"}</button>
    </div>
    <Sheet open={open} onOpenChange={v=>{if(!busy){setOpen(v);setPending(null)}}}>
      <SheetContent className="flex w-full flex-col gap-3 sm:max-w-xl">
        <SheetHeader><SheetTitle>{en?"Choose artwork":"選擇產品"} · {results.length}</SheetTitle></SheetHeader>
        <label className="flex items-center gap-2 border-b pb-2"><Search size={16}/><input type="search" placeholder={en?"Number or category":"編號或分類"} value={filter} onChange={e=>setFilter(e.target.value)} className="min-w-0 flex-1 bg-transparent"/></label>
        <select className="border bg-background p-2 text-sm" aria-label={en?"Category":"分類"} value={category} onChange={e=>{setCategory(e.target.value);setIntent("")}}>
          <option value="">{en?"All categories":"全部分類"}</option>{Array.from(new Set(models.filter(m=>!m.pinnedOnly && m.chunks.length).map(m=>m.category))).map(c=><option key={c}>{c}</option>)}
          <option value="examples">{en?"Practice models":"示範模型"}</option>
        </select>
        {category!=="examples" && <div className="space-y-2">
          <p className="text-xs text-muted-foreground">{en?"Raised WINC + diamond · At displayed size":"浮雕試排 · WINC 與菱形 Logo · 按標示尺寸"}</p>
          <div className="flex flex-wrap gap-1">
            {([["","All","全部"],["text","Text","文字"],["front","Front text","正面文字"],["logo","Logo","Logo"],["joint","Pair · any face","圖文 · 各面"],["combined","Together","正面圖文"],["pending","Pending","待分析"],["adjust","Resize text layout","排字需調整"]] as const).map(([key,english,chinese])=>
              <button key={key} data-testid={"choose-"+key} type="button" onClick={()=>setIntent(key)} aria-pressed={intent===key}
                className="rounded-full border px-3 py-1 text-xs aria-pressed:bg-teal-900 aria-pressed:text-white">{en?english:chinese}</button>)}
          </div>
        </div>}
        {failed && <p role="alert">{en?"Could not switch. Please retry.":"未能切換，請重試。"}</p>}
        <p role="status" className="text-xs text-muted-foreground">{busy||pending?(en?"Opening…":"載入中…"):onSwitch?(en?"Choosing another product starts a new design.":"選擇另一款產品會建立新設計。"):null}</p>
        <div className="grid min-h-0 grid-cols-2 content-start gap-3 overflow-y-auto sm:grid-cols-3">
          {results.map(m=><button key={m.key} type="button" disabled={!!pending||busy||disabled} aria-pressed={m.key===current.key}
            className="rounded border bg-stone-50 p-2 text-left text-xs hover:border-stone-500 aria-pressed:border-black"
            onClick={()=>{setFailed(false);if(current.key===m.key)setOpen(false);else setPending(m.key)}}>
            <span className="block aspect-square"><Picture code={code} model={m}/></span><b className="break-words">{m.productName || "#"+m.id}</b><span className="block">{m.productCode} {m.sizeText}</span><span className="mt-1 block">{m.category}</span>
            <ArtworkFit model={m} en={en}/>
          </button>)}
          {!results.length && <p>{en?"No matches":"沒有相符產品"}</p>}
        </div>
      </SheetContent>
    </Sheet>
  </div>
}
