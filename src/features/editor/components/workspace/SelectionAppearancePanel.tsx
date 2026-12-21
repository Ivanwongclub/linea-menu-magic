import { useEffect, useRef, useState } from "react";
import { partLabel } from "../../lib/artworkInspection";
import { ChevronUp, Focus, Palette, X } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useI18n } from "@/features/i18n/I18nProvider";
import { cn } from "@/lib/utils";
import { FinishSelectionPicker } from "@/features/finishes/FinishSelectionPicker";
import { FinishSwatch } from "@/features/finishes/FinishSwatch";
import { finishMarketingName } from "@/features/finishes/finishAxisLine";
import { usePublicFinishes } from "../../hooks/usePublicFinishes";
import { usePartAppearance } from "../../hooks/usePartAppearance";
import { useLogoSources } from "../../hooks/useLogoAssets";
import { DEFAULT_APPEARANCE, isLogoLayer, layerAppearance, type LayerAppearance } from "../../lib/recipe";
import { useEditorStore, type Selection } from "../../store/useEditorStore";
import { ModelColourControl } from "../ModelColourControl";
import { PaintGroupDetails } from "./PaintGroupsSection";
import { ZoneRegionControls } from "../branding/ZoneRegionControls";
import { CopyPartStyleButton } from "../CopyPartStyleButton";
import { useWorkspace } from "./WorkspaceContext";

interface Props {
  originalHex: string | null | undefined;
  sourceAppearance: boolean;
  active?: boolean;
}

/** Non-modal: selecting another part, orbiting and typing remain available. */
export function SelectionAppearancePanel({ active = true, ...props }: Props) {
  const selection = useEditorStore(s => s.selection);
  const artwork = useEditorStore(s=>!!s.recipe.artwork_key && !s.localModel);
  if (artwork && (!selection || selection.kind==="part")) return active ? <ArtworkSelectionBadge/> : null;
  return selection ? <SelectedAppearance key={`${selection.kind}:${selection.id}`} selection={selection} active={active} {...props} /> : null;
}

