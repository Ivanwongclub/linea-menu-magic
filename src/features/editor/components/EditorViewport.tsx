import {toFace,toModel,type LayoutFace} from "../lib/layoutFaces";
import { useSyncExternalStore } from "react";
import { loading, subscribeLoad } from "../lib/artworkLoading";
import { PlacementGuide } from "./PlacementGuide";
import { scaleContour, crossesPlane } from "../lib/zones";
import { zoneTextPreview } from "../lib/recipe";
import { useQuery as useRegionQuery } from "@tanstack/react-query";
import { rulesSchema, template, type Rules } from "../lib/processingRules";
import { finishNames, type FinishPreview } from "../lib/materials/approvedPreview";
import { Component, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PartNavigation } from "./PartNavigation";
import { useCanvasParts } from "../store/canvasParts";
import { CanvasPartMenu } from "./CanvasPartMenu";
import { Canvas, createPointerEvents, useLoader } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { toast } from "sonner";
import { Box, Download } from "lucide-react";
import { EditorToolbox } from "./EditorToolbox";
import { ViewportBackground } from "./ViewportBackground";

const eyedropperCursor = `url("data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'><path fill='#fff' stroke='#111' stroke-width='1.6' stroke-linejoin='round' d='M21 3l8 8-2.4 2.4-1.6-1.6-8.4 8.4-.9 3.6-4.2-4.2 3.6-.9 8.4-8.4-1.6-1.6z'/><path fill='#111' d='M5.5 26.5l2.2-.6.6 2.2z'/></svg>")}") 6 28, crosshair`;
const bucketCursor = `url("data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'><path fill='#fff' stroke='#111' stroke-width='1.5' d='M9 12h14l-1.4 13H10.4z'/><path fill='none' stroke='#111' stroke-width='1.5' d='M11 12c0-5 10-5 10 0'/><path fill='#111' d='M5 27h4v2H5z'/></svg>")}") 6 28, crosshair`;
const eraserCursor = `url("data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'><path fill='#fff' stroke='#111' stroke-width='1.5' d='M7 19l8-8 8 8-4 4H11z'/><path fill='#111' d='M6 25h14v2H6z'/></svg>")}") 6 28, crosshair`;
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthProvider";
import { useI18n } from "@/features/i18n/I18nProvider";
import { supabase } from "@/integrations/supabase/client";
import { EditorModel, type PartsReport, type RulerMeasurements } from "./EditorModel";
import type { TextSceneReport } from "./branding/BrandingMeshes";
import type { Layer } from "../lib/recipe";
import { RulerLabels, RulerOverlay, newRulerLabelElements } from "./RulerOverlay";
import { ViewportTools } from "./ViewportTools";
import type { EditorColour } from "../hooks/useEditorProduct";
import type { PickerFinish } from "../hooks/useFinishOptions";
import { GL_SETTINGS } from "../lib/renderSettings";
import type { BufferGeometry, Group, Material, Mesh, PerspectiveCamera } from "three";
import { centreOf, cornersOf, diagonalOf, fitDistance } from "../lib/framing";
import { BALANCED_CALIBRATION_STUDIO } from "../lib/studioEnvironment";
import { ProceduralStudio } from "./ProceduralStudio";
import { CameraReport } from "./CameraReport";
import { HandleProjector, HandlesOverlay, newHandleBridge, newHandleElements } from "./branding/Handles";
import { EMPTY_ZONES, hiddenGroupsForView, selectHiddenGroups, selectSelectedLayerId, selectSelectedPartIndex, selectZones, useEditorStore } from "../store/useEditorStore";
import { exportFormatForSource, modelFormatFromName } from "../lib/modelFormat";
import type { PaintGroup } from "../lib/paintGroups";
import { groupFromGlbData, groupFromModelData, ModelFileLoader, validateModelSurfaces } from "../lib/ModelFileLoader";
import { prepareModelImport, prepareMaterialImport, MaterialImportError, modelFilesFromDrop, type ModelImport, type MaterialImport } from "../lib/modelImport";
import { hasSourceAppearance } from "../lib/modelMaterials";
import { displayFinishes } from "../lib/displayProduct";
import { gradientCss } from "../lib/gradient";
import { useLogoSources } from "../hooks/useLogoAssets";
import type { ProcessThresholds } from "../lib/manufacturing";
import { usePublicFinishes } from "../hooks/usePublicFinishes";
import { useLayerMaterials } from "../hooks/useLayerMaterials";
import { zoneStyleFor } from "../lib/finishMaterial";
import { zonesSentence } from "../lib/zones";
import { finishMarketingName } from "@/features/finishes/finishAxisLine";
import { SelectionAppearancePanel } from "./workspace/SelectionAppearancePanel";
import { ZoneCreationPanel } from "./workspace/ZoneCreationPanel";
import { hasSourceMaterials, type ModelFormat } from "../lib/catalogueModel";
import { ModelFormatSelect } from "./ModelFormatSelect";
import type { useModelChoice } from "../hooks/useProductModelFormats";
import { exportDesign, exportFixedSceneImage, exportViewportImage, FIXED_PREVIEW_IMAGE_SIZE, inspectExportContent, resolveDesignExportSelection, type DesignExportResult, type PreviewImageMode, type ViewportImageExportResult, type ViewportImageFormat } from "../lib/exportScene";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useWorkspace } from "./workspace/WorkspaceContext";

const EMPTY_EXPORT_PAINT_GROUPS: readonly PaintGroup[] = [];
const EMPTY_EXPORT_ZONE_INDICES: ReadonlyMap<string, number> = new Map();

// Browsers round click/contextmenu offsets to whole pixels. Keep the original
// press ray on fine seams so the highlighted face is also the selected face.
const artworkEvents: typeof createPointerEvents = store => {
  const manager=createPointerEvents(store);
  const compute=manager.compute!;
  let press: {x:number;y:number;time:number} | undefined;
  manager.compute=(event,state,previous)=>{
    if (event.type==="pointerdown") press={x:event.offsetX,y:event.offsetY,time:event.timeStamp};
    if (event.type==="pointercancel") press=undefined;
    if (press && ["click","dblclick","contextmenu"].includes(event.type) &&
        event.timeStamp-press.time<2000 && Math.abs(event.offsetX-press.x)<1 && Math.abs(event.offsetY-press.y)<1) {
      state.pointer.set(press.x/state.size.width*2-1,1-press.y/state.size.height*2);
      state.raycaster.setFromCamera(state.pointer,state.camera);
      return;
    }
    compute(event,state,previous);
  };
  return manager;
};

const displayDefaults = {...template("full"), minText:1};

interface EditorViewportProps {
  displayRules?: Rules | null;
  modelStoragePath: string | null;
  scaleStatus: "confirmed" | "unconfirmed";
  scaleFactor: number | null;
  variantScale: number;
  sizePrimaryMm: number;
  sizeLigne: number | null;
  sizeLabel: string | null;
  isMetal: boolean;
  finish: PickerFinish | null;
  colour: EditorColour | null;
  colours: EditorColour[];
  onSelectColour: (colour: EditorColour) => void;
  productId: string;
  exportName?: string;
  isCatalogueEditor: boolean;
  ruler: boolean;
  onRulerToggle: () => void;
  layers: Layer[];
  /** The product's marked branding groups (4d); hidden in the buyer view (4j). */
  markedGroupIndices: number[];
  /** The selected finish's process and its tolerances — the strip's thresholds (Phase 5 R3). */
  process: ProcessThresholds | null;
  modelChoice: ReturnType<typeof useModelChoice>;
}

function ViewportFallback({url}:{url?:string|null}) {
  const en=useI18n().language==="en";
  const progress=useSyncExternalStore(subscribeLoad,()=>loading(url?.slice(8)??""));
  return <div role="status" data-testid="artwork-loading" className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
    <div className="flex items-center gap-3 rounded-xl bg-slate-900/90 px-5 py-3 text-sm text-white shadow-lg">
      <span className="size-4 rounded-full border-2 border-white/40 border-t-white animate-spin"/>
      {progress===1?(en?"Preparing surfaces…":"正在處理表面…"):(en?"Loading artwork…":"正在載入模型…")}
      {!!progress && progress<1 && <span className="tabular-nums">{Math.floor(progress*100)}%</span>}
    </div>
  </div>;
}

