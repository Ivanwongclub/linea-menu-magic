import { finishTargets } from "../lib/partFinishes";
import {detailParts} from "../lib/detailParts";
import {StructureThumbnail} from "./StructureThumbnail";
import {describeParts,suggestedNames} from "../lib/structureProfile";
import {useStructure} from "../hooks/useStructure";
import { emptyRecipe } from "../lib/recipe";
import { structureSets } from "../lib/structureSets";
import { focusPart, useCanvasParts } from "../store/canvasParts";
import { SetFinishes } from "./SetFinishes";
import { PartSets } from "./PartSets";
import { readLibrary, toggleFavorite, visibleSets, type PartLibrary } from "../lib/partLibrary";
import { ComponentReview } from "./ComponentReview";
import { componentGroups } from "../lib/componentGroups";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { selectHiddenGroups, useEditorStore } from "../store/useEditorStore";
import { DOCK_ROW_PX, VIRTUALISE_ABOVE, rowWindow, type RowWindow } from "../lib/rowWindow";
import { DockSection } from "./workspace/DockSection";
import { partLabel } from "../lib/artworkInspection";
import { ExplodedParts } from "./ExplodedParts";
import { PartRow } from "./PartRow";
import { partDisplayName } from "../lib/partNames";
import { matchesPart } from "../lib/modelParts";

/**
 * Parts (Phase 6b R1), as the layers dock's third section since E2 U5: the
 * model's own OBJ groups, by name, each with show / hide. The product's marked
 * lettering is one row of its own — the staff-only toggle in the viewport
 * corner is gone, because this is the same question asked where the rest of the
 * model is listed.
 *
 * Collapsed by default (E2 §3.4 item 3). A buyer branding a button is not
 * shopping for `object_11`, and on the Polo this section is 33 of the dock's
 * 36 rows; past 50 rows only the ones in view are rendered at all.
 *
 * Hiding never deletes geometry: the hidden set lives in the recipe
 * (`hidden_groups`), rides autosave, and is read back for the spec sheet. A
 * hidden part is still measured — the ruler and the framing stay the whole
 * model's, as they have since 4j.
 */
