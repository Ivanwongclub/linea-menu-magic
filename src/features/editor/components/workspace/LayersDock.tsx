import { useAuth } from "@/features/auth/AuthProvider";
import { libraryKey } from "../../lib/partLibrary";
import { randomUUID } from "@/lib/uuid";
import { useRef, useState } from "react";
import { ImagePlus, Plus, Undo2, Redo2 } from "lucide-react";
import { useI18n } from "@/features/i18n/I18nProvider";
import { selectCanUndo, selectCanRedo, useEditorStore } from "../../store/useEditorStore";
import { newTextLayer } from "../../lib/recipe";
import { RASTER_MIME_TYPES } from "../../lib/logoSvg";
import { useLogoSources } from "../../hooks/useLogoAssets";
import { useLogoUpload } from "../../hooks/useLogoUpload";
import { recoveredDefaults, type BrandingReferenceRaw } from "../../lib/recoveredPlacement";
import type { ProcessThresholds } from "../../lib/manufacturing";
import { AddZoneButton, ZoneList } from "../branding/ZonesSection";
import { LayerList } from "../branding/LayerList";
import { PartActions } from "../PartNavigation";
import { PartsGroup } from "../PartsGroup";
import { DockSection } from "./DockSection";
import { PaintGroupsSection } from "./PaintGroupsSection";
import { LayerDragProvider, UngroupedDropTarget } from "./LayerDragProvider";
import { useWorkspace } from "./WorkspaceContext";

/**
 * The layers dock (E2 U5): everything that is on the part, in three sections
 * with a count each — Branding, Zones, Parts — instead of one column that ran
 * the buyer's two text layers into the model's 33 OBJ groups.
 *
 * This is also what retires standing ruling 3. The dock has a height of its
 * own and scrolls inside it, so Properties sits *below the dock* rather than
 * below however many rows the model happens to have: opening Parts no longer
 * pushes the selected layer's controls off the bottom of the panel. It is the
 * single-column answer to E2 §3.1's two docks — U4 shipped fixed zones with one
 * panel, so the split is vertical, not a second edge.
 *
 * Its header carries the panel's heading, which is all `workspace-chrome` had
 * left after U7 moved the chrome buttons into the document bar.
 */