class ViewportBoundary extends Component<{ modelUrl?: string | null; children: ReactNode; fallback: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidUpdate(previous: Readonly<typeof this.props>) {
    if(this.state.failed && previous.modelUrl !== this.props.modelUrl) this.setState({failed:false});
  }
  componentDidCatch() { this.props.onFailure(); }
  render() {
    return this.state.failed ? this.props.fallback : <Suspense fallback={<ViewportFallback url={this.props.modelUrl} />}>{this.props.children}</Suspense>;
  }
}

function disposeLocalValidation(group: Group) {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  group.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh) return;
    geometries.add(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

/** Never a demo mesh — a product with no uploaded model gets an empty state (v3-review §10). */
function EmptyModelState() {
  const { t } = useI18n();
  return (
    <div className="flex-1 flex items-center justify-center px-6">
      <div className="max-w-sm text-center space-y-4">
        <div className="mx-auto w-12 h-12 flex items-center justify-center border border-foreground">
          <Box className="w-5 h-5" strokeWidth={1.5} />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-light tracking-wide text-foreground">{t("editor.viewport.noModelTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("editor.viewport.noModelBody")}</p>
        </div>
      </div>
    </div>
  );
}

/**
 * A model exists but its scale isn't confirmed (units rulings §1.2): same
 * empty-state shape as no model at all, no canvas either way. Catalogue
 * editors — the only role that can write the CMS's scale panel (Q1) — get a
 * link back to it; everyone else (buyer, designer staff who aren't catalogue
 * editors) sees the plain copy.
 */
function AwaitingSetupState({ productId, isCatalogueEditor }: { productId: string; isCatalogueEditor: boolean }) {
  const { t } = useI18n();
  return (
    <div className="flex-1 flex items-center justify-center px-6" data-testid="editor-awaiting-setup">
      <div className="max-w-sm text-center space-y-4">
        <div className="mx-auto w-12 h-12 flex items-center justify-center border border-foreground">
          <Box className="w-5 h-5" strokeWidth={1.5} />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-light tracking-wide text-foreground">{t("editor.viewport.awaitingSetupTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("editor.viewport.awaitingSetupBody")}</p>
        </div>
        {isCatalogueEditor && (
          <Link
            to={`/admin/products/${productId}`}
            className="inline-block text-xs uppercase tracking-[0.1em] underline underline-offset-4"
          >
            {t("editor.viewport.awaitingSetupCmsLink")}
          </Link>
        )}
      </div>
    </div>
  );
}

/**
 * R2: no floating toolbar over the viewport — tools arrive with their
 * phases. R1: idle auto-rotate until the first pointer/wheel interaction,
 * then it stops for good. Double-clicking empty canvas clears the selection;
 * the Reset view tool uses the camera's state saved on model load.
 */