export function PartsGroup({
  markedGroupIndices,
  open,
  onToggle,
  scrollerRef,
  libraryId,
  preview = false,
}: {
  markedGroupIndices: number[];
  open: boolean;
  onToggle: () => void;
  /** The dock's scroll box: what the window is measured against. */
  scrollerRef: RefObject<HTMLElement | null>;
  libraryId?: string;
  preview?: boolean;
}) {
  const { t, language } = useI18n();
  const display = useEditorStore(s => !!s.recipe.artwork_key && !s.localModel);
  const report = useEditorStore((s) => s.partsReport);
  const hidden = useEditorStore(preview ? (s) => s.previewHiddenParts : selectHiddenGroups);
  const originalLettering = useEditorStore((s) => s.recipe.view.original_lettering === true);
  const toggleHiddenGroup = useEditorStore((s) => s.toggleHiddenGroup);
  const isolatePart = useEditorStore(s => s.toggleIsolatePart);
  const isolatedPart = useEditorStore(s => s.isolatedPartIndex);
  const renamePart = useEditorStore((s) => s.renamePart);
  const partNames = useEditorStore((s) => s.recipe.part_names);
  const inspection = display && !preview ? report?.inspection : undefined;
  const finish = useEditorStore(s => s.recipe.finish_id);
  const meshes = inspection?.meshes;
  const recipe=useEditorStore(s=>s.recipe);
  // Text drags update the recipe every frame. Do not regroup thousands of
  // source meshes when only independent branding layers have changed.
  const {artwork_key,finish_id,part_finishes,part_colours,part_gradients,base_colour_hex,base_gradient,paint_groups,zones}=recipe;
  const paintLayers=paint_groups?.length?recipe.layers:undefined;
  const layout=useStructure(display&&!preview?artwork_key:undefined,meshes?.length??0);

  const structure=useMemo(()=>meshes?structureSets(meshes,{
    ...emptyRecipe(),artwork_key,finish_id,part_finishes,part_colours,part_gradients,base_colour_hex,base_gradient,paint_groups,zones,layers:paintLayers??[],
  },inspection?.rules,layout):[],[layout,meshes,inspection?.rules,artwork_key,finish_id,part_finishes,part_colours,part_gradients,base_colour_hex,base_gradient,paint_groups,zones,paintLayers]);
  const customNames=useMemo(()=>new Map(layout?.flatMap(g=>g.customType?g.indices.map(i=>[i,g.customType!] as const):[])),[layout]);
  const profile=useMemo(()=>meshes&&meshes.length>=64&&!layout?describeParts(meshes):null,[meshes,layout]);
  const suggested=useMemo(()=>profile?suggestedNames(profile,structure,language==="en"):[],[profile,structure,language]);
  const [inside,drill]=useState<{key:string;members:number[];name:string}|null>(null);
  const subset=inside?.key===inspection?.key && inside ? inside : null;
  const [raw,showRaw]=useState(false);
  const clusters = useMemo(() => meshes ? componentGroups(meshes) : [], [meshes]);
  const [local,setLocal] = useState(()=>{
    try {
      return {value:readLibrary(libraryId ? localStorage.getItem(libraryId) : null, meshes?.length ?? 0),error:false};
    } catch { return {value:readLibrary(null,0),error:true}; }
  });
  function save(value:PartLibrary) {
    if (!libraryId) return;
    try {
      localStorage.setItem(libraryId,JSON.stringify(value));
      setLocal({value,error:false});
    } catch { setLocal({value,error:true}); }
  }
  const library = local.value;
  const sets = useMemo(()=>visibleSets(library,clusters,language==="en"),[library,clusters,language]);
  const favorites = useMemo(()=>new Set(library.favorites),[library.favorites]);
  const [scope,setScope] = useState("");
  const [query,setQuery] = useState("");
  const detail = useMemo(()=>detailParts(meshes ?? [],layout),[meshes,layout]);
  const [filter, setFilter] = useState<"small"|"metal"|"trim"|"gem"|null>(null);
  const trDetail=(en:string,tw:string,cn:string)=>language==="en"?en:language==="zh-Hans"?cn:tw;
  useEffect(()=>{if(filter && !detail[filter].size)setFilter(null)},[detail,filter]);
  const scoped = scope==="favorites" ? library.favorites : sets.find(s=>s.id===scope)?.indices;
  const single = !!scoped?.length && !scope.startsWith("auto-");
  const reviewGroups = useMemo(()=>single && scoped ? [scoped] : clusters,[single,scoped,clusters]);
  function changeScope(key:string) {
    setFilter(null);
    drill(null);
    setScope(key);
    setQuery("");
    rangeAnchor.current=null;
    if (isolatedPart!=null) isolatePart(isolatedPart);
  }
  const label = (i:number) => partDisplayName(i, inspection?.meshes[i]
    ? customNames.has(i) ? "#"+(i+1)+" "+customNames.get(i) : detail.gem.has(i) ? "#"+(i+1)+" "+trDetail("Gemstone","飾石","饰石")
      : detail.metal.has(i) ? "#"+(i+1)+" "+trDetail("Metal","金屬","金属")
      : detail.trim.has(i) ? "#"+(i+1)+" "+trDetail("Other trim","其他裝飾","其他装饰")
      : partLabel(inspection.key,i,inspection.meshes[i],inspection.largest,language==="en")
    : report?.groups[i]?.name ?? "",partNames);
  const setOriginalLettering = useEditorStore((s) => s.setOriginalLettering);
  const select = useEditorStore((s) => s.select);
  const selectRange = useEditorStore(s => s.selectRange);
  const multiSelection = useEditorStore((s) => s.multiSelection);
  const matchedParts = useEditorStore((s) => s.matchedPartIndices);
  const hoveredPart = useEditorStore((s) => s.hoveredPartIndex);
  const setHoveredPart = useEditorStore((s) => s.setHoveredPart);
  useEffect(() => {
    if (!open) setHoveredPart(null);
    return () => setHoveredPart(null);
  }, [open, setHoveredPart]);

  const paintGroups = useEditorStore(s => s.recipe.paint_groups);
  const grouped = new Set(preview ? [] : (paintGroups ?? []).flatMap(group => group.members.filter(member => member.kind === "part").map(member => Number(member.id))));
  const marked = new Set(markedGroupIndices);
  const ungrouped = (report?.groups ?? []).filter((group) => !marked.has(group.sourceIndex) && !grouped.has(group.index));
  const available = new Set(ungrouped.map(g=>g.index));
  const term = query.trim().toLowerCase();
  const allowed = subset ? new Set(subset.members) : scoped && new Set(scoped);
  const groups = inspection ? ungrouped.filter(g => (!filter || detail[filter].has(g.index)) && (!allowed || allowed.has(g.index)) &&
    (!term || (/^#?\d+$/.test(term) ? String(g.index+1) === term.replace(/^#/, "") : label(g.index).toLowerCase().includes(term)))) : ungrouped;
  const batch = filter && report ? finishTargets(recipe,report.groups,groups.map(g=>g.index)) : [];
  function selectResults(ids:number[]) {
    useCanvasParts.setState({focus:null,cycle:null});
    useEditorStore.getState().setEditorTool("select");
    if (isolatedPart!=null) isolatePart(isolatedPart);
    select(null);
    selectRange(ids.map(index=>({kind:"part",id:String(index)})));
  }
  const compact=!filter && structure.length>0 && !subset && !raw && !scope && !term;
  const selectedType = (["gem","metal","trim"] as const).find(k=>
    multiSelection.length>0 && multiSelection.every(m=>m.kind==="part" && detail[k].has(Number(m.id))));
  const selectedParts=new Set(multiSelection.flatMap(m=>m.kind==="part"?[Number(m.id)]:[]));
  const selectedId = multiSelection.find(item=>item.kind==="part")?.id;
  const focusIndex = groups.length === 1 ? groups[0].index : groups.find(g=>String(g.index)===selectedId)?.index;
  function focusLayer() {
    if (focusIndex == null) return;
    useEditorStore.getState().setEditorTool("select");
    select({kind:"part",id:String(focusIndex)});
    if (isolatedPart!==focusIndex) isolatePart(focusIndex);
  }
  const hiddenSet = new Set(hidden);
  const visiblePreviewCount = preview ? groups.filter((group) => !matchesPart(group, hiddenSet)).length : 0;
  const hiddenCount = groups.filter((group) => matchesPart(group, hiddenSet)).length + (originalLettering ? 0 : marked.size > 0 ? 1 : 0);

  const list = useRef<HTMLUListElement>(null);
  const filterBar = useRef<HTMLDivElement>(null);
  const rangeAnchor = useRef<number | null>(null);
  const [window_, setWindow] = useState<RowWindow>(() => rowWindow(0, 0, 0));

  const reveal = useCanvasParts(s=>s.reveal);
  useEffect(()=>{
    if (!inspection || !reveal) return;
    if (compact) { showRaw(true); return; }
    if (!open) { onToggle(); return; }
    const position=groups.findIndex(g=>g.index===reveal.index);
    if (position<0 && ungrouped.some(g=>g.index===reveal.index)) {
      setFilter(null);
      setQuery("");
      drill(null);
      setScope("");
      return;
    }
    const box=scrollerRef.current;
    const ul=list.current;
    if (position>=0 && box && ul) {
      // The row may not exist yet. Move the virtual window by its measured offset.
      const y=ul.getBoundingClientRect().top-box.getBoundingClientRect().top+position*DOCK_ROW_PX;
      if (y<0 || y+DOCK_ROW_PX>box.clientHeight) box.scrollTop+=y-(box.clientHeight-DOCK_ROW_PX)/2;
    }
    useCanvasParts.setState({reveal:null});
  },[compact,inspection,reveal,open,groups,ungrouped,onToggle,scrollerRef]);

  // The list's place in the dock's scroll box, remeasured as it moves. Read
  // from rects rather than offsets: the rows sit several boxes deep in the
  // section, and only the two rectangles matter.
  useEffect(() => {
    const scroller = scrollerRef.current;
    // A list short enough to render whole has nothing to measure: no listener,
    // and no re-render on every scroll tick of the dock.
    if (!open || !scroller || groups.length <= VIRTUALISE_ABOVE) {
      setWindow(rowWindow(groups.length, 0, 0));
      return;
    }
    const measure = () => {
      if (!list.current) return;
      const box = scroller.getBoundingClientRect();
      const next = rowWindow(groups.length, box.top - list.current.getBoundingClientRect().top, box.height);
      setWindow((current) => (current.start === next.start && current.end === next.end ? current : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    Array.from(scroller.children).forEach(child => observer.observe(child));
    scroller.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
    // `window_` is deliberately not a dependency: measuring sets it, and
    // re-subscribing on every scroll tick would be the same listener again.
  }, [open, groups.length, scrollerRef, scope, query, compact]);

  return (
    <DockSection
      testId="parts-group"
      toggleTestId="parts-toggle"
      title={t(grouped.size ? "editor.groups.ungroupedParts" : "editor.parts.title")}
      count={compact?structure.length:groups.length + (markedGroupIndices.length > 0 ? 1 : 0)}
      open={open}
      onToggle={onToggle}
      summary={(!display || hiddenCount>0) && (
        <span className="ml-auto shrink-0 text-[11px] text-muted-foreground" data-testid="parts-summary">
          {hiddenCount > 0 ? t("editor.parts.hiddenCount", { count: hiddenCount }) : t("editor.parts.allShown")}
        </span>
      )}
    >
      {/* The factory's own lettering is the recipe's, not one of the model's
          parts, so it sits above the windowed rows and is never one of them. */}
      {markedGroupIndices.length > 0 && (
        <ul className="border-t border-border">
          <PartRow
            testId="part-row-lettering"
            name={t("editor.parts.originalLettering")}
            detail={t("editor.parts.groupCount", { count: markedGroupIndices.length })}
            visible={originalLettering}
            onToggle={() => setOriginalLettering(!originalLettering)}
          />
        </ul>
      )}

      {inspection && (single || clusters.length>1) && <ComponentReview meshes={inspection.meshes} groups={reviewGroups}
        names={reviewGroups.map((_,i)=>sets.find(s=>s.id===(single?scope:"auto-"+i))?.name ?? (language==="en"?"Favorites":"收藏"))}
        en={language==="en"} finish={finish ?? ""} onInspect={index=>{
          changeScope(single?scope:"auto-"+index);
          requestAnimationFrame(()=>filterBar.current?.scrollIntoView({block:"nearest"}));
        }}/>}
      {inspection && <ExplodedParts key={inspection.key} meshes={inspection.meshes} label={label}
        en={language==="en"} selected={Number(multiSelection.find(s=>s.kind==="part")?.id ?? 0)}
        onPick={index=>{
          const tool=useEditorStore.getState();
          if(isolatedPart!=null && isolatedPart!==index) isolatePart(isolatedPart);
          tool.setEditorTool("select");
          select({kind:"part",id:String(index)});
          showRaw(true);setScope("");
          setQuery("");
          const row=ungrouped.findIndex(g=>g.index===index);
          const scroller=scrollerRef.current;
          if(row>=0 && list.current && scroller) scroller.scrollTop+=list.current.getBoundingClientRect().top-scroller.getBoundingClientRect().top+row*DOCK_ROW_PX-scroller.clientHeight/2;
        }}/>}
      {inspection && libraryId && ungrouped.length > 0 && <div ref={filterBar} className="space-y-1 pt-1">
        <PartSets en={language==="en"} {...{scope,changeScope,sets,library,save,label}}
          indices={ungrouped.map(g=>g.index)}
          selected={multiSelection.filter(m=>m.kind==="part").map(m=>Number(m.id)).filter(i=>available.has(i))}/>
        <SetFinishes meshes={inspection.meshes} artwork={inspection.key} en={language==="en"}
          {...{sets,scope,changeScope}} favorites={library.favorites}/>
        {local.error && <p role="status" className="text-xs text-amber-800">{language==="en"?"Browser storage unavailable. Changes may be temporary.":"未能讀寫瀏覽器資料，變更可能只在本頁生效。"}</p>}
        <div className="flex items-center gap-1 pb-2 text-xs">
          <input type="search" value={query} aria-label={language==="en"?"Search layers":"搜尋圖層"}
            placeholder={language==="en"?"Search name or #":"搜尋名稱或編號"}
            className="h-8 min-w-0 flex-1 rounded border bg-background px-2"
            onKeyDown={e=>{if (e.key==="Enter" && !e.nativeEvent.isComposing) focusLayer()}}
            onChange={e=>{setQuery(e.target.value);rangeAnchor.current=null}}/>
          {focusIndex!=null && focusIndex!==isolatedPart && <button type="button" className="rounded border p-2" onClick={focusLayer}>
            {language==="en"?"Isolate":"單獨查看"}</button>}
          {isolatedPart!=null && <button type="button" className="p-1 underline" onClick={()=>isolatePart(isolatedPart)}>
            {language==="en"?"Restore":"還原"}
          </button>}
        </div>
      </div>}
      {(Object.values(detail).some(set=>set.size)) && <div className="flex flex-wrap gap-1 py-1 text-xs">
        {(["gem","metal","trim","small"] as const).map(kind=>{
          const count=ungrouped.filter(g=>detail[kind].has(g.index)).length;
          return count ? <button key={kind} type="button" data-testid={"detail-"+kind}
            className="rounded border px-2 py-1.5 aria-pressed:bg-teal-800 aria-pressed:text-white"
            aria-pressed={filter===kind} onClick={()=>{
              changeScope(""); showRaw(false); setFilter(filter===kind?null:kind);
            }}>{kind==="gem"?trDetail("Gemstones","飾石","饰石"):kind==="small"?trDetail("Small parts","細小部件","细小部件"):kind==="metal"?trDetail("Metal","金屬","金属"):trDetail("Other trim","其他裝飾","其他装饰")} · {count}</button> : null;
        })}
        {filter && <button type="button" data-testid="select-details" disabled={!batch.length}
          className="w-full rounded bg-teal-900 py-2 text-white disabled:opacity-50" onClick={()=>{
            selectResults(batch);
          }}>{trDetail("Select editable results","選取可編輯結果","选取可编辑结果")} · {batch.length}</button>}
        {!filter && detail.gem.size>0 && report && <button type="button" data-testid="box-gems" className="border rounded px-2 py-1" onClick={()=>{
          changeScope(""); setFilter("gem");
          const ids=finishTargets(recipe,report.groups,[...detail.gem]);
          useEditorStore.getState().setEditorTool("select");
          useCanvasParts.setState({box:true,brandingBox:false,menu:null,cycle:null,boxScope:{key:inspection!.key,ids}});
        }}>{trDetail("Box gemstones","框選飾石","框选饰石")}</button>}
        {filter && batch.length>0 && <button type="button" className="border rounded px-2 py-1" data-testid="box-results" onClick={()=>{
          useEditorStore.getState().setEditorTool("select");
          useCanvasParts.setState({box:true,brandingBox:false,menu:null,cycle:null,boxScope:{key:inspection!.key,ids:batch}});
        }}>{trDetail("Box within results","框選篩選結果","框选筛选结果")}</button>}
        {selectedType && report && <button type="button" data-testid="same-type" className="border rounded px-2 py-1" onClick={()=>{
          changeScope(""); setFilter(selectedType);
          selectResults(finishTargets(recipe,report.groups,[...detail[selectedType]]));
        }}>{trDetail("Select same type","選取同類","选取同类")}</button>}
      </div>}
      {!!structure.length && !filter && !term && !scope && <div className="space-y-1 py-1" data-testid="structure-sets">
        <button type="button" className="w-full rounded border bg-teal-50 p-2 text-xs text-teal-950" data-testid="toggle-source" onClick={()=>{drill(null);showRaw(subset ? false : !raw)}}>
          {subset ? "← "+subset.name : <>{language==="en"?"Structure":"結構"} {structure.length} · {language==="en"?"Source":"原件"} {meshes?.length} · {raw?(language==="en"?"Group":"分組"):(language==="en"?"Expand":"展開")}</>}
        </button>
        {compact&&structure.map(({indices,name,column,row,scoped},i)=>{
          const members=indices.filter(n=>available.has(n));
          const en=language==="en";
          const position=(en?["Upper ","","Lower "]:["上","","下"])[row]+(en?["left","centre","right"]:["左","中","右"])[column];
          const groupName=name??suggested[i]?.name??(i+1+" · "+position);
          return <div className="flex items-stretch gap-1" key={indices[0]}>
          <button type="button" disabled={!members.length} data-testid="structure-set"
            className="flex min-w-0 flex-1 gap-1 items-center justify-between rounded border px-1 py-1 text-xs hover:bg-teal-50 aria-pressed:bg-teal-100"
            aria-pressed={!!members.length&&members.every(n=>selectedParts.has(n))}
            onClick={()=>{useEditorStore.getState().setEditorTool("select");select(null);selectRange(members.map(n=>({kind:"part",id:String(n)})))}}>
            {meshes&&<StructureThumbnail meshes={meshes} indices={indices}/>}
            <span className="min-w-0 flex-1 break-words text-left">{name??suggested[i]?.name??(i+1+" · "+position)} {scoped?(en?"· Process":"· 加工區"):""}</span><span>× {members.length}</span>
          </button>
          <button type="button" className="rounded border px-2 text-xs hover:bg-teal-50" data-testid="open-structure-parts"
            disabled={!members.length}
            onClick={()=>{
              useEditorStore.getState().setEditorTool("select");
              select(null);rangeAnchor.current=null;
              if(isolatedPart!=null) isolatePart(isolatedPart);
              drill({key:inspection.key,members,name:groupName});
              if(scrollerRef.current)scrollerRef.current.scrollTop=0;
            }}>{en?"Parts ›":"逐件 ›"}</button>
          </div>;
        })}
      </div>}
      <ul hidden={compact}
        ref={list}
        className="border-t border-border"
        data-testid="parts-list"
        data-rows={groups.length}
        data-virtualised={window_.virtualised}
        data-window={`${window_.start}-${window_.end}`}
      >
        {window_.padTopPx > 0 && <li aria-hidden="true" style={{ height: window_.padTopPx }} />}
        {!compact && groups.slice(window_.start, window_.end).map((group) => (
          <PartRow
            key={group.index}
            testId="part-row"
            favorite={favorites.has(group.index)}
            onFavorite={inspection && libraryId ? ()=>save(toggleFavorite(library,group.index)) : undefined}
            index={group.index}
            geometry={inspection?.meshes[group.index]?.geometry}
            name={preview ? group.name : inspection ? label(group.index) : partDisplayName(group.index, group.name, partNames)}
            detail={display ? "" : t("editor.parts.faceCount", { count: group.faces })}
            visible={!matchesPart(group, hiddenSet)}
            selected={multiSelection.some(item => item.kind === "part" && Number(item.id) === group.index) || (!preview && matchedParts.includes(group.index))}
            hovered={hoveredPart === group.index}
            onHover={() => setHoveredPart(!matchesPart(group, hiddenSet) ? group.index : null)}
            onHoverEnd={() => {
              if (useEditorStore.getState().hoveredPartIndex === group.index) setHoveredPart(null);
            }}
            onSelect={(event) => {
              const tool = useEditorStore.getState();
              const target = { kind: "part" as const, id: String(group.index) };
              if (preview) {
                tool.setEditorTool("select");
                rangeAnchor.current = group.index;
                select(target);
                return;
              }
              const additive = event.metaKey || event.ctrlKey || (display && tool.partAdditive);
              const toolActive = tool.eyedropperArmed || tool.paintBucketArmed || tool.eraserArmed || tool.sameColourArmed || tool.isolateToolArmed;
              if (event.shiftKey && !toolActive) {
                const selectedAnchor = tool.selection?.kind === "part" ? Number(tool.selection.id) : null;
                const anchor = selectedAnchor ?? rangeAnchor.current ?? group.index;
                const from = groups.findIndex(item => item.index === anchor);
                const to = groups.findIndex(item => item.index === group.index);
                if (from >= 0 && to >= 0) selectRange(groups.slice(Math.min(from, to), Math.max(from, to) + 1).map(item => ({ kind: "part" as const, id: String(item.index) })));
                else select(target, true);
              } else if (additive || toolActive) { rangeAnchor.current = group.index; select(target, additive); }
              else {
                // A click on a canvas-selected row must keep the target for the next finish edit.
                if (isolatedPart!=null && isolatedPart!==group.index) isolatePart(isolatedPart);
                rangeAnchor.current = group.index;
                select(target);
              }
            }}
            onDoubleSelect={() => { if (inspection) {focusPart(group.index);return} if (preview) useEditorStore.getState().setEditorTool("select"); select({ kind: "part", id: String(group.index) }); }}
            onToggle={() => toggleHiddenGroup(group.index, preview)}
            isolated={preview ? visiblePreviewCount === 1 && !matchesPart(group, hiddenSet) && hiddenSet.size > 0 : isolatedPart === group.index}
            onIsolate={() => preview ? useEditorStore.getState().isolatePart(group.index, true) : isolatePart(group.index)}
            onRename={preview ? undefined : (name) => renamePart(group.index, name)}
          />
        ))}
        {window_.padBottomPx > 0 && <li aria-hidden="true" style={{ height: window_.padBottomPx }} />}
        {groups.length === 0 && markedGroupIndices.length === 0 && <li className="py-1 text-xs text-muted-foreground">{scope==="favorites" && !term && !favorites.size ? (language==="en"?"Star layers to see them here":"按圖層旁的星號加入收藏") : (term || scoped) ? (language==="en"?"No matching layers":"沒有相符圖層") : t(grouped.size ? "editor.groups.allPartsGrouped" : "editor.parts.empty")}</li>}
      </ul>
    </DockSection>
  );
}