function SelectedAppearance({ selection, originalHex, sourceAppearance, active }: Props & { selection: Selection; active: boolean }) {
  const { t, language } = useI18n();
  const { wide, setTab } = useWorkspace();
  const autoRoutedSelection = useRef<string | null>(null);
  const recipe = useEditorStore(s => s.recipe);
  const parts = useEditorStore(s => s.partsReport?.groups);
  const { data: finishes = [] } = usePublicFinishes();
  const { appearance: partAppearance, changeAppearance: changePartAppearance } = usePartAppearance(selection.kind === "part" ? Number(selection.id) : null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const layer = selection.kind === "layer" ? recipe.layers.find(layer => layer.id === selection.id) : undefined;
  const zone = selection.kind === "zone" ? recipe.zones?.find(zone => zone.id === selection.id) : undefined;
  const part = selection.kind === "part" ? parts?.find(part => String(part.index) === selection.id) : undefined;
  const group = selection.kind === "group" ? recipe.paint_groups?.find(group => group.id === selection.id) : undefined;
  const logoSources = useLogoSources(recipe.layers);
  const raster = !!layer && logoSources[layer.id]?.kind === "raster";
  const appearance = layer ? layerAppearance(layer) : zone?.appearance ?? partAppearance;
  const selectedFinish = finishes.find(finish => finish.id === appearance.finish_id);
  const inspection = useEditorStore(s => s.partsReport?.inspection);
  const [expanded,setExpanded] = useState(false);
  const partName = part && inspection?.meshes[part.index]
    ? recipe.part_names?.[part.index] ?? partLabel(inspection.key,part.index,inspection.meshes[part.index],inspection.largest,language==="en")
    : part?.name;
  const name = group?.name ?? partName ?? zone?.name ?? (layer ? isLogoLayer(layer) ? t("editor.branding.logoLayer") : layer.content.value || t("editor.branding.emptyLayer") : "");

  useEffect(() => {
    // On phones the Properties dock is the editing surface; selecting an
    // object should reveal it without laying a card over the live model. Keep
    // the Layers dock open when selection came from focusing a text editor.
    if (wide) {
      autoRoutedSelection.current = null;
      return;
    }
    const selectionKey = `${selection.kind}:${selection.id}`;
    if (autoRoutedSelection.current === selectionKey) return;
    autoRoutedSelection.current = selectionKey;
    const active = document.activeElement;
    const editingText = active instanceof HTMLElement && active.matches("input, textarea, select, [contenteditable='true']");
    if (!editingText) setTab("properties");
  }, [selection.kind, selection.id, setTab, wide]);

  if (!active || (!part && !layer && !zone && !group)) return null;

  const changeAppearance = (patch: Partial<LayerAppearance>) => {
    const state = useEditorStore.getState();
    if (part) changePartAppearance(patch);
    else if (layer) {
      state.updateLayer(layer.id, { appearance: patch });
      state.commit();
    } else if (zone) {
      state.updateZone(zone.id, { appearance: { ...zone.appearance, ...patch } });
      state.commit();
    }
  };
  const clearSelection = () => {
    const state = useEditorStore.getState();
    state.setPaintZone(null);
    state.select(null);
  };
  if (((inspection && (part || layer?.kind==="text")) || layer?.placement.surfaceFit) && !expanded) return (
    <div className="absolute right-3 top-16 z-20 hidden items-center gap-2 rounded border bg-background px-3 py-2 text-xs shadow-sm lg:flex">
      <button type="button" className="flex items-center gap-2" data-testid="expand-appearance" onClick={()=>setExpanded(true)}>
        <Palette size={15}/><span className="max-w-28 truncate">{name}</span>{t("editor.quickAppearance.title")}
      </button>
      <button type="button" aria-label={t("editor.quickAppearance.close")} onClick={clearSelection}><X size={15}/></button>
    </div>
  );
  const customMaterial = !!appearance.finish_id || !!appearance.custom;

  return (
    <aside
      aria-label={t("editor.quickAppearance.title")}
      data-testid="selection-appearance-panel"
      data-kind={selection.kind}
      data-target-id={selection.id}
      className="absolute right-3 top-14 z-20 hidden max-h-[calc(100%_-_7rem)] w-64 max-w-[calc(100%_-_1.5rem)] overflow-y-auto border border-border bg-background p-4 shadow-lg lg:block lg:w-72"
      onPointerEnter={() => useEditorStore.getState().setHoveredPart(null)}
      onKeyDown={event => {
        if (event.key === "Escape" && !event.nativeEvent.isComposing && !pickerOpen) {
          event.stopPropagation();
          clearSelection();
        }
      }}
    >
      <div className="mb-3 flex items-start gap-2">
        <Palette className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={1.5} />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-medium text-foreground">{t("editor.quickAppearance.title")}</h3>
          <p className="truncate text-xs text-muted-foreground" title={name} data-testid="selection-appearance-name">{name}</p>
        </div>
        {(part || layer?.kind==="text") && inspection && <button type="button" aria-label={language==="en"?"Collapse":"收起"} onClick={()=>setExpanded(false)}><ChevronUp size={17}/></button>}
        <button type="button" onClick={clearSelection} data-testid="selection-appearance-close" aria-label={t("editor.quickAppearance.close")} title={t("editor.quickAppearance.close")} className="-mr-1 -mt-1 flex h-7 w-7 shrink-0 items-center justify-center text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline focus-visible:outline-1">
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </div>

      {part && <div className="mb-3"><CopyPartStyleButton index={part.index} /></div>}
      {part && <IsolatePartButton index={part.index} />}
      {zone && <div className="mb-3 border-b border-border pb-3"><ZoneRegionControls zone={zone} /></div>}
      <ModelColourControl originalHex={originalHex} sourceAppearance={sourceAppearance} />

      {group ? <PaintGroupDetails group={group} /> : <>
      <div className="mt-3 space-y-2 border-t border-border pt-3" data-testid="selection-material-control" data-finish-id={appearance.finish_id ?? ""} data-mode={appearance.mode}>
        <h4 className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">{t("editor.quickAppearance.material")}</h4>
        <div className="flex items-center gap-2">
          {selectedFinish ? <FinishSwatch finish={selectedFinish} className="h-9 w-9 shrink-0 border border-border" /> : <span className="h-9 w-9 shrink-0 border border-border bg-secondary" style={{ backgroundColor: appearance.custom?.hex ?? part?.materials?.[0]?.colour }} aria-hidden="true" />}
          <p className="min-w-0 flex-1 text-xs text-foreground" data-testid="selection-material-name">
            {selectedFinish ? finishMarketingName(selectedFinish, language) : appearance.custom?.hex ?? t(sourceAppearance && part ? "editor.panel.source" : "editor.quickAppearance.inherit")}
          </p>
        </div>
        {raster ? <p className="text-xs text-muted-foreground">{t("editor.appearance.rasterInk")}</p> : (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" data-testid="selection-material-change" onClick={() => setPickerOpen(true)} className="border border-foreground px-3 py-1.5 text-xs text-foreground transition-colors hover:bg-secondary">
              {t("editor.quickAppearance.changeMaterial")}
            </button>
            {customMaterial && !zone && <button type="button" data-testid="selection-material-reset" onClick={() => changeAppearance({ ...DEFAULT_APPEARANCE })} className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">{t("editor.quickAppearance.resetMaterial")}</button>}
          </div>
        )}
        <p className="text-[11px] leading-relaxed text-muted-foreground">{t("editor.quickAppearance.hint")}</p>
      </div>

      <Sheet open={pickerOpen} onOpenChange={setPickerOpen} modal={false}>
        <SheetContent side="bottom" overlay={false} className="flex h-[58dvh] max-h-[58dvh] w-full flex-col overflow-y-auto md:inset-y-0 md:bottom-auto md:left-auto md:right-0 md:h-full md:max-h-full md:max-w-xl md:border-l md:border-t-0">
          <SheetHeader><SheetTitle>{t("editor.quickAppearance.pickMaterial", { name })}</SheetTitle></SheetHeader>
          <div className="mt-4 min-h-0 flex-1" data-testid="selection-material-picker">
            <FinishSelectionPicker finishes={finishes} selectedId={appearance.finish_id} onSelect={finish => {
              changeAppearance({ mode: finish.process?.code === "PAINT" ? layer && layer.relief?.type === "printed" ? "printed" : "paint" : "plated", finish_id: finish.id, custom: null, source_finish_id: undefined, source_finish_mode: undefined, colour_hex: undefined, gradient: undefined });
              setPickerOpen(false);
            }} />
          </div>
        </SheetContent>
      </Sheet>
      </>}
    </aside>
  );
}

function IsolatePartButton({ index }: { index: number }) {
  const { t } = useI18n();
  const isolating = useEditorStore((s) => s.isolatedPartIndex === index);
  const toggleIsolatePart = useEditorStore((s) => s.toggleIsolatePart);
  return (
    <button
      type="button"
      data-testid="selection-isolate"
      aria-pressed={isolating}
      onClick={() => toggleIsolatePart(index)}
      className={cn(
        "mb-3 flex w-full items-center justify-center gap-1.5 border px-3 py-2 text-sm",
        isolating ? "border-foreground bg-background text-foreground" : "border-foreground bg-foreground text-background",
      )}
    >
      <Focus className="h-4 w-4" strokeWidth={1.5} />
      {t(isolating ? "editor.parts.showAll" : "editor.parts.isolate")}
    </button>
  );
}

function ArtworkSelectionBadge() {
  const {language} = useI18n();
  const en = language==="en";
  const hover = useEditorStore(s=>s.hoveredPartIndex);
  const selection = useEditorStore(s=>s.selection);
  const multi = useEditorStore(s=>s.multiSelection);
  const additive = useEditorStore(s=>s.partAdditive);
  const {wide,setTab} = useWorkspace();
  const count = multi.length || (selection ? 1 : 0);
  useEffect(()=>{
    if (!wide && selection && !additive) setTab("properties");
  },[wide,selection,additive,setTab]);
  if (!count && hover==null && !additive) return null;
  return <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center">
    <div data-testid="canvas-scope" className="flex items-center gap-2 rounded-full border bg-white/95 px-3 py-1.5 text-xs font-medium shadow-sm">
      {hover!=null && <span className="text-amber-800">{en?"Hover":"指向"} #{hover+1}</span>}
      {count>0 && <span className="text-teal-900">{count===1 ? (en?"Selected #":"已選 #")+(Number(selection?.id)+1) : en?count+" selected":"已選 "+count+" 層"}</span>}
      {additive && <span className="text-teal-800">{en?"Multi-select":"多選"}</span>}
      {!!count && <button type="button" className="pointer-events-auto border-l pl-2" data-testid="clear-artwork-selection"
        onClick={()=>{const s=useEditorStore.getState();s.setPartAdditive(false);s.select(null)}}>
        {en?"Clear":"清除"}</button>}
    </div>
  </div>;
}