export function EditorViewport({
  displayRules,
  modelStoragePath,
  scaleStatus,
  scaleFactor,
  variantScale,
  sizePrimaryMm,
  sizeLigne,
  sizeLabel,
  isMetal,
  finish,
  colour,
  colours,
  onSelectColour,
  productId,
  exportName,
  isCatalogueEditor,
  ruler,
  onRulerToggle,
  layers,
  markedGroupIndices,
  process,
  modelChoice,
}: EditorViewportProps) {
  const [searchParams] = useSearchParams();
  const workspace = useWorkspace();
  const freezeCameraForTest = import.meta.env.DEV && searchParams.get("freezeCamera") === "1";
  const localModel = useEditorStore((s) => s.localModel);
  const versionContext = useEditorStore((s) => s.versionContext);
  const setLocalModel = useEditorStore((s) => s.setLocalModel);
  const setModelMaterialOverride = useEditorStore((s) => s.setModelMaterialOverride);
  const hydratedFor = useEditorStore((s) => s.hydratedFor);
  const alternate = localModel || versionContext ? null : modelChoice.alternate;
  const path = versionContext ? versionContext.model.storage_path : alternate?.storage_path ?? modelStoragePath;
  const host=useCanvasParts(s=>s.host);
  const display = !localModel && !!path?.startsWith("display:");
  const managed = !display && !!path && !alternate && !localModel && !versionContext;
  const regions = useRegionQuery({
    queryKey:["processing-live",productId,path,scaleFactor], enabled:managed, retry:false,
    queryFn:async()=>{
      const {data,error}=await supabase.from("product_processing_rules").select("rules")
        .eq("product_id",productId).eq("storage_path",path!).eq("scale_factor",scaleFactor!).eq("stage","live").maybeSingle();
      if(error) throw error;
      return data ? rulesSchema.parse(data.rules) : null;
    }
  });
  const unchecked = managed && layers.some(l=>l.visible) && (regions.isError || regions.isPending);
  const catalogUrl = display ? path : path ? supabase.storage.from("product-models").getPublicUrl(path).data.publicUrl : null;
  const url = localModel?.url ?? catalogUrl;
  const [reportedUrl, setReportedUrl] = useState(url);
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const exportContentRef = useRef<Group>(null);
  const viewportElementRef = useRef<HTMLDivElement>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [showEditingGuides, setShowEditingGuides] = useState(true);
  const [rulerMeasurements, setRulerMeasurements] = useState<RulerMeasurements | null>(null);
  const [textReport, setTextReport] = useState<TextSceneReport | null>(null);
  const rulerLabels = useRef(newRulerLabelElements());
  const [faceZ, setFaceZ] = useState<number | null>(null);
  const [importing, setImporting] = useState(false);
  const importSequence = useRef(0);
  const importActive = useRef(true);
  const importContext = useRef({ productId, hydratedFor });
  importContext.current = { productId, hydratedFor };

  const [meshCount, setMeshCount] = useState<{ drawn: number; total: number } | null>(null);
  const [modelAttempt, setModelAttempt] = useState(0);
  const onMeshCount = useCallback((drawn: number, total: number) => setMeshCount({ drawn, total }), []);
  const handleBridge = useRef(newHandleBridge());
  const handleElements = useRef(newHandleElements());
  const selectedLayerId = useEditorStore(selectSelectedLayerId);
  // Hold the model still while a part is being inspected or selected.
  const isInspecting = useEditorStore((s) => s.selection !== null || s.hoveredPartIndex !== null || s.dragging || !!s.zoneDraft);
  const zoneDraft = useEditorStore(s => s.zoneDraft);
  const regionInteracting = useEditorStore(s => s.zonePicking || !!s.paintZoneId || s.dragging);
  const setHoveredPart = useEditorStore((s) => s.setHoveredPart);
  const modelFrame = useEditorStore((s) => s.modelFrame);
  // U10: the strip reads this from the store now, at the bottom of the
  // workspace rather than inside this column.
  const modelSizeMm = useEditorStore((s) => s.modelSizeMm);
  const setModelSizeMm = useEditorStore((s) => s.setModelSizeMm);
  const logoSources = useLogoSources(layers);
  // Phase 6a: a layer may carry its own finish, paint or ink; the PAINT
  // process's own tolerances come with the same query.
  const { data: publicFinishes } = usePublicFinishes();
  const layerMaterials = useLayerMaterials(layers, publicFinishes);
  const { language, t } = useI18n();
  // Phase 6b: parts and zones come from the recipe, and the zones' styles from
  // the same public-finish query the appearance picker uses.
  const hiddenGroups = useEditorStore(selectHiddenGroups);
  const previewHiddenParts = useEditorStore((s) => s.previewHiddenParts);
  const isolatedPartIndex = useEditorStore((s) => s.isolatedPartIndex);
  const copiedPartStyle = useEditorStore((s) => s.copiedPartStyle);
  const partStylePastedOn = useEditorStore((s) => s.partStylePastedOn);
  const sampledFinish=displayFinishes.find(f=>f.id===copiedPartStyle?.artworkFinish);
  const partStylePastedCount = useEditorStore((s) => s.partStylePastedCount);
  const clearCopiedPartStyle = useEditorStore((s) => s.clearCopiedPartStyle);
  const viewportBackgroundHex = useEditorStore((s) => s.viewportBackgroundHex);
  const eyedropperArmed = useEditorStore((s) => s.eyedropperArmed);
  const paintBucketArmed = useEditorStore((s) => s.paintBucketArmed);
  const eraserArmed = useEditorStore((s) => s.eraserArmed);
  const sameColourArmed = useEditorStore((s) => s.sameColourArmed);
  const isolateToolArmed = useEditorStore((s) => s.isolateToolArmed);
  const setEditorTool = useEditorStore((s) => s.setEditorTool);
  useEffect(() => {
    if (!eyedropperArmed && !paintBucketArmed && !eraserArmed && !sameColourArmed && !isolateToolArmed) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      setEditorTool("select");
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [eyedropperArmed, paintBucketArmed, eraserArmed, sameColourArmed, isolateToolArmed, setEditorTool]);
  const savedZones = useEditorStore(selectZones);
  const zones = alternate ? EMPTY_ZONES : savedZones;
  const baseColourHex = useEditorStore((s) => s.recipe.base_colour_hex ?? s.recipe.base_colour?.hex);
  const baseOpacity = useEditorStore((s) => s.recipe.base_opacity ?? 1);
  const baseGradient = useEditorStore(s => s.recipe.base_gradient);
  const originalLettering = useEditorStore((s) => s.recipe.view.original_lettering === true);

  const setModelAppearance = useEditorStore(s => s.setModelAppearanceMode);
  const [trial, setTrial] = useState<FinishPreview>();
  useEffect(() => setTrial(undefined), [url]);
  const preview = trial?.url === url && !alternate && searchParams.get("calibration") !== "1" ? trial : undefined;
  const faceCheck = useEditorStore(s => s.faceCheck);
  const blocked = useEditorStore(s => s.faceBlocked);
  const outside = useMemo(() => layers.filter(l => l.visible && faceCheck?.(l) === false), [layers, faceCheck]);
  const safeLayers = useMemo(()=>display ? layers.map(l=>outside.includes(l)?{...l,visible:false}:l) : layers,[display,layers,outside]);
  const en = language === "en";
  const fitFirst = () => {
    const store = useEditorStore.getState();
    if (display) {
      const fit = store.fitArtwork?.(outside[0]);
      if (!fit) return toast.error(en ? "Try shorter text or a different size." : "請縮短文字或調整尺寸。");
      store.beginDrag();
      store.updateLayer(fit.id, {placement:fit.placement,...(fit.kind==="text"
        ? {style:fit.style} : {content:{width_mm:fit.content.width_mm}})});
      store.endDrag();
      return;
    }
    const centre = store.suggestPlacement?.(outside[0]);
    if (!centre) return toast.error(en ? "No fit found. Reduce the size or shorten the text." : "未找到合適位置，請縮小圖案或縮短文字。");
    store.beginDrag();
    store.updateLayer(outside[0].id, { placement: { centre_mm: centre } });
    store.endDrag();
  };
  const notice = outside.length
    ? display ? (en ? "This layer needs more space." : "此圖層需要更多空間。")
    : (en ? "Outside usable face • adjust position or size" : "超出可用表面 · 請調整位置或大小")
    : blocked ? (en ? "Move further inside the surface." : "請移向表面內側，避開邊緣和孔位。") : "";
  const partsReport = useEditorStore((s) => s.partsReport);
  const sharedPolo = !display && !localModel && partsReport?.fixture === "polo" && exportName !== "BTN-POLO-001";
  const prototype = localModel && (partsReport?.fixture === "button" || partsReport?.fixture === "plate");
  const viewHiddenGroups = hiddenGroupsForView(partsReport?.groups.map((group) => group.index) ?? [], hiddenGroups, isolatedPartIndex);
  const isolatedPart = isolatedPartIndex == null ? null : partsReport?.groups.find((group) => group.index === isolatedPartIndex) ?? null;
  const modelAppearanceMode = useEditorStore(s => s.recipe.view.model_appearance_mode);
  const sourceAppearance = localModel ? localModel.appearanceMode === "source" : !!partsReport?.hasSourceAppearance && (!modelAppearanceMode || modelAppearanceMode === "source");
  const originalHex = sourceAppearance ? partsReport?.groups[0]?.materials?.[0]?.colour : isMetal ? finish?.base_color_hex ?? finish?.hex_approx : colour?.hex;
  const setPartsReport = useEditorStore((s) => s.setPartsReport);
  const [occlusionState, setOcclusionState] = useState<"idle" | "pending" | "ready">("idle");
  const [bakeStats, setBakeStats] = useState<{ mainThreadMs: number; totalMs: number } | null>(null);
  const [exportPanelOpen, setExportPanelOpen] = useState(false);
  const [pro,setPro] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [capturingPreview, setCapturingPreview] = useState(false);
  const [previewImageFormat, setPreviewImageFormat] = useState<ViewportImageFormat>("png");
  const [previewImageMode, setPreviewImageMode] = useState<PreviewImageMode>("front");
  const [previewImageResult, setPreviewImageResult] = useState<Pick<ViewportImageExportResult, "filename" | "width" | "height"> | null>(null);
  const [exportScope, setExportScope] = useState<"all" | "selection">("all");
  const [exportResult, setExportResult] = useState<Pick<DesignExportResult, "filename"> | null>(null);
  const selectedItems = useEditorStore((s) => s.multiSelection);
  const paintGroups = useEditorStore((s) => s.recipe.paint_groups) ?? EMPTY_EXPORT_PAINT_GROUPS;
  const exportableZoneIndices = useMemo(
    () => zones.some((zone) => zone.method === "plane" || !!zone.contour) || partsReport?.zoneExportSupported !== true
      ? EMPTY_EXPORT_ZONE_INDICES
      : new Map(zones.map((zone, index) => [zone.id, index] as const)),
    [zones, partsReport?.zoneExportSupported],
  );
  const selectedExport = useMemo(() => resolveDesignExportSelection(
    selectedItems,
    paintGroups,
    new Set((partsReport?.groups ?? []).map((part) => String(part.index))),
    new Set(layers.map((layer) => layer.id)),
    exportableZoneIndices,
  ), [selectedItems, paintGroups, partsReport?.groups, layers, exportableZoneIndices]);
  const selectedExportItems = selectedExport.selection;
  const selectedExportUnsupported = selectedExport.unsupported;
  const selectedPaintGroup = selectedItems.some((item) => item.kind === "group");
  const selectedZone = selectedItems.some((item) => item.kind === "zone");
  const activeFormat = versionContext ? modelFormatFromName(path) : modelChoice.active;
  const { user: member } = useAuth();
  const memberId = member && !member.is_anonymous ? member.id : null;
  const exportFormat: ModelFormat | null = display ? "glb" : exportFormatForSource(localModel?.name, activeFormat, path);
  useEffect(() => {
    if (display && !memberId) setExportPanelOpen(false);
  }, [display, memberId]);
  const exportPreflight = exportContentRef.current ? inspectExportContent(exportContentRef.current) : null;
  const formatWarnings = exportFormat === "stl"
    ? [t("editor.export.stlWarning")]
    : exportFormat === "obj"
      ? [t("editor.export.objWarning")]
      : [t("editor.export.glbWarning")];

  const downloadDesign = useCallback(async () => {
    const root = exportContentRef.current;
    if (!root || !exportFormat || unchecked || outside.length || preview) return;
    const selection = exportScope === "selection" ? selectedExportItems : undefined;
    if (exportScope === "selection" && (selectedExportUnsupported || !selection?.length)) return;
    setExporting(true);
    try {
      if (display) {
        const { data, error } = await supabase.auth.getUser();
        if (error || !memberId || data.user?.id !== memberId || data.user.is_anonymous) {
          toast.error(en ? "Sign in again to download." : "請重新登入後下載。");
          return;
        }
        if (root !== exportContentRef.current) return;
      }
      const basename = display ? "WINC-artwork" : localModel?.name ?? exportName ?? modelStoragePath?.split("/").pop() ?? "wincyc-design";
      const result = display && pro && !selection?.some(item=>item.kind==="zone")
        ? await (await import("../lib/exportPro")).exportPro(root,selection)
        : await exportDesign(root, exportFormat, basename, selection);
      setExportResult({ filename: result.filename });
      const href = URL.createObjectURL(result.blob);
      const anchor = document.createElement("a");
      anchor.href = href;
      anchor.download = result.filename;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("editor.export.failed"));
    } finally {
      setExporting(false);
    }
  }, [display, pro, memberId, en, unchecked, outside.length, preview, exportFormat, exportName, exportScope, localModel?.name, modelStoragePath, selectedExportItems, selectedExportUnsupported, t]);
  const downloadViewportImage = useCallback(async () => {
    const canvas = viewportElementRef.current?.querySelector("canvas");
    const root = exportContentRef.current;
    if (previewImageMode !== "current-view" ? !root : !canvas || canvas.width < 1 || canvas.height < 1) return;
    setCapturingPreview(true);
    try {
      const basename = localModel?.name ?? exportName ?? modelStoragePath?.split("/").pop() ?? "wincyc-design";
      const result = previewImageMode !== "current-view"
        ? await exportFixedSceneImage(root!, basename, previewImageFormat, previewImageMode)
        : await exportViewportImage(canvas!, basename, previewImageFormat);
      setPreviewImageResult({ filename: result.filename, width: result.width, height: result.height });
      const href = URL.createObjectURL(result.blob);
      const anchor = document.createElement("a");
      anchor.href = href;
      anchor.download = result.filename;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("editor.export.previewFailed"));
    } finally {
      setCapturingPreview(false);
    }
  }, [exportName, localModel?.name, modelStoragePath, previewImageFormat, previewImageMode, t]);
  const renderExportPanel = (mobile: boolean) => (
    <section
      className={mobile
        ? "flex min-h-0 flex-1 flex-col overflow-hidden bg-background text-left"
        : "max-h-[min(80vh,42rem)] w-72 max-w-[calc(100vw-1.5rem)] overflow-hidden border border-border bg-background text-left shadow-lg"}
      data-testid="design-export-panel"
    >
      <div className={mobile ? "min-h-0 flex-1 overflow-y-auto px-4 pb-3" : "max-h-[min(80vh,42rem)] overflow-y-auto p-3"}>
        {!mobile && <h3 className="text-sm font-medium text-foreground">{t("editor.export.title", { format: exportFormat?.toUpperCase() })}</h3>}
        <p className={mobile ? "text-xs leading-relaxed text-muted-foreground" : "mt-1 text-xs leading-relaxed text-muted-foreground"}>{t(`editor.export.${exportFormat}Units`)}</p>
        {display && <div className="mt-3 grid grid-cols-2 gap-1 rounded-md bg-muted p-1 text-xs">
          {[true,false].map(value=><button type="button" key={String(value)} disabled={exporting}
            data-testid={value?"export-pro":"export-standard"} aria-pressed={value===pro}
            onClick={()=>{setPro(value);setExportResult(null);}}
            className="rounded px-3 py-2 aria-pressed:bg-teal-800 aria-pressed:text-white">
            {value?"Export Pro":en?"Basic model":"基本模型"}
          </button>)}
        </div>}
        {display && !pro && <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          {en ? "Same mesh, smaller file. For applying your own materials. Finish and Zone textures are omitted."
            : "保留相同網格，檔案較小。適合自行上材質，不包含表面處理及分區貼圖。"}
        </p>}
        {display && pro && <p className="mt-2 max-w-xs text-xs leading-relaxed text-muted-foreground">
          {en ? "Full mesh · Finish textures · Visible text & logos. Zone shading is visual only. Lighting varies by viewer."
            : "原精度網格 · 表面貼圖 · 可見文字及標誌。分區凹凸為光影效果，顯示取決於軟件及燈光。"}
        </p>}
        <fieldset className="mt-3 space-y-2 text-xs">
          <legend className="mb-1 font-medium text-foreground">{t("editor.export.scope")}</legend>
          <label className="flex items-center gap-2 text-foreground">
            <input type="radio" name="design-export-scope" checked={exportScope === "all"} onChange={() => setExportScope("all")} />
            {t("editor.export.scopeAll")}
          </label>
          <label className={`flex items-center gap-2 ${selectedExportUnsupported ? "text-muted-foreground" : "text-foreground"}`}>
            <input type="radio" name="design-export-scope" checked={exportScope === "selection"} disabled={selectedExportUnsupported} onChange={() => setExportScope("selection")} />
            {t("editor.export.scopeSelection", { count: selectedExportItems.length })}
          </label>
          {selectedExportUnsupported && <p className="text-muted-foreground">{t("editor.export.scopeSelectionUnavailable")}</p>}
          {!selectedExportUnsupported && selectedZone && <p className="text-muted-foreground">{t("editor.export.scopeZoneHint")}</p>}
          {!selectedExportUnsupported && selectedPaintGroup && <p className="text-muted-foreground">{t("editor.export.scopeGroupHint")}</p>}
        </fieldset>
        {display && pro && selectedZone && exportScope==="selection" && <p className="mt-2 text-xs">
          {en?"For baked zones, export the whole design. Selected zone alone uses standard GLB.":"如要保留分區貼圖，請匯出整個設計。單獨選取分區會使用標準 GLB。"}
        </p>}
        {(!display || !pro) && <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-foreground">
          {formatWarnings.map((warning) => <li key={warning}>{warning}</li>)}
          {exportFormat !== "stl" && exportPreflight?.unsupported.map((item) => <li key={`${item.code}:${item.objectName ?? ""}:${item.materialName ?? ""}`}>{item.message}</li>)}
        </ul>}
        <div className="mt-3 space-y-2 border-t border-border pt-3" data-testid="preview-image-export">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium">{t("editor.export.previewTitle")}</p>
              <p className="text-[10px] text-muted-foreground">{t("editor.export.previewResolution", { width: previewImageMode !== "current-view" ? FIXED_PREVIEW_IMAGE_SIZE : viewportElementRef.current?.querySelector("canvas")?.width ?? 0, height: previewImageMode !== "current-view" ? FIXED_PREVIEW_IMAGE_SIZE : viewportElementRef.current?.querySelector("canvas")?.height ?? 0 })}</p>
            </div>
            <div className="flex shrink-0 gap-1">
              <select data-testid="preview-image-mode" aria-label={t("editor.export.previewMode")} value={previewImageMode} onChange={(event) => { setPreviewImageMode(event.currentTarget.value as PreviewImageMode); setPreviewImageResult(null); }} className="border border-border bg-background px-2 py-1 text-xs">
                <option value="front">{en?"Front":"正面"}</option>
                <option value="studio-render">{en?"Angled":"斜角"}</option><option value="current-view">{t("editor.export.previewCurrentView")}</option>
              </select>
              <select data-testid="preview-image-format" aria-label={t("editor.export.previewFormat")} value={previewImageFormat} onChange={(event) => { setPreviewImageFormat(event.currentTarget.value as ViewportImageFormat); setPreviewImageResult(null); }} className="border border-border bg-background px-2 py-1 text-xs">
                <option value="png">PNG</option><option value="jpeg">JPEG</option>
              </select>
            </div>
          </div>
          <p className="text-[10px] leading-relaxed text-muted-foreground">{previewImageMode==="front" ? (en?"Straight-on view without perspective or guides.":"正面正投影，無透視變形及輔助線。") : t(previewImageMode !== "current-view" ? "editor.export.previewStudioNotice" : "editor.export.previewNotice")}</p>
          <button type="button" data-testid="preview-image-download" disabled={capturingPreview || importing || (previewImageMode !== "current-view" ? !exportContentRef.current : !viewportElementRef.current?.querySelector("canvas"))} onClick={() => void downloadViewportImage()} className="w-full border border-border px-2 py-1.5 text-xs text-foreground disabled:opacity-50">
            {capturingPreview ? t("editor.export.previewWorking") : t("editor.export.previewDownload", { format: previewImageFormat.toUpperCase() })}
          </button>
          {previewImageResult && <p className="text-[10px] text-muted-foreground" role="status" data-testid="preview-image-ready">{t("editor.export.previewReady", { name: previewImageResult.filename, width: previewImageResult.width, height: previewImageResult.height })}</p>}
        </div>
        {exportResult && <p className="mt-2 text-xs text-muted-foreground" role="status">{t("editor.export.ready", { name: exportResult.filename })}</p>}
      </div>
      <div className={mobile
        ? "flex shrink-0 justify-end gap-2 border-t border-border bg-background px-4 py-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]"
        : "flex shrink-0 justify-end gap-2 border-t border-border bg-background p-3 pt-2"}>
        <button type="button" className="px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground" onClick={() => setExportPanelOpen(false)}>{t("editor.export.cancel")}</button>
        <button type="button" data-testid="design-export-download" disabled={unchecked || !!preview || !!outside.length || exporting || !exportContentRef.current || (exportScope === "selection" && (selectedExportUnsupported || selectedExportItems.length === 0))}
          className="border border-foreground bg-foreground px-2.5 py-1.5 text-xs text-background disabled:opacity-50"
          onClick={() => void downloadDesign()}>{exporting ? t("editor.export.working") : t("editor.export.download")}</button>
      </div>
    </section>
  );
  const zoneStyles = useMemo(() => {
    const byId = new Map((publicFinishes ?? []).map((f) => [f.id, f]));
    const preview = !alternate && zoneDraft?.method === "plane" && zoneDraft.reliefPreview ? [...zones, zoneDraft] : zones;
    return preview.map((zone) => ({ ...(zoneStyleFor(zone.appearance, byId, baseColourHex, baseGradient) ?? { colorHex: "#FFFFFF", metalness: 0, roughness: 1, preserveMaterial: true, preserveColour: true }), ...(zone.method === "paint" && zone.contour ? { contour: scaleContour(zone.contour,modelSizeMm) } : {}), ...(zone.method === "plane" && zone.plane ? { plane: zone.plane, reliefPreview: zone.reliefPreview } : {}) }));
  }, [zones, modelSizeMm, alternate, zoneDraft, publicFinishes, baseColourHex, baseGradient]);
  // R3: what the spec sheet will say — "rim: bright nickel; face: red copper".
  const zoneSentence = useMemo(() => {
    const byId = new Map((publicFinishes ?? []).map((f) => [f.id, f]));
    return zonesSentence(
      zones.map((zone) => {
        const finish = zone.appearance.finish_id ? byId.get(zone.appearance.finish_id) : undefined;
        const custom = zone.appearance.custom;
        return {
          name: zone.name,
          finish: finish ? finishMarketingName(finish, language) : custom ? (custom.pantone ?? custom.hex) : null,
        };
      }),
    );
  }, [zones, publicFinishes, language]);
  const activeZoneId = useEditorStore(s => s.selection?.kind === "zone" ? s.selection.id : null);
  const activeZone = zoneDraft ?? zones.find(zone => zone.id === activeZoneId);
  const splitPlane = activeZone?.method === "plane" && activeZone.plane;
  const crossing = splitPlane ? safeLayers.flatMap(layer => {
    const box = textReport?.layerBoxes.get(layer.id);
    return layer.visible && layer.content.type === "text" && box && crossesPlane(box, splitPlane)
      ? [layer.content.value] : [];
  }) : [];
  const selectedLayer = layers.find((l) => l.id === selectedLayerId) ?? null;
  // The baseline centre of an arc can be far from its rendered lettering.
  // Anchor the tray opposite the actual glyphs in the front view.
  const textBounds = selectedLayer?.placement.surfaceFit ? textReport?.layerBoxes.get(selectedLayer.id) : undefined;
  const handleDepth=selectedLayer?.placement.face && selectedLayer.placement.face!=="front" && textBounds
    ? Math.max(...cornersOf({minX:textBounds.min.x,maxX:textBounds.max.x,minY:textBounds.min.y,maxY:textBounds.max.y,
      minZ:textBounds.min.z,maxZ:textBounds.max.z}).map(v=>toFace(v,selectedLayer.placement.face).z))
    : faceZ;
  const trayAbove = display && textBounds && textBounds.min.y + textBounds.max.y < 0;
  const selectedRelief = textReport?.reliefs.find((r) => r.layerId === selectedLayerId) ?? null;
  const selectedPartIndex = useEditorStore(selectSelectedPartIndex);
  const selectedPartBounds = selectedPartIndex == null ? null : partsReport?.groups.find((group) => group.index === selectedPartIndex)?.bounds ?? null;
  // Calibration screenshots composite any DOM over the canvas; `?calibration=1` hides the viewport chrome.
  const calibration = searchParams.get("calibration") === "1";

  // E2 U9. Reset view is the framing saved on load (`controls.saveState()`).
  // Double-click is reserved for selecting/clearing an item. Zoom to fit keeps the
  // direction the buyer turned to and solves the distance again, so a model
  // orbited and zoomed into comes back to frame without losing the angle.
  const onResetView = useCallback(() => { useCanvasParts.setState({focus:null});controlsRef.current?.reset() }, []);
  const onEmptyDoubleClick = useCallback((event: MouseEvent) => {
    const state = useEditorStore.getState();
    if (event.type !== "dblclick" && !(event.type==="click" && state.recipe.artwork_key &&
      state.selection?.kind==="part" && !state.partAdditive && !event.metaKey && !event.ctrlKey && !event.shiftKey)) return;
    if (state.zoneDraft || state.zonePicking) return;
    state.select(null);
    state.setPaintZone(null);
  }, []);
  const invalidateLocalImport = useCallback(() => { importSequence.current++; }, []);

  useEffect(() => {
    importActive.current = true;
    invalidateLocalImport();
    setImporting(false);
    return () => { importActive.current = false; invalidateLocalImport(); };
  }, [productId, hydratedFor, invalidateLocalImport]);

  // A URL's cleanup runs before the next model reports its layout measurements.
  useLayoutEffect(() => () => {
    setPartsReport(null);
    setModelSizeMm(null);
    useEditorStore.getState().setModelFrame(null);
    useEditorStore.getState().resetPreviewParts();
  }, [url, setPartsReport, setModelSizeMm]);

  const openLocalFile = useCallback(
    async (files: File[]) => {
      if (!files.length) return;
      if (!importActive.current || importContext.current.productId !== productId || importContext.current.hydratedFor !== hydratedFor) return;
      const sequence = ++importSequence.current;
      const context = { productId, hydratedFor };
      const isCurrent = () =>
        importActive.current &&
        sequence === importSequence.current &&
        importContext.current.productId === context.productId &&
        importContext.current.hydratedFor === context.hydratedFor &&
        useEditorStore.getState().hydratedFor === context.hydratedFor;
      const format = modelFormatFromName(files.find((file) => modelFormatFromName(file.name))?.name);
      const materialsOnly = !format && files.some((file) => /\.(mtl|png|jpe?g|webp|gif|bmp)$/i.test(file.name));
      if (!format && !materialsOnly) {
        setImporting(false);
        toast.error(t("editor.viewport.badModelFile"));
        return;
      }
      setImporting(true);
      let parsed: Group | null = null;
      let bundle: ModelImport | MaterialImport | null = null;
      let adopted = false;
      try {
        if (materialsOnly) {
          const state = useEditorStore.getState();
          const modelUrl = state.localModel?.url ?? catalogUrl;
          const name = state.localModel?.name ?? path;
          if (!modelUrl || !state.partsReport) {
            toast.error(t("editor.viewport.materialsNeedObj"));
            return;
          }
          if (modelFormatFromName(name) !== "obj") {
            toast.error(t("editor.viewport.materialsNotStl"));
            return;
          }
          const previous = state.modelMaterialOverride?.modelUrl === modelUrl ? state.modelMaterialOverride.files : state.localModel?.companionFiles;
          bundle = await prepareMaterialImport(files, state.partsReport.groups.flatMap((part) => part.materials?.map((material) => material.name) ?? []), previous);
          if (!isCurrent() || (useEditorStore.getState().localModel?.url ?? catalogUrl) !== modelUrl) return;
          setModelMaterialOverride({ modelUrl, materialText: bundle.materialText, resourceUrls: bundle.resourceUrls, files: bundle.files, warnings: bundle.warnings });
          adopted = true;
          toast.success(t("editor.viewport.materialsApplied"));
          if (bundle.warnings.length) toast.warning(bundle.warnings.join(" · "));
          return;
        }
        const modelBundle = await prepareModelImport(files);
        bundle = modelBundle;
        const file = modelBundle.model;
        const data = format === "obj" ? await file.text() : await file.arrayBuffer();
        if (!isCurrent()) return;
        parsed = format === "glb" ? await groupFromGlbData(data as ArrayBuffer, { coalescePrimitiveMeshes: true }) : groupFromModelData(data, format, bundle.materialText);
        validateModelSurfaces(parsed);
        if (!isCurrent()) return;
        setExportResult(null);
        setLocalModel({ url: URL.createObjectURL(file), name: file.name, materialText: bundle.materialText, resourceUrls: bundle.resourceUrls, hasSourceAppearance: hasSourceAppearance(parsed), warnings: bundle.warnings, companionFiles: files.filter((entry) => !modelFormatFromName(entry.name)) });
        adopted = true;
        if (bundle.warnings.length) toast.warning(bundle.warnings.join(" · "));
      } catch (error) {
        if (isCurrent()) toast.error(error instanceof MaterialImportError ? t(`editor.viewport.${error.code}`) : `${t(materialsOnly ? "editor.viewport.invalidMaterials" : "editor.viewport.invalidModelFile")} ${error instanceof Error ? error.message : ""}`);
      } finally {
        if (parsed) disposeLocalValidation(parsed);
        if (!adopted) bundle?.resourceUrls.forEach((url) => URL.revokeObjectURL(url));
        if (isCurrent()) setImporting(false);
      }
    },
    [productId, hydratedFor, catalogUrl, path, setLocalModel, setModelMaterialOverride, t],
  );

  const clearLocalModel = useCallback(() => {
    invalidateLocalImport();
    setImporting(false);
    setLocalModel(null);
  }, [invalidateLocalImport, setLocalModel]);

  const frameModel = useCallback((view?:LayoutFace) => {
    useCanvasParts.setState({focus:null});
    const controls = controlsRef.current;
    const bounds = partsReport?.bounds;
    if (!controls || !bounds) return;
    const camera = controls.object as PerspectiveCamera;
    const centre = centreOf(bounds);
    const direction = camera.position.clone().sub(controls.target).normalize();
    if(view){toModel(direction.set(0,0,1),view);setAutoRotate(false);}
    const distance = fitDistance(camera, centre, cornersOf(bounds), direction, diagonalOf(bounds) * 2);
    controls.target.copy(centre);
    camera.position.copy(centre).addScaledVector(direction, distance);
    camera.lookAt(centre);
    camera.updateProjectionMatrix();
    controls.update();
  }, [partsReport]);

  const multiFace=display && !displayRules && !url?.startsWith("display:example-");
  const eye=useCallback(()=>controlsRef.current?.object.position,[]);
  const editing=selectedLayer??outside[0];
  const dock=display && !alternate && !calibration ? host : null;
  const guidePanel=!unchecked && editing && partsReport && !zoneDraft
    ? <PlacementGuide docked={!!dock} multiFace={multiFace} front={frameModel} eye={eye} key={editing.id} layer={editing} groups={display?partsReport.groups:[]} en={en}/> : null;
  const dockItem = zoneDraft?.id ?? editing?.id;
  useEffect(()=>{
    if(dock && dockItem)dock.scrollIntoView({block:"nearest"});
  },[dock,dockItem]);

  // Reset local readbacks before committing a different model. A passive effect
  // here could erase the new child's layout reports after they have arrived.
  if (reportedUrl !== url) {
    setReportedUrl(url);
    setRulerMeasurements(null);
    setTextReport(null);
    setMeshCount(null);
    setFaceZ(null);
    setOcclusionState("idle");
    setBakeStats(null);
    setAutoRotate(true);
  }

  const viewportTools = !calibration && (
    <ViewportTools
      ruler={ruler}
      onRulerToggle={onRulerToggle}
      onResetView={onResetView}
      onZoomToFit={()=>frameModel()}
      canFit={!!url && partsReport != null}
      onOpenFile={openLocalFile}
      showEditingGuides={showEditingGuides}
      onEditingGuidesToggle={() => setShowEditingGuides((show) => !show)}
      showQuickColour={!sourceAppearance && !!url}
      colours={colours}
      selectedColour={colour}
      onSelectColour={onSelectColour}
    />
  );

  if (!localModel && !modelStoragePath) {
    return (
      <div
        className="relative flex flex-1 min-h-0"
        data-testid="editor-empty-model"
        aria-busy={importing}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void modelFilesFromDrop(e.dataTransfer).then(openLocalFile).catch((error) => toast.error(error.message));
        }}
      >
        <EmptyModelState />
        {importing && <ViewportFallback />}
        {viewportTools}
      </div>
    );
  }

  if (!localModel && (scaleStatus !== "confirmed" || scaleFactor == null)) {
    return <AwaitingSetupState productId={productId} isCatalogueEditor={isCatalogueEditor} />;
  }

  if (!url) {
    return <EmptyModelState />;
  }
  const sourceName = localModel?.name ?? path;
  const drawnScaleFactor = localModel ? (localModel.name.toLowerCase().endsWith(".glb") ? 1000 : 1) : (versionContext ? scaleFactor ?? 1 : alternate?.scale_factor ?? scaleFactor ?? 1);
  const canShowSourceMaterials = !!path && !localModel && hasSourceMaterials(path) && zones.length === 0;
  const sourceMaterials = canShowSourceMaterials && modelAppearanceMode === "source";

  // Transparent canvas over the site's secondary token: the backdrop is the
  // design system's own colour, never tone-mapped (R2).
  return (
    <>
    <div
      ref={viewportElementRef}
      className="relative flex-1 min-h-0 overflow-hidden"
      style={{ background: viewportBackgroundHex }}
      data-viewport-bg={viewportBackgroundHex}
      data-eyedropper={eyedropperArmed ? "1" : undefined}
      data-bucket={paintBucketArmed ? "1" : undefined}
      data-eraser={eraserArmed ? "1" : undefined}
      data-testid="editor-viewport"
      onPointerLeave={() => setHoveredPart(null)}
      aria-busy={importing}
      data-model-importing={importing || undefined}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void modelFilesFromDrop(e.dataTransfer).then(openLocalFile).catch((error) => toast.error(error.message));
      }}
      data-model-format={activeFormat}
      data-material-mode={sourceAppearance ? "source" : "catalogue"}
      data-model-size-mm={modelSizeMm != null ? modelSizeMm.toFixed(2) : undefined}
      // Scene read-backs for the text scenarios: the rendered glyphs and the no-mirroring check.
      data-glyph-count={textReport?.glyphMeshCount}
      data-logo-count={textReport?.logoMeshCount}
      data-logos={textReport ? JSON.stringify(textReport.logos) : undefined}
      // Drawn part meshes vs the file's groups: the buyer view hides the marked branding (4j).
      data-model-mesh-count={meshCount?.drawn}
      data-face-z={faceZ ?? undefined}
      // Face-frame centres of the marked branding groups (4j): what Add text's arc position is derived from.
      data-marked-centres={modelFrame?.markedGlyphCentres.length ? JSON.stringify(modelFrame.markedGlyphCentres.map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)])) : undefined}
      data-model-mesh-total={meshCount?.total}
      data-min-world-determinant={textReport?.minWorldDeterminant}
      data-glyphs={textReport ? JSON.stringify(textReport.glyphs) : undefined}
      // What each layer's relief actually became on screen (Phase 5 R7).
      data-reliefs={textReport ? JSON.stringify(textReport.reliefs) : undefined}
      // Phase 6b: the model's own parts, the zones drawn on it, and whether
      // the occlusion bake is still running in its worker.
      data-parts={partsReport ? JSON.stringify(partsReport.groups) : undefined}
      data-zone-faces={partsReport ? JSON.stringify(partsReport.zoneFaces) : undefined}
      data-zones={
        partsReport
          ? JSON.stringify(
              zones.map((zone, index) => ({
                id: zone.id,
                name: zone.name,
                method: zone.method,
                plane: zone.plane,
                faces: partsReport.zoneFaces[index] ?? 0,
                colourHex: zoneStyles[index]?.colorHex ?? null,
                mode: zone.appearance.mode,
                finishId: zone.appearance.finish_id,
                gradient: zone.appearance.gradient,
              })),
            )
          : undefined
      }
      data-zone-overlaps={partsReport ? JSON.stringify(partsReport.overlaps) : undefined}
      data-zone-sentence={zoneSentence || undefined}
      data-isolated-part={isolatedPart?.index}
      data-total-faces={partsReport?.totalFaces}
      data-occlusion={occlusionState}
      data-occlusion-main-ms={bakeStats ? Math.round(bakeStats.mainThreadMs) : undefined}
      data-occlusion-total-ms={bakeStats ? Math.round(bakeStats.totalMs) : undefined}
    >
      <ViewportBoundary modelUrl={url}
        key={url?.startsWith("display:") ? "artwork:"+modelAttempt : `${url}:${modelAttempt}`}
        onFailure={() => {
          setPartsReport(null);
          setModelSizeMm(null);
          setFaceZ(null);
          setRulerMeasurements(null);
        }}
        fallback={(
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 p-6 text-center" role="alert" data-testid="editor-model-error">
            <p className="text-sm text-foreground">{t("editor.viewport.loadFailed")}</p>
            <button type="button" className="border border-foreground px-3 py-1.5 text-xs" onClick={() => {
              useLoader.clear(ModelFileLoader, url);
              setModelAttempt((attempt) => attempt + 1);
            }}>{t("editor.viewport.retryModel")}</button>
          </div>
        )}
      >
        <Canvas
          events={display ? artworkEvents : createPointerEvents}
          camera={{ fov: 35, position: [20, 20, 60] }}
          dpr={[1, 2]}
          // Image downloads read the live drawing buffer. WebGL clears its
          // default framebuffer after presentation unless preservation is set
          // when the context is created; without this the download is blank.
          gl={{ ...GL_SETTINGS, antialias: true, preserveDrawingBuffer: true }}
          onPointerMissed={onEmptyDoubleClick}
        >
          <ProceduralStudio config={display ? BALANCED_CALIBRATION_STUDIO : undefined} />
          <ViewportBackground />
          <CameraReport />
          <EditorModel
            multiFace={multiFace}
            processingRules={display ? displayRules ?? displayDefaults : managed ? regions.data : null}
            approvedFinish={display && isMetal ? finish?.id : undefined}
            finishPreview={preview}
            key={url}
            url={url}
            sourceName={sourceName}
            scaleFactor={drawnScaleFactor}
            variantScale={localModel ? 1 : variantScale}
            sizePrimaryMm={sizePrimaryMm}
            isMetal={isMetal}
            finish={finish}
            colour={colour}
            baseColourHex={baseColourHex}
            baseOpacity={baseOpacity}
            sourceMaterials={sourceMaterials}
            controlsRef={controlsRef}
            exportContentRef={exportContentRef}
            onModelSizeMm={setModelSizeMm}
            onRulerMeasurements={ruler ? setRulerMeasurements : undefined}
            onFaceZ={setFaceZ}
            markedGroupIndices={localModel || alternate ? [] : markedGroupIndices}
            hideMarked={!originalLettering}
              hiddenGroups={alternate ? previewHiddenParts : viewHiddenGroups}
            zones={zones}
            zoneStyles={zoneStyles}
            showRegionTools={!calibration && !alternate}
            primaryParts={!alternate}
            onPartsReport={setPartsReport}
            onOcclusionState={setOcclusionState}
            onBakeStats={setBakeStats}
            onMeshCount={onMeshCount}
            layers={alternate ? safeLayers : zoneTextPreview(safeLayers, zoneDraft)}
            logoSources={logoSources}
            layerMaterials={layerMaterials}
            onTextReport={setTextReport}
              showEditingGuides={showEditingGuides}
          />
          {showEditingGuides && ruler && rulerMeasurements && (
            <RulerOverlay
              measurements={rulerMeasurements}
              labels={rulerLabels}
              obstacles={handleBridge}
              layer={selectedLayer}
              partBounds={selectedPartBounds}
              faceZ={faceZ ?? rulerMeasurements.maxZ}
              relief={selectedRelief}
            />
          )}
          {showEditingGuides && !calibration && faceZ != null && (
            <HandleProjector layer={selectedLayer} faceZ={handleDepth} bridge={handleBridge} elements={handleElements} />
          )}
          <OrbitControls
            ref={controlsRef}
            makeDefault
            enabled={!regionInteracting}
            enableDamping
            dampingFactor={0.08}
            // Selecting a layer is an interaction too: nothing turns under a handle drag (4i).
            autoRotate={!display && autoRotate && !isInspecting && !freezeCameraForTest}
            autoRotateSpeed={0.6}
            onStart={() => { setAutoRotate(false); setHoveredPart(null); }}
          />
        </Canvas>
      </ViewportBoundary>
      {display && !calibration && !alternate && <><PartNavigation key={path} controls={controlsRef}/><CanvasPartMenu key={"menu"+path}/></>}
      {importing && (
        <div className="pointer-events-none absolute inset-0 z-20" data-testid="local-model-importing">
          <ViewportFallback />
        </div>
      )}
      {showEditingGuides && !calibration && faceZ != null && selectedLayer && (
        <HandlesOverlay key={selectedLayer.id} layer={selectedLayer} bridge={handleBridge} elements={handleElements} />
      )}
      {showEditingGuides && ruler && rulerMeasurements && (
        <RulerLabels measurements={rulerMeasurements} sizeLigne={sizeLigne} sizeLabel={sizeLabel} labels={rulerLabels} layer={selectedLayer} partBounds={selectedPartBounds} relief={selectedRelief} />
      )}
      {!calibration && !alternate && !!partsReport?.groups.length && (
        <div className={`absolute ${trayAbove ? "top-3" : "bottom-3"} left-16 z-20 max-w-[70%] text-xs`}>
          {dock && guidePanel ? createPortal(guidePanel,dock) : guidePanel}
          {unchecked && <p role="status" className="bg-amber-100 p-2">{en?"Checking regions · export unavailable":"未能核實加工區 · 暫停匯出"}</p>}
          {prototype && <p className="bg-amber-100 p-2 text-amber-950">{partsReport.fixture === "button"
            ? (en ? "24 mm prototype · simulated holes" : "24 mm 原型 · 模擬孔位")
            : (en ? "32 mm prototype" : "32 mm 原型")}</p>}
          {sharedPolo && <p className="bg-amber-100 p-2 text-amber-950">{en ? "Shared Polo model · confirm SKU before production" : "共用 Polo 模型 · 生產前請核對產品"}</p>}
          {notice && !(dock && outside.length===1 && outside[0]===editing && !zoneDraft) && <div role="status" className="mb-1 bg-amber-100 p-2 text-amber-950">{notice}
            {!!outside.length && <button className="ml-2 underline" type="button" onClick={fitFirst}>{en ? "Auto fit" : "自動排版"}</button>}
          </div>}
          {!display && <details className="max-w-64 border border-border bg-background/95 p-2">
            <summary className="cursor-pointer">{preview ? preview.name : en ? "WINC · Metal preview" : "WINC · 金屬預覽"}</summary>

            <p className="my-2">{en ? "Select a metal part only. Preview is not saved. Reset to export." : "只選金屬部件。試色不會儲存，請先還原再匯出。"}</p>
            <select className="w-full bg-background" aria-label={en ? "Metal part" : "金屬部件"} value={preview?.part ?? ""}
              onChange={e => setTrial(e.target.value === "" ? undefined : { url, part: Number(e.target.value), name: preview?.name ?? finishNames[0] })}>
              <option value="">{en ? "Choose metal part" : "選擇金屬部件"}</option>
              {partsReport.groups.map((g, i) => <option key={i} value={i} disabled={!g.visible}>{i+1} · {g.name}</option>)}
            </select>
            {preview && <>
              <select className="my-2 w-full bg-background" aria-label="WINC Finish" value={preview.name}
                onChange={e => setTrial({ ...preview, name: e.target.value })}>
                {finishNames.map(name => <option key={name}>{name}</option>)}
              </select>
              <button type="button" onClick={() => setTrial(undefined)}>{en ? "Reset" : "還原"}</button>
            </>}
          </details>}
        </div>
      )}
      {!calibration && !alternate && <EditorToolbox />}
      {(eyedropperArmed || paintBucketArmed || eraserArmed) && <style>{`[data-testid="editor-viewport"], [data-testid="editor-viewport"] canvas { cursor: ${eyedropperArmed ? eyedropperCursor : paintBucketArmed ? bucketCursor : eraserCursor} !important; }`}</style>}
      {(localModel || !calibration) && (
        <div className="absolute top-3 left-14 z-10 flex max-w-[calc(100%_-_4.5rem)] flex-col items-start gap-2">
          <div className="flex min-w-0 flex-col items-start gap-2">
          {localModel && (
            <div className="flex items-center gap-2 border border-border bg-background/90 px-2.5 py-1.5 text-xs text-foreground" data-testid="local-model-banner">
              <span>{t("editor.viewport.localFileBanner", { name: localModel.name })}</span>
              <button type="button" className="underline underline-offset-2" onClick={clearLocalModel}>
                {t("editor.viewport.localFileClear")}
              </button>
            </div>
          )}
          {!calibration && copiedPartStyle && !sampledFinish && (
            <div className="flex items-center gap-2 border-2 border-foreground bg-background px-2 py-2 shadow-md" data-testid="style-clip-banner" data-source={copiedPartStyle.sourceIndex}>
              <span
                className="h-5 w-5 shrink-0 border border-foreground"
                style={{ background: copiedPartStyle.gradient ? gradientCss(copiedPartStyle.gradient) : copiedPartStyle.hex ?? "#9a9a9a" }}
              />
              <span className="text-sm text-foreground">
                {partStylePastedOn ? t("editor.parts.pasted", { name: partStylePastedOn }) : partStylePastedCount ? t("editor.bulk.appliedCount", { count: partStylePastedCount }) : t("editor.parts.copied", { name: copiedPartStyle.sourceName })}
                {" · "}
                {t("editor.parts.copiedHint")}
              </span>
              <button type="button" data-testid="clear-copied-style" onClick={clearCopiedPartStyle} className="shrink-0 border border-foreground px-2 py-1 text-sm text-foreground">
                {t("editor.parts.clearCopy")}
              </button>
            </div>
          )}
          </div>
        </div>
      )}
      {!calibration && copiedPartStyle && sampledFinish && !eyedropperArmed &&
        <div role="status" data-testid="style-clip-banner" data-source={copiedPartStyle.sourceIndex}
          className="absolute bottom-14 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border bg-white px-3 py-2 text-xs text-teal-950 shadow-sm">
          {copiedPartStyle.gradient || copiedPartStyle.hex ?
            <span className="h-5 w-5 rounded-full border" style={{background:copiedPartStyle.gradient ? gradientCss(copiedPartStyle.gradient) : copiedPartStyle.hex!}}/> :
            <img className="h-5 w-5" alt="" src={sampledFinish.swatch_url ?? undefined}/>}
          #{copiedPartStyle.sourceIndex+1} · {en?"Finish":"表面處理"} {sampledFinish.cyc_code}
          {partStylePastedCount ? (en?" · Applied to ":" · 已套用 ")+partStylePastedCount : partStylePastedOn ? (en?" · Applied":" · 已套用") : (en?" · Copied":" · 已複製")}
          <button type="button" data-testid="clear-copied-style" aria-label={t("editor.parts.clearCopy")} className="px-1 text-base" onClick={clearCopiedPartStyle}>×</button>
        </div>}
      {viewportTools}
      {!alternate && showEditingGuides && crossing.length > 0 &&
        <div data-testid="zone-crossing" role="status" className="pointer-events-none absolute left-3 top-2 z-20 max-w-[90%] truncate rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
          {en ? "Text spans both sides · " : "文字跨越分界 · "}{crossing.join("、")}
        </div>}
      {!alternate && showEditingGuides && zoneDraft && (dock ? createPortal(<ZoneCreationPanel key={zoneDraft.id} docked/>,dock) : <ZoneCreationPanel key={zoneDraft.id} />)}
      {!alternate && !calibration && !zoneDraft && <SelectionAppearancePanel active={showEditingGuides} originalHex={originalHex} sourceAppearance={sourceAppearance} />}
      {!calibration && canShowSourceMaterials && (
        <button
          type="button"
          aria-pressed={sourceAppearance}
          className="absolute left-3 top-3 z-10 border border-border bg-background/90 px-2.5 py-1.5 text-xs aria-pressed:border-foreground aria-pressed:font-semibold"
          onClick={() => setModelAppearance(sourceAppearance ? (isMetal || !colour ? "finish" : "colour") : "source")}
        >
          {t("editor.viewport.sourceMaterials")}
        </button>
      )}
      {!calibration && (exportFormat || (!localModel && modelChoice.formats.length > 0)) && (
        <div className="absolute right-3 top-3 z-30 flex flex-col items-end gap-2">
          <div className="flex items-center gap-2 border border-border bg-background/95 p-2">
            {!localModel && !versionContext && <ModelFormatSelect formats={modelChoice.formats} active={modelChoice.active} unavailable={modelChoice.formatsUnavailable} onChange={(format) => {
              const store = useEditorStore.getState();
              store.cancelZoneDraft();
              store.setEditorTool("select");
              store.setHoveredPart(null);
              store.clearGeometrySelections();
              store.resetPreviewParts();
              modelChoice.select(format);
              setExportResult(null);
            }} />}
            {exportFormat && <button type="button" data-testid="design-export-open" aria-expanded={exportPanelOpen}
              className="inline-flex items-center gap-1.5 border border-border bg-background px-2 py-1.5 text-xs text-foreground hover:border-foreground"
              onClick={() => {
                if (display && !memberId) {
                  toast.info(en ? "Please sign in to download." : "請登入會員後下載。");
                  return;
                }
                setExportPanelOpen(open => !open);
              }}>
              <Download className="h-3.5 w-3.5" />{t("editor.export.button", { format: exportFormat.toUpperCase() })}
            </button>}
          </div>
          {workspace.wide && exportPanelOpen && exportFormat && renderExportPanel(false)}
        </div>
      )}
      </div>
      {!workspace.wide && exportFormat && (
        <Sheet open={exportPanelOpen} onOpenChange={setExportPanelOpen} modal={false}>
          <SheetContent
            side="bottom"
            overlay={false}
            onEscapeKeyDown={() => setExportPanelOpen(false)}
            data-testid="design-export-mobile-sheet"
            className="flex h-[58dvh] max-h-[58dvh] w-full flex-col gap-0 overflow-hidden px-0 pb-0 pt-4"
          >
            <SheetHeader className="shrink-0 px-4 pb-3 text-left">
              <SheetTitle className="text-sm font-medium">{t("editor.export.title", { format: exportFormat.toUpperCase() })}</SheetTitle>
            </SheetHeader>
            {renderExportPanel(true)}
          </SheetContent>
        </Sheet>
      )}
    </>
  );
}
