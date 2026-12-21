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
  preview = false,
}: {
  markedGroupIndices: number[];
  open: boolean;
  onToggle: () => void;
  /** The dock's scroll box: what the window is measured against. */
  scrollerRef: RefObject<HTMLElement | null>;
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
  const clusters = useMemo(() => meshes ? componentGroups(meshes) : [], [meshes]);
  const [scope, setScope] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const scoped = scope == null ? undefined : clusters[scope];
  const label = (i:number) => partDisplayName(i, inspection?.meshes[i]
    ? partLabel(inspection.key,i,inspection.meshes[i],inspection.largest,language==="en")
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
  const term = query.trim().toLowerCase();
  const allowed = scoped && new Set(scoped);
  const groups = inspection ? ungrouped.filter(g => (!allowed || allowed.has(g.index)) &&
    (!term || (/^#?\d+$/.test(term) ? String(g.index+1) === term.replace(/^#/, "") : label(g.index).toLowerCase().includes(term)))) : ungrouped;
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
  }, [open, groups.length, scrollerRef, scope, query]);

  return (
    <DockSection
      testId="parts-group"
      toggleTestId="parts-toggle"
      title={t(grouped.size ? "editor.groups.ungroupedParts" : "editor.parts.title")}
      count={groups.length + (markedGroupIndices.length > 0 ? 1 : 0)}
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

      {inspection && clusters.length>1 && <ComponentReview meshes={inspection.meshes} groups={clusters}
        en={language==="en"} finish={finish ?? ""} onInspect={index=>{
          setScope(index);
          setQuery("");
          rangeAnchor.current = null;
          requestAnimationFrame(()=>filterBar.current?.scrollIntoView({block:"nearest"}));
        }}/>}
      {inspection && <ExplodedParts key={inspection.key} meshes={inspection.meshes} label={label}
        en={language==="en"} selected={Number(multiSelection.find(s=>s.kind==="part")?.id ?? 0)}
        onPick={index=>{
          const tool=useEditorStore.getState();
          if(isolatedPart!=null && isolatedPart!==index) isolatePart(isolatedPart);
          tool.setEditorTool("select");
          select({kind:"part",id:String(index)});
          setScope(null);
          setQuery("");
          const row=ungrouped.findIndex(g=>g.index===index);
          const scroller=scrollerRef.current;
          if(row>=0 && list.current && scroller) scroller.scrollTop+=list.current.getBoundingClientRect().top-scroller.getBoundingClientRect().top+row*DOCK_ROW_PX-scroller.clientHeight/2;
        }}/>}
      {inspection && ungrouped.length > 1 && <div ref={filterBar} className="space-y-1 pt-1">
        {clusters.length>1 && <select data-testid="component-filter" className="h-8 w-full rounded border bg-background px-2 text-xs"
          aria-label={language==="en"?"Component":"部件分組"} value={scope ?? ""}
          onChange={e=>{setScope(e.target.value===""?null:Number(e.target.value));setQuery("");rangeAnchor.current=null}}>
          <option value="">{language==="en"?"All layers":"全部圖層"} · {ungrouped.length}</option>
          {clusters.map((items,i)=><option key={i} value={i}>{language==="en"?"Component":"部件"} {i+1} · {items.length}</option>)}
        </select>}
        <div className="flex items-center gap-1 pb-2 text-xs">
          <input type="search" value={query} aria-label={language==="en"?"Search layers":"搜尋圖層"}
            placeholder={language==="en"?"Search name or #":"搜尋名稱或編號"}
            className="h-8 min-w-0 flex-1 rounded border bg-background px-2"
            onKeyDown={e=>{if (e.key==="Enter" && !e.nativeEvent.isComposing) focusLayer()}}
            onChange={e=>{setQuery(e.target.value);rangeAnchor.current=null}}/>
          {focusIndex!=null && focusIndex!==isolatedPart && <button type="button" className="rounded border p-2" onClick={focusLayer}>
            {language==="en"?"Focus":"單獨查看"}</button>}
          {isolatedPart!=null && <button type="button" className="p-1 underline" onClick={()=>isolatePart(isolatedPart)}>
            {language==="en"?"Restore":"還原"}
          </button>}
        </div>
      </div>}
      <ul
        ref={list}
        className="border-t border-border"
        data-testid="parts-list"
        data-rows={groups.length}
        data-virtualised={window_.virtualised}
        data-window={`${window_.start}-${window_.end}`}
      >
        {window_.padTopPx > 0 && <li aria-hidden="true" style={{ height: window_.padTopPx }} />}
        {groups.slice(window_.start, window_.end).map((group) => (
          <PartRow
            key={group.index}
            testId="part-row"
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
              const additive = event.metaKey || event.ctrlKey;
              const toolActive = tool.eyedropperArmed || tool.paintBucketArmed || tool.eraserArmed || tool.sameColourArmed || tool.isolateToolArmed;
              if (event.shiftKey && !toolActive) {
                const selectedAnchor = tool.selection?.kind === "part" ? Number(tool.selection.id) : null;
                const anchor = rangeAnchor.current ?? selectedAnchor ?? group.index;
                const from = groups.findIndex(item => item.index === anchor);
                const to = groups.findIndex(item => item.index === group.index);
                if (from >= 0 && to >= 0) selectRange(groups.slice(Math.min(from, to), Math.max(from, to) + 1).map(item => ({ kind: "part" as const, id: String(item.index) })));
                else select(target, true);
              } else if (additive || toolActive) { rangeAnchor.current = group.index; select(target, additive); }
              else if (tool.multiSelection.length > 1 || tool.selection?.kind !== "part" || tool.selection.id !== target.id) { rangeAnchor.current = group.index; select(target); }
              else select(null);
            }}
            onDoubleSelect={() => { if (preview) useEditorStore.getState().setEditorTool("select"); select({ kind: "part", id: String(group.index) }); }}
            onToggle={() => toggleHiddenGroup(group.index, preview)}
            isolated={preview ? visiblePreviewCount === 1 && !matchesPart(group, hiddenSet) && hiddenSet.size > 0 : isolatedPart === group.index}
            onIsolate={() => preview ? useEditorStore.getState().isolatePart(group.index, true) : isolatePart(group.index)}
            onRename={preview ? undefined : (name) => renamePart(group.index, name)}
          />
        ))}
        {window_.padBottomPx > 0 && <li aria-hidden="true" style={{ height: window_.padBottomPx }} />}
        {groups.length === 0 && markedGroupIndices.length === 0 && <li className="py-1 text-xs text-muted-foreground">{(term || scoped) ? (language==="en"?"No matching layers":"沒有相符圖層") : t(grouped.size ? "editor.groups.allPartsGrouped" : "editor.parts.empty")}</li>}
      </ul>
    </DockSection>
  );
}