export function LayersDock({
  faceDiameterMm,
  reference,
  scaleFactor,
  process,
  markedGroupIndices,
  alternateModel = false,
  showHistory = false,
}: {
  faceDiameterMm: number;
  /** The product's recovered branding (raw units, C8); null → E1 §3.3 fallbacks. */
  reference: BrandingReferenceRaw | null;
  scaleFactor: number | null;
  /** The selected finish's process: a new layer's depth starts at its minimum (Phase 5 R1). */
  process: ProcessThresholds | null;
  markedGroupIndices: number[];
  alternateModel?: boolean;
  showHistory?: boolean;
}) {
  const { t, language } = useI18n();
  const additive = useEditorStore(s=>s.partAdditive);
  const body = useRef<HTMLDivElement>(null);
  // Parts closed, the rest open (E2 §3.4 item 3). Since U11 the sections are
  // the workspace's own state: remembered per user, reset by Reset workspace,
  // and discarded with the rest of a stale layout version.
  const { wide, sections: open, toggleSection } = useWorkspace();
  const toggle = (key: keyof typeof open) => () => toggleSection(key);

  // Where a new plane zone cuts by default: half way up the part (6b R2).
  const artwork = useEditorStore(s=>!!s.recipe.artwork_key && !s.localModel);
  const [showParts,setShowParts]=useState(true);
  const partsReport = useEditorStore((s) => s.partsReport);
  const defaultPlaneMm = partsReport ? (partsReport.bounds.minY + partsReport.bounds.maxY) / 2 : 0;
  const layers = useEditorStore((s) => s.recipe.layers);
  const paintGroups = useEditorStore(s => s.recipe.paint_groups);
  const groupedLayers = new Set((paintGroups ?? []).flatMap(group => group.members.filter(member => member.kind === "layer").map(member => member.id)));
  const rootLayers = layers.filter(layer => !groupedLayers.has(layer.id));
  const zones = useEditorStore((s) => s.recipe.zones);
  const addLayer = useEditorStore((s) => s.addLayer);
  const modelFrame = useEditorStore((s) => s.modelFrame);
  const logoSources = useLogoSources(layers);
  const minDepthMm = process?.min_deboss_depth_mm ?? null;
  const { fileInput, logoError, uploading, onLogoFile, signedIn } = useLogoUpload({ faceDiameterMm, minDepthMm });

  const canUndo = useEditorStore(selectCanUndo);
  const canRedo = useEditorStore(selectCanRedo);
  const {user,loading} = useAuth();
  const libraryId = artwork && !loading && partsReport?.inspection ? libraryKey(user?.id,partsReport.inspection.key) : undefined;
  const parts = <UngroupedDropTarget kind="part"><PartsGroup key={libraryId ?? partsReport?.inspection?.key} libraryId={libraryId} markedGroupIndices={alternateModel ? [] : markedGroupIndices} open={artwork ? showParts : open.parts} onToggle={artwork ? ()=>setShowParts(v=>!v) : toggle("parts")} scrollerRef={body} preview={alternateModel} /></UngroupedDropTarget>;
  return (
    <LayerDragProvider><div className={artwork && wide ? "flex min-h-0 flex-1 flex-col" : "border border-border"} data-testid="layers-dock">
      <div className={artwork ? "flex items-center gap-1 border-b pl-4 pr-11 py-2" : "border-b border-border px-3 py-1.5"} data-testid="layers-dock-header">
        <h3 className="mr-auto text-[11px] uppercase tracking-[0.12em] text-muted-foreground">{t("editor.layers.title")}</h3>
        {artwork && !alternateModel && <button type="button" data-testid="multi-mode" aria-pressed={additive}
          className="rounded-md border px-2 py-1 text-[11px] aria-pressed:bg-teal-900 aria-pressed:text-white"
          title={language==="en"?"Click parts to add or remove · Shift for range":"點選部件加入或移除 · Shift 連選"}
          onClick={()=>{const s=useEditorStore.getState();s.setEditorTool("select");s.setPartAdditive(!additive)}}>
          {language==="en"?"Click to add":language==="zh-Hans"?"点选多件":"點選多件"}</button>}
        {artwork && showHistory && <>
          <button type="button" data-testid="dock-undo" disabled={!canUndo} className="rounded p-2 hover:bg-secondary disabled:opacity-30"
            title={t("editor.branding.undo")} aria-label={t("editor.branding.undo")} onClick={()=>useEditorStore.getState().undo()}><Undo2 size={16}/></button>
          <button type="button" data-testid="dock-redo" disabled={!canRedo} className="rounded p-2 hover:bg-secondary disabled:opacity-30"
            title={t("editor.branding.redo")} aria-label={t("editor.branding.redo")} onClick={()=>useEditorStore.getState().redo()}><Redo2 size={16}/></button>
        </>}
      </div>

      {artwork && !alternateModel && <PartActions/>}
      {/* The dock's own height, which is what keeps Properties on screen. A
          share of the viewport rather than a row count: the rows are three
          different heights, and the panel is as tall as the window is. */}
      <div ref={body} data-testid="layers-dock-body" className={artwork && wide ? "min-h-0 flex-1 overflow-y-auto overflow-x-hidden" : "max-h-[40vh] overflow-y-auto overflow-x-hidden"}>
        <UngroupedDropTarget kind="layer"><DockSection
          testId="branding-group"
          toggleTestId="branding-toggle"
          title={t(groupedLayers.size ? "editor.groups.ungroupedBranding" : "editor.panel.branding")}
          count={rootLayers.length}
          open={open.branding}
          onToggle={toggle("branding")}
          actions={
            <>
              <button
                type="button"
                data-testid="add-text" aria-label={t("editor.branding.addText")} title={t("editor.branding.addText")}
                onClick={() => {
                  if (!open.branding) toggleSection("branding");
                  // 4j: where the factory lettering was, once the model is on screen; E1 §3.3 fallbacks otherwise.
                  addLayer(
                    newTextLayer(
                      randomUUID(),
                      faceDiameterMm,
                      "",
                      recoveredDefaults(reference, modelFrame?.transform ?? null, scaleFactor, modelFrame?.markedGlyphCentres ?? []),
                      minDepthMm,
                    ),
                  );
                }}
                className="flex items-center gap-1 text-xs tracking-[0.05em] text-foreground underline-offset-4 hover:underline"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                {artwork ? (language==="en" ? "Text" : "文字") : t("editor.branding.addText")}
              </button>
              <button
                type="button"
                data-testid="add-logo" aria-label={t("editor.branding.addLogo")}
                disabled={uploading}
                aria-busy={uploading} title={t("editor.branding.logoFormats")}
                onClick={() => {
                  if (!open.branding) toggleSection("branding");
                  fileInput.current?.click();
                }}
                className="flex items-center gap-1 rounded-md bg-teal-900 px-2 py-1.5 text-xs text-white hover:bg-teal-800 disabled:opacity-60"
              >
                <ImagePlus className="h-3.5 w-3.5" strokeWidth={1.5} />
                {uploading ? "…" : artwork ? (language==="en"?"Upload logo":"上載 Logo") : t("editor.branding.addLogo")}
              </button>
              <input
                ref={fileInput}
                type="file"
                accept={`image/svg+xml,.svg,${RASTER_MIME_TYPES.join(",")},.png,.jpg,.jpeg`}
                data-testid="logo-input"
                className="hidden"
                onChange={(event) => void onLogoFile(event)}
              />
            </>
          }
        >
          {logoError && (
            <p className="pb-2 text-xs text-destructive" data-testid="logo-error">
              {logoError}
            </p>
          )}
          <p className={artwork ? "mb-2 rounded-md bg-teal-50 px-2 py-1.5 text-[11px] leading-relaxed text-teal-950" : "pb-2 text-[11px] text-muted-foreground"} data-testid={signedIn ? "logo-formats" : "logo-anonymous-note"}>
            {t("editor.branding.logoFormats")}
          </p>
          {artwork && !layers.length ? null : rootLayers.length || !layers.length ? <LayerList layers={rootLayers} logoSources={logoSources} /> : <p className="text-xs text-muted-foreground">{t("editor.groups.allBrandingGrouped")}</p>}
        </DockSection></UngroupedDropTarget>

        {!artwork && !alternateModel && <PaintGroupsSection markedGroupIndices={markedGroupIndices} />}

        {alternateModel ? (
          <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">{t("editor.format.primaryTools")}</p>
        ) : <>
        <DockSection
          testId="zones-section"
          toggleTestId="zones-toggle"
          title={t("editor.zones.title")}
          count={zones?.length ?? 0}
          open={open.zones}
          onToggle={toggle("zones")}
          actions={<AddZoneButton defaultPlaneMm={defaultPlaneMm} />}
        >
          {!artwork && <p className="mb-2 text-[11px] leading-relaxed text-muted-foreground">{t("editor.zones.scopeHint")}</p>}
          {(!artwork || !!zones?.length) && <ZoneList />}
        </DockSection>

        </>}
        {artwork && !alternateModel && <PaintGroupsSection markedGroupIndices={markedGroupIndices} />}
        {parts}
      </div>
    </div></LayerDragProvider>
  );
}
