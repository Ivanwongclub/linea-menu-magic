import { ArtworkAppearance } from "./ArtworkAppearance";
import { ArtworkControls } from "./ArtworkControls";
import { useEditorStore } from "../store/useEditorStore";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useI18n } from "@/features/i18n/I18nProvider";
import { useCatalogueEditorStatus } from "@/features/admin/hooks/useCatalogueEditorStatus";
import { Aperture, ArrowUpRight } from "lucide-react";
import { FinishSwatch } from "@/features/finishes/FinishSwatch";
import { ArtworkFinishPicker } from "../../finishes/ArtworkFinishPicker";
import { FinishSelectionPicker } from "@/features/finishes/FinishSelectionPicker";
import { finishAxisLine, finishMarketingName } from "@/features/finishes/finishAxisLine";
import { tradeLigne } from "../lib/ligne";
import { processThresholds } from "../lib/manufacturing";
import { LayersDock } from "./workspace/LayersDock";
import { PropertiesPanel } from "./workspace/PropertiesPanel";
import { ManufacturingLines } from "./ManufacturingStrip";
import { useCanvasParts } from "../store/canvasParts";
import { showsTab, useWorkspace } from "./workspace/WorkspaceContext";
import { OutputDock, type OutputSection } from "./workspace/OutputDock";
import { VersionsSection } from "./workspace/VersionsSection";
import { SavedDesignsSection } from "./workspace/SavedDesignsSection";
import type { PickerFinish } from "../hooks/useFinishOptions";
import type { EditorColour, EditorProduct, EditorSizeVariant } from "../hooks/useEditorProduct";
import { ModelColourControl } from "./ModelColourControl";
import { OutlineModule } from "./OutlineModule";
import { ColourPalette } from "./ColourPalette";

interface EditorPanelProps {
  product: EditorProduct;
  pendingSave?: boolean;
  onSwitchArtwork?: (product:EditorProduct)=>Promise<void>;
  artworkOptions?: import("../lib/displayGeometry").DisplayModel[];
  sizeVariantId: string | null;
  onSizeVariantChange: (id: string) => void;
  finishOptions: PickerFinish[];
  selectedFinish: PickerFinish | null;
  onSelectFinish: (finish: PickerFinish) => void;
  selectedColour: EditorColour | null;
  colours: EditorColour[];
  onSelectColour: (colour: EditorColour) => void;
  localModelName?: string;
  appearanceMode?: "source" | "finish" | "colour";
  onAppearanceModeChange?: (mode: "source" | "finish" | "colour") => void;
  /** Phase 7: the design versions belong to. Null on the anonymous `/new` path, which has nothing to version yet. */
  designId?: string | null;
  alternateModel?: boolean;
  /** Active catalogue model binding, including an alternate format, for version snapshots. */
  modelStoragePath?: string | null;
  modelScaleFactor?: number | null;
  selectedSizeVariant?: EditorSizeVariant | null;
  hasPinnedVersion?: boolean;
  onUseCurrentBindings?: () => void;
}

/** `group` is what a scenario looks for: the heading is copy, and copy changes (E2 U3). */
function PanelGroup({ group, title, children }: { group: string; title: string; children?: ReactNode }) {
  return (
    <div className="border border-border p-4 space-y-3" data-testid="panel-group" data-group={group}>
      <h3 className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">{title}</h3>
      {children}
    </div>
  );
}

function formatSize(v: EditorSizeVariant): string {
  if (v.size_label) return v.size_label;
  const mm = Number(v.size_primary_mm.toFixed(2));
  // Ligne is a button measurement — suppressed on labelled, non-round hardware (R3).
  const ligne = !v.size_label && v.size_ligne != null ? ` (${tradeLigne(v.size_ligne)}L)` : "";
  return `${mm}mm${ligne}`;
}

