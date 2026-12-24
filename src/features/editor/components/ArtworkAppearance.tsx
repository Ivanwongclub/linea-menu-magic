import {permitted} from "../lib/productionPolicy";
import {StructureThumbnail} from "./StructureThumbnail";
import {RepairCopy} from "./RepairCopy";
import {reviewProduction} from "../lib/productionPolicy";
import { useEffect, useMemo, useRef, useState } from "react";
import { useCanvasParts } from "../store/canvasParts";
import { Check, Layers, RotateCcw } from "lucide-react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ArtworkFinishPicker } from "../../finishes/ArtworkFinishPicker";
import { finishMarketingName } from "../../finishes/finishAxisLine";
import { artworkScope } from "../lib/artworkScope";
import { displayFinishes } from "../lib/displayProduct";
import { useEditorStore } from "../store/useEditorStore";
import { useFinishTrial } from "../store/finishHover";
import { ModelColourControl } from "./ModelColourControl";
import { ColourPalette } from "./ColourPalette";

export function ArtworkAppearance({id}:{id?:string}) {
  const {language} = useI18n();
  const en = language==="en";
  const selection = useEditorStore(s=>s.selection);
  const multi = useEditorStore(s=>s.multiSelection);
  const recipe = useEditorStore(s=>s.recipe);
  const report = useEditorStore(s=>s.partsReport);
  const apply = useEditorStore(s=>s.styleSelection);
  const select = useEditorStore(s=>s.select);
  const [tab,setTab] = useState("finish");
  const section = useCanvasParts(s=>s.section);
  useEffect(()=>{
    if (!section) return;
    setTab(section.tab);
    panel.current?.scrollIntoView({block:"nearest"});
    useCanvasParts.setState({section:null});
  },[section]);
  const [picker,setPicker] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const scope = useMemo(()=>artworkScope(recipe,report?.groups ?? [],selection,multi),[recipe,report,selection,multi]);
  const trial = useFinishTrial(scope.indices);
  const {indices,whole,requested,mixed} = scope;
  const count = requested.length;
  const multiple = !whole && count>1;
  const key = whole ? "all" : requested.join(",");
  useEffect(()=>{
    setPicker(false);
    if (!whole && !mixed) panel.current?.scrollIntoView({block:"nearest"});
  },[key,whole,mixed]);
  const manufacturing=useEditorStore(s=>s.manufacturing);
  const warning=useEditorStore(s=>s.policyNotice);
  const activeGroups=manufacturing?.key===recipe.artwork_key?manufacturing?.groups??[]:[];
  const review=useMemo(()=>reviewProduction(recipe,activeGroups),[recipe,activeGroups]);
  const wanted=new Set(requested);
  const chosen=activeGroups.filter(g=>g.indices.some(i=>wanted.has(i)));
  const group=chosen.length===1 ? chosen[0] : undefined;
  const canColour=chosen.every(g=>permitted(g.policy,"colour"));
  const allowed=displayFinishes.filter(f=>chosen.every(g=>!g.policy || permitted(g.policy,"finish") && g.policy.finishes.includes(f.cyc_code)));
  const fixed=!canColour&&!allowed.length;
  const filteredBox=useCanvasParts(s=>s.box && !!s.boxScope);
  if (filteredBox) return <div className="p-3 text-sm" data-testid="await-box">
    {en?"Drag over matching parts to edit their appearance.":"請框選符合的部件，再調整外觀。"}
    <button type="button" className="underline p-2" onClick={()=>useCanvasParts.setState({box:false,boxScope:null})}>{en?"Cancel":"取消"}</button>
  </div>;
  if (mixed) return null;
  if(recipe.artwork_key && manufacturing?.key!==recipe.artwork_key)return <p role="status" className="p-2 text-xs">{en?"Loading design rules…":"載入設計規則中…"}</p>;
  const label = whole ? (en?"Whole model":"整體模型") : multiple ? (en?count+" selected":"已選 "+count+" 層") :
    (en?"Only #":"只改 #")+(requested[0]+1);
  const names = new Set(indices.map(i=>recipe.part_finishes?.[i] ?? recipe.finish_id));
  const active = names.size===1 ? [...names][0] : null;
  const current = displayFinishes.find(f=>f.id===active);
  const colours = new Set(indices.map(i=>recipe.part_colours?.[i] ?? recipe.base_colour_hex));
  const hex = colours.size===1 ? [...colours][0] : null;
  const painted = indices.some(i=>recipe.part_colours?.[i] || recipe.part_gradients?.[i]);
  const filled = painted || !!(recipe.base_colour_hex || recipe.base_gradient);
  const canReset = painted || indices.some(i=>recipe.part_finishes?.[i]) || (whole && filled);
  const skip = count-indices.length;
  const ready = !!indices.length && report?.inspection?.key===recipe.artwork_key;
  const choose = (finish:string)=>{
    trial.clear();
    apply({finish});
    setPicker(false);
  };
  return <div ref={panel} data-testid="artwork-appearance" data-count={indices.length} data-scope={whole?"all":multiple?"multi":"part"}
    className="overflow-hidden rounded-xl border border-teal-900/20 bg-white text-xs">
    <div className="flex items-center gap-2 bg-teal-950 px-3 py-3 text-white">
      <Layers size={15}/><strong aria-live="polite" data-testid="appearance-scope" className="mr-auto">{label}</strong>
      {multiple && group?.policy?.mode!=="linked" && selection && <button type="button" className="rounded border border-white/30 px-1.5 py-1" data-testid="only-active"
        onClick={()=>select(selection)}>{en?"Only":"只改"} #{Number(selection.id)+1}</button>}
      {!whole && <button type="button" className="rounded bg-white/15 px-2 py-1" data-testid="whole-model"
        onClick={()=>{useEditorStore.getState().setPartAdditive(false);select(null)}}>{en?"Whole model":"整體模型"}</button>}
    </div>
    <div className="space-y-3 p-3">
      {review && <p role="alert" className="text-amber-800">{en?"Review before saving · original design retained":"儲存前請覆核，原稿已保留"} · {review}</p>}
      {review&&<RepairCopy/>}
      {warning && <p role="alert" className="text-amber-800">{en?"This edit is restricted by production rules.":"生產規則限制了這項修改。"}</p>}
      {!whole && report?.inspection && !!requested.length && <div className="flex items-center gap-2">
        <StructureThumbnail meshes={report.inspection.meshes} indices={requested}/>
        <div className="break-words">{group?.policy?.mode==="linked"?"🔗 ":""}{group?.name??label}
          <div>{group?.customType || (group?.partType==="gem"?(en?"Gemstone":"飾石"):group?.partType==="metal"?(en?"Metal":"金屬"):group?.partType==="trim"?(en?"Other trim":"其他裝飾"):"")}</div>
        </div>
      </div>}
      {fixed && <p>{en?"Appearance locked. Select an editable group.":"外觀已鎖定，請選擇可編輯的組別。"}</p>}
      {skip>0 && <p role="status" className="text-amber-800">{en?"Editable":"可編輯"} {indices.length}/{count} · {en?"Hidden, locked or GP parts skipped":"略過隱藏、鎖定或 GP 部件"}</p>}
      {whole && canReset && <p className="text-stone-600">{en?"Whole-model edits replace individual styles.":"整體修改會取代各部件的個別設定。"}</p>}
      <div className="grid grid-cols-3 rounded-lg bg-stone-100 p-1">
        {["colour","finish","custom"].map((value,i)=><button key={value} type="button" data-testid={"style-"+value}
          disabled={value==="finish"?!allowed.length:!canColour} aria-pressed={tab===value} onClick={()=>setTab(value)}
          className="rounded-md py-2 font-medium text-stone-600 aria-pressed:bg-white aria-pressed:text-teal-950 aria-pressed:shadow-sm">
          {(en?["Colour","Finish","Custom"]:["顏色","表面處理","自訂"])[i]}</button>)}
      </div>
      <fieldset className="min-w-0 space-y-2 disabled:opacity-50" disabled={(tab==="finish"?!allowed.length:!canColour)||(!ready && (tab!=="custom" || multiple || !count))}>
        {tab==="finish" && <>
          <div className="grid grid-cols-5 gap-1">
            {allowed.map(f=><button key={f.id} type="button" data-testid={"style-finish-"+f.cyc_code}
              aria-label={f.cyc_code+" "+finishMarketingName(f,language)} title={finishMarketingName(f,language)}
              aria-pressed={active===f.id && !filled} {...trial.events(f.id)} onClick={()=>choose(f.id)}
              className="relative flex flex-col items-center rounded-md border border-transparent p-1 text-[10px] hover:border-teal-500 aria-pressed:border-teal-800 aria-pressed:bg-teal-50">
              <img className="aspect-square w-full max-w-12 rounded-full object-cover" alt="" src={f.swatch_url}/>
              {f.cyc_code}{active===f.id && !filled && <Check size={13} className="absolute right-0 top-0 rounded-full bg-teal-900 text-white"/>}
            </button>)}
          </div>
          <button data-testid="change-finish" className="flex w-full justify-between rounded-md border px-2 py-2" type="button" onClick={()=>setPicker(true)}>
            <span>{current?finishMarketingName(current,language):en?"Mixed":"混合"}</span><span>{en?"Browse":"更多"} ›</span>
          </button>
        </>}
        {tab==="colour" && <ColourPalette key={key} colours={[]} compact selectedId={null} custom={hex?{hex,pantone:null}:null}
          onSelect={()=>{}} onCustom={value=>apply({colour:value?.hex ?? null})}/>}
        {tab==="custom" && <ModelColourControl key={key} originalHex={current?.base_color_hex} sourceAppearance={false} global={whole}
          scope={{label,multiple,canReset:!!(painted || whole && filled),write:style=>apply(style,true)}}/>}
      </fieldset>
      {canReset && !fixed && ready && <button type="button" data-testid="style-reset" onClick={()=>apply({reset:true})}
        className="flex items-center gap-1 text-teal-900"><RotateCcw size={13}/>{whole?(en?"Clear overrides":"清除個別設定"):(en?"Use model style":"跟隨模型")}</button>}
    </div>
    <Sheet open={picker} onOpenChange={setPicker} modal={false}>
      <SheetContent side="bottom" overlay={false} className="flex h-[58dvh] flex-col md:inset-y-0 md:left-auto md:right-0 md:h-full md:max-w-md">
        <SheetHeader><SheetTitle>{label}</SheetTitle></SheetHeader>
        <div className="min-h-0 flex-1"><ArtworkFinishPicker artworkId={id} indices={indices} finishes={allowed}
          selectedId={active} onSelect={f=>choose(f.id)}/></div>
      </SheetContent>
    </Sheet>
  </div>;
}
