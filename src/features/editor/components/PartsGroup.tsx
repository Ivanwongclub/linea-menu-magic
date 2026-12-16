import { useEffect, useRef, useState, type RefObject } from "react";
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
  const [number,setNumber] = useState("");
  const report = useEditorStore((s) => s.partsReport);
  const hidden = useEditorStore(preview ? (s) => s.previewHiddenParts : selectHiddenGroups);
  const originalLettering = useEditorStore((s) => s.recipe.view.original_lettering === true);
  const toggleHiddenGroup = useEditorStore((s) => s.toggleHiddenGroup);
  const isolatePart = useEditorStore(s => s.toggleIsolatePart);
  const isolatedPart = useEditorStore(s => s.isolatedPartIndex);
  const renamePart = useEditorStore((s) => s.renamePart);
  const partNames = useEditorStore((s) => s.recipe.part_names);
  const inspection = display && !preview ? report?.inspection : undefined;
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
  const groups = (report?.groups ?? []).filter((group) => !marked.has(group.sourceIndex) && !grouped.has(group.index));
  const hiddenSet = new Set(hidden);
  const visiblePreviewCount = preview ? groups.filter((group) => !matchesPart(group, hiddenSet)).length : 0;
  const hiddenCount = groups.filter((group) => matchesPart(group, hiddenSet)).length + (originalLettering ? 0 : marked.size > 0 ? 1 : 0);

  const list = useRef<HTMLUListElement>(null);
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
    scroller.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      scroller.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
    // `window_` is deliberately not a dependency: measuring sets it, and
    // re-subscribing on every scroll tick would be the same listener again.
  }, [open, groups.length, scrollerRef]);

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

      {inspection && <ExplodedParts key={inspection.key} meshes={inspection.meshes} label={label}
        en={language==="en"} selected={Number(multiSelection.find(s=>s.kind==="part")?.id ?? 0)}
        onPick={index=>{
          const tool=useEditorStore.getState();
          if(isolatedPart!=null && isolatedPart!==index) isolatePart(isolatedPart);
          tool.setEditorTool("select");
          select({kind:"part",id:String(index)});
          setNumber(String(index+1));
          const row=groups.findIndex(g=>g.index===index);
          const scroller=scrollerRef.current;
          if(row>=0 && list.current && scroller) scroller.scrollTop+=list.current.getBoundingClientRect().top-scroller.getBoundingClientRect().top+row*DOCK_ROW_PX-scroller.clientHeight/2;
        }}/>}
      {display && !preview && groups.length > 1 && (
        <div className="flex items-center gap-2 py-2 text-xs">
          <input type="number" min={1} max={report?.groups.length} value={number}
            aria-label={language==="en"?"Part number":"部件編號"}
            className="min-w-0 flex-1 border border-border bg-transparent px-2 py-1"
            placeholder={"# 1 – "+report?.groups.length} onChange={e=>setNumber(e.target.value)} />
          <button type="button" className="border border-border px-2 py-1 disabled:opacity-40"
            disabled={!report?.groups.some(g=>g.index===Number(number)-1)}
            onClick={()=>{
              const index=Number(number)-1;
              useEditorStore.getState().setEditorTool("select");
              select({kind:"part",id:String(index)});
              if (isolatedPart!==index) isolatePart(index);
            }}>{language==="en"?"Focus":"單獨查看"}</button>
          {isolatedPart!=null && <button type="button" className="underline" onClick={()=>isolatePart(isolatedPart)}>
            {language==="en"?"Restore":"還原"}
          </button>}
        </div>
      )}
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
        {groups.length === 0 && markedGroupIndices.length === 0 && <li className="py-1 text-xs text-muted-foreground">{t(grouped.size ? "editor.groups.allPartsGrouped" : "editor.parts.empty")}</li>}
      </ul>
    </DockSection>
  );
}