/**
 * The groups a buyer decides in order (axis-design §7). Since E2 U4 the panel
 * owns none of its own geometry — width, side, scroll and borders belong to
 * `WorkspaceShell`, which is what the buyer moves around.
 */
function placementHost(host:HTMLDivElement|null) { useCanvasParts.setState({host}); }

export function EditorPanel({
  product,
  pendingSave, onSwitchArtwork,
  artworkOptions,
  sizeVariantId,
  onSizeVariantChange,
  finishOptions,
  selectedFinish,
  onSelectFinish,
  selectedColour,
  colours,
  onSelectColour,
  localModelName,
  appearanceMode,
  onAppearanceModeChange,
  designId = null,
  alternateModel = false,
  modelStoragePath,
  modelScaleFactor,
  selectedSizeVariant,
  hasPinnedVersion = false,
  onUseCurrentBindings,
}: EditorPanelProps) {
  const artwork = !!artworkOptions && !localModelName;
  const { isEditor } = useCatalogueEditorStatus();
  const Picker = artwork ? ArtworkFinishPicker : FinishSelectionPicker;

  const activeModel = artworkOptions?.find(m=>m.key===product.id.slice(8) && m.chunks.length);
  const { t, language } = useI18n();
  const modelSizeMm = useEditorStore((s) => s.modelSizeMm);
  const [pickerOpen, setPickerOpen] = useState(false);
  // E2 U11: on a phone this column is a sheet with three segments, so each
  // part of it renders only when its segment is showing. On a desk `showsTab`
  // is true for all three and the panel is the column it has always been.
  const workspace = useWorkspace();
  const layers = useEditorStore((s) => s.recipe.layers);
  const selected = useEditorStore(s => s.selection);
  const draft = useEditorStore(s => s.zoneDraft?.id);
  const multiple = useEditorStore(s => s.multiSelection.length > 1);
  const subject = draft ?? (selected && selected.kind + "/" + selected.id);
  const onlyLayers = useEditorStore(s=>s.multiSelection.every(i=>i.kind==="layer"));
  const contextual = onlyLayers && artwork && !alternateModel && !!subject && !draft && selected?.kind === "layer";
  const [section, setSection] = useState<"layout" | "style" | "product">("layout");
  const showLayout = section === "layout" || (!workspace.wide && section === "product");
  const panel = useRef<HTMLDivElement>(null);
  const en = language === "en";
  useEffect(() => {
    setSection("layout");
    if (artwork && subject) panel.current?.parentElement?.scrollTo({ top: 0 });
  }, [artwork, subject, multiple]);
  const baseColour = useEditorStore(s => s.recipe.base_colour);
  const baseHex = useEditorStore(s => s.recipe.base_colour_hex);
  const setBaseColour = useEditorStore((s) => s.setBaseColour);
  const selectedVariant = selectedSizeVariant !== undefined ? selectedSizeVariant : product.size_variants.find((v) => v.id === sizeVariantId) ?? null;
  const local = !!localModelName;
  const fixture = useEditorStore(s => s.partsReport?.fixture);
  const isMetal = appearanceMode ? appearanceMode === "finish" : product.is_metal;
  const sourceAvailable = useEditorStore((s) => !!s.partsReport?.hasSourceAppearance);
  const sourceColour = useEditorStore((s) => s.partsReport?.groups[0]?.materials?.[0]?.colour);
  const materialMode = local || product.is_metal ? "finish" : "colour";
  const originalColour = appearanceMode === "source" ? sourceColour : isMetal ? selectedFinish?.base_color_hex ?? selectedFinish?.hex_approx : selectedColour?.hex;
  const materialWarnings = useEditorStore((s) => s.partsReport?.materialWarnings);
  const materialFiles = useEditorStore((s) => s.modelMaterialOverride?.files ?? s.localModel?.companionFiles);
  const materialNames = materialFiles?.filter((file) => /\.mtl$/i.test(file.name)).map((file) => file.name).join(", ");
  const faceDiameterMm = local ? modelSizeMm ?? 10 : selectedVariant?.size_primary_mm ?? product.size_variants[0]?.size_primary_mm ?? 10;

  // E2 U8 / standing ruling 1: the dock renders only what it has, and since
  // U7 that is versions alone — the save state is the document bar's. An
  // anonymous design has nothing to version, so no dock is drawn.
  const outputSections: OutputSection[] = designId && !local
    ? [
        {
          id: "saved-designs",
          title: t("editor.savedDesigns.title"),
          body: <SavedDesignsSection />,
        },
        ...(artworkOptions ? [] : [{
          id: "versions",
          title: t("editor.versions.title"),
          body: (
            <VersionsSection
              designId={designId}
              product={product}
              finish={selectedFinish}
              finishOptions={finishOptions}
              sizeVariant={selectedVariant ?? product.size_variants[0] ?? null}
              colour={selectedColour}
              modelStoragePath={modelStoragePath ?? product.model_storage_path}
              modelScaleFactor={modelScaleFactor ?? product.model_scale_factor}
            />
          ),
        } as OutputSection]),
      ]
    : [];
  const colourPalette = (
    <ColourPalette colours={product.is_metal ? [] : colours} selectedId={selectedColour?.id ?? null}
      custom={baseColour ?? (baseHex ? { hex: baseHex, pantone: null } : null)} onSelect={onSelectColour} onCustom={setBaseColour} inlineCustom />
  );

  return (
    // No height of its own: the workspace's scroll container is the parent, and
    // a panel that filled it would leave nothing to scroll.
    <div ref={panel} className="min-w-0" data-testid="editor-panel">
      {contextual && showsTab(workspace, "properties") && (
        <div role="group" aria-label={t("editor.properties.title")} data-testid="inspector-tabs"
          className="sticky top-0 z-10 flex gap-1 border-b bg-background p-2 text-xs">
          {(["layout", "style", ...(workspace.wide ? ["product" as const] : [])] as const).map(key =>
            <button type="button" key={key} data-testid={"inspect-"+key} aria-pressed={key === "layout" ? showLayout : section === key}
              className="flex-1 rounded-md px-2 py-2 font-medium text-slate-600 hover:bg-slate-100 aria-pressed:bg-teal-900 aria-pressed:text-white"
              onClick={() => {setSection(key); panel.current?.parentElement?.scrollTo({top:0});}}>
              {key === "layout" ? (en ? "Layout" : "排版") : key === "style" ? (en ? "Style" : "效果") : t("editor.panel.product")}
            </button>)}
        </div>
      )}
      {artwork && <div hidden={!showsTab(workspace, "properties") || (contextual && !showLayout)} ref={placementHost} className="empty:hidden p-3 pb-0 text-xs" data-testid="placement-dock"/>}
      <div className={contextual && (!workspace.wide || section !== "product") && showsTab(workspace,"properties") ? "px-3 pb-3 space-y-3" : "p-4 space-y-4"}>
        <div className="space-y-4" hidden={contextual && workspace.wide && section !== "product"}>
        {showsTab(workspace, "layers") && (
          <>
        <PanelGroup group="product" title={t("editor.panel.product")}>
          <div className="space-y-0.5">
            {(!artworkOptions || local) && <p className="text-sm font-medium text-foreground" data-testid="active-model-name">{localModelName ?? product.name}</p>}
            {local ? (
              <p className="text-xs text-muted-foreground">{fixture === "button" || fixture === "plate" ? (fixture === "button" ? "24 mm" : "32 mm") + " · " + t("editor.manufacturing.preview") : t("editor.viewport.localModelUnits")}</p>
            ) : (
              !artworkOptions && <p className="text-xs text-muted-foreground font-mono">{product.item_code}</p>
            )}
          </div>
          {!local && artworkOptions && <ArtworkControls models={artworkOptions} product={product}
            size={selectedVariant?.size_primary_mm ?? 24} disabled={pendingSave} onSize={onSizeVariantChange} onSwitch={onSwitchArtwork}/>}
          {!local && !artworkOptions && product.size_variants.length > 0 && (
            <RadioGroup value={sizeVariantId ?? undefined} onValueChange={onSizeVariantChange} className="space-y-2 pt-1">
              {product.size_variants.map((v) => (
                <div key={v.id} className="flex items-center gap-2" data-testid="size-variant" data-variant-id={v.id}>
                  <RadioGroupItem value={v.id} id={`size-${v.id}`} />
                  <Label htmlFor={`size-${v.id}`} className="text-sm font-normal cursor-pointer">
                    {formatSize(v)}
                  </Label>
                </div>
              ))}
            </RadioGroup>
          )}
          {hasPinnedVersion && onUseCurrentBindings && (
            <Button type="button" variant="outline" size="sm" className="rounded-none text-xs" onClick={onUseCurrentBindings}>
              {t("editor.versions.useCurrentBindings")}
            </Button>
          )}
        </PanelGroup>

        {sourceAvailable && (
          <div className="flex border border-border" role="group" aria-label={t("editor.appearance.label")} data-testid="local-model-appearance">
            {(["source", materialMode] as const).map((mode) => {
              const active = mode === "source" ? appearanceMode === "source" : appearanceMode !== "source";
              return (
                <button
                  key={mode}
                  type="button"
                  data-testid={mode === "source" ? "local-model-source" : "local-model-finish"}
                  aria-pressed={active}
                  onClick={() => onAppearanceModeChange?.(mode)}
                  className={`flex-1 px-3 py-2 text-xs ${active ? "bg-foreground text-background" : "text-foreground hover:bg-secondary"}`}
                >
                  {t(mode === "source" ? "editor.panel.source" : "editor.panel.finish")}
                </button>
              );
            })}
          </div>
        )}
        {!artwork && (product.is_metal || appearanceMode === "source") && (
          <PanelGroup group="colour" title={t("editor.panel.colour")}>
            {colourPalette}
          </PanelGroup>
        )}

        {artwork && !alternateModel ? <ArtworkAppearance key={product.id} id={activeModel?.id}/> :
        <PanelGroup group={appearanceMode === "source" ? "source" : "finish"} title={t(appearanceMode === "source" ? "editor.panel.source" : "editor.panel.finish")}>
          {appearanceMode === "source" ? (
            <p className="text-xs text-muted-foreground">{t("editor.panel.sourceHint")}</p>
          ) : (
            <>
              {selectedFinish ? (
                <div className="flex items-center gap-3">
                  <FinishSwatch finish={selectedFinish} className={artwork?"h-20 w-20 shrink-0 drop-shadow-md":"w-14 h-14 shrink-0 border border-border"} />
                  <div className="space-y-0.5 min-w-0">
                    {artwork && <p className="text-[11px] tracking-widest text-muted-foreground">WINC / {selectedFinish.cyc_code}</p>}
                    <p className="text-sm font-medium text-foreground">{finishMarketingName(selectedFinish, language)}</p>
                    <p className="text-xs text-muted-foreground">{artwork && language !== "en" ? selectedFinish.marketing_name : finishAxisLine(selectedFinish, language)}</p>
                  </div>
                </div>
              ) : isMetal ? (
                <p className="text-xs text-muted-foreground">{t("editor.finish.noneAvailable")}</p>
              ) : null}
              {isMetal && !artwork && <p className="text-xs text-muted-foreground">{t("editor.finish.swatchDisclaimer")}</p>}
              {finishOptions.length > 0 && (
                <Button data-testid="change-finish" variant="outline" size="sm" className={artwork ? "w-full rounded-none text-xs tracking-[0.05em]" : "rounded-none text-xs tracking-[0.05em]"} onClick={() => setPickerOpen(true)}>
                  {t("editor.finish.changeFinish")}
                </Button>
              )}
            </>
          )}
          {!product.is_metal && appearanceMode !== "source" && colourPalette}
          {!artwork && <ModelColourControl global originalHex={originalColour} sourceAppearance={appearanceMode === "source"} />}
        </PanelGroup>}
          {isEditor && activeModel && (
            <a href={`/admin/material-lab?artwork=${activeModel.id}&finish=${encodeURIComponent(selectedFinish?.cyc_code ?? "")}`}
              target="_blank" rel="noopener noreferrer" data-testid="open-material-lab"
              className="flex w-full items-center justify-center gap-2 bg-stone-900 px-2 py-2.5 text-xs font-medium text-white hover:bg-stone-700">
              <Aperture size={16} /> Material &amp; Finish Lab <ArrowUpRight size={14} />
            </a>
          )}
        {sourceAvailable && materialNames && <p className="text-xs text-muted-foreground" role="status" data-testid="model-material-status">{t("editor.viewport.materialsLoaded", { names: materialNames })}</p>}
        {!!materialWarnings?.length && <p className="text-xs text-amber-700" data-testid="model-material-warnings">{materialWarnings.join(" · ")}</p>}

        {/* E2 U5: what is on the part — branding, zones and the model's own
            parts (6b R1) — in one dock with a height of its own, so what
            follows it is not what follows a 33-row list. */}
        {!artwork && <LayersDock
          reference={local || alternateModel ? null : product.model_branding_reference}
          scaleFactor={local ? 1 : product.model_scale_factor}
          alternateModel={alternateModel && !local}
          process={processThresholds(selectedFinish?.process, language)}
          faceDiameterMm={faceDiameterMm}
          markedGroupIndices={local || alternateModel ? [] : product.model_branding_group_indices ?? []}
        />}

        {/* Outline is edge chrome, not fill: keep it out of finish/colour. */}
        <PanelGroup group="outline" title={t("editor.outline.title")}>
          <OutlineModule alternateModel={alternateModel} />
        </PanelGroup>

        {/* E2 U8: the socket, with Phase 7's versions in it. */}
        <OutputDock sections={outputSections} />
          </>
        )}

        </div>
        {/* E2 U6: one panel for whatever is selected. Since U5 it is reached
            without scrolling past the layers, which is standing ruling 3. */}
        {artwork && !alternateModel && !contextual && !workspace.wide && workspace.tab==="properties" && <ArtworkAppearance key={product.id} id={activeModel?.id}/>}
        {showsTab(workspace, "properties") && (!artwork || selected || multiple) &&
          <div hidden={contextual && section !== "style"}>
            <PropertiesPanel faceDiameterMm={faceDiameterMm} alternateModel={alternateModel} />
          </div>}

        {/* E2 U11: on a phone the verdict's lines live here, not in the strip,
            so there is only ever one copy of them on the page. */}
        {!workspace.wide && workspace.tab === "check" && (
          <div className="border border-border" data-testid="sheet-check">
            <ManufacturingLines layers={layers} process={processThresholds(selectedFinish?.process, language)} />
          </div>
        )}
      </div>

      <Sheet open={pickerOpen} onOpenChange={setPickerOpen} modal={false}>
        <SheetContent side="bottom" overlay={false} className="flex h-[58dvh] max-h-[58dvh] w-full flex-col overflow-y-auto md:inset-y-0 md:bottom-auto md:left-auto md:right-0 md:h-full md:max-h-full md:max-w-xl md:border-l md:border-t-0">
          <SheetHeader>
            <SheetTitle>{t("editor.finish.pickerTitle")}</SheetTitle>
          </SheetHeader>
          <div className="flex-1 min-h-0 mt-4">
            <Picker
              {...(artwork ? {artworkId:activeModel?.id} : {})}
              finishes={finishOptions}
              selectedId={selectedFinish?.id ?? null}
              onSelect={(f) => {
                onSelectFinish(f);
                setPickerOpen(false);
              }}
            />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
