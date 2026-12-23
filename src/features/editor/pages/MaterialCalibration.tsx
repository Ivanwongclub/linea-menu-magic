import { calibrationLabel } from "./calibrationLabels";
import {useI18n} from "@/features/i18n/I18nProvider";
import { SurfaceImage } from "@/features/editor/components/SurfaceImage";
import { useQuery } from "@tanstack/react-query";
import { catalogue } from "../lib/displayGeometry";
import { displayProduct } from "../lib/displayProduct";
import { approvedRecipe, finishNames } from "../lib/materials/approvedPreview";
import { Aperture, Box, Check, ChevronDown, Focus, Images, Redo2, Search, SlidersHorizontal, SplitSquareHorizontal, Sun, Undo2, ZoomIn } from "lucide-react";
import { REPRESENTATIVE_PRESETS } from "../lib/materials/representativePresets";
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { COPPER_CODE, COPPER_STANDARD } from "../lib/materials/copperFixture";
import { applyCustom, isParameterActive, MATERIAL_PARAMETERS, materialAssignmentSchema, materialRecipeSchema, originComponent, type MaterialAssignment, type MaterialRecipe, type NumericParameter } from "../lib/materials/recipe";
import { CalibrationViewport, useCalibrationParts, type Light, type Renderer } from "./CalibrationViewport";
import { cameraAngles, cameraFromAngles, homeCamera, type CameraPose } from "./calibrationCamera";
import { PREVIEW_GEOMETRIES, type PreviewGeometry } from "./calibrationGeometry";
import { editingHistory, reduceHistory, type EditingHistory, type HistoryAction } from "./calibrationHistory";
import { useCalibrationProduct } from "./calibrationProduct";
import { useEditorProductsWithModels } from "../hooks/useEditorProduct";

import "./MaterialCalibration.css";
import { calibrationCatalogue } from "./calibrationCatalogue";
import { calibrationMappingForGeometry, resolveCalibrationRecipe, supportsCalibrationParameter } from "./calibrationMapping";
import { connectedPatinaBandCenterMm, connectedPatinaScaleForBandCenterMm, connectedPatinaWavelengthBandMm, legacyPatinaEdgeWidthMm, patinaCellSizeMm, patinaMorphologyBandCenterMm, patinaMorphologyFrequencyForBandCenterMm, patinaWavelengthBandsMm } from "../lib/materials/patinaMapping";
import { radialBrushPeriod, radialTexturePeriod } from "../lib/materials/radialBrush";
import { calibrationLimitations, calibrationStarter } from "./chartCalibration";
import { DEFAULT_LIGHT_AZIMUTH, DEFAULT_LIGHT_ELEVATION } from "./calibrationLighting";
import { TONE_MAPPING_EXPOSURE } from "../lib/renderSettings";
import { WINC_FINISHES, wincFinishAssignment, wincRecipeLimitations } from "./wincRecipes";
import { loadLastSelectedWincFinish, saveLastSelectedWincFinish, WINC_CALIBRATION_PROFILE_STORAGE_KEY } from "./calibrationRecipeProfiles";
import { readSet, writeSet, type LabSet } from "./labCollection";
import { useLabSwatches } from "./useLabSwatches";
import { CALIBRATION_REFERENCE_ALTERNATES, CALIBRATION_REFERENCE_SOURCES, safeHttpsUrl, type CalibrationReferenceSource } from "./calibrationReferences";
import { deleteSavedCalibrationReference, listSavedCalibrationReferences, saveCalibrationReference, type SavedCalibrationReference } from "./calibrationReferenceStore";
import { CalibrationColourControl } from "./CalibrationColourControl";
import { calibrationToneChoices, calibrationTonePreviewHex } from "./calibrationTone";
import { applyCalibrationOxidationLook, calibrationOxidationLookFor, CALIBRATION_OXIDATION_LOOKS, type CalibrationOxidationLook } from "./calibrationOxidationLook";

const FIELD_CLASS = "w-full min-w-0 rounded border border-input bg-background px-2 py-1.5 text-sm";
const NUMBER_KEYS = Object.keys(MATERIAL_PARAMETERS) as NumericParameter[];
const RENDERER_LABELS: Record<Renderer, string> = {
  legacy: "Legacy renderer",
  shared: "G1 calibration renderer",
  editor: "G1 editor model",
};
const defaults: LabSet = Object.fromEntries(finishNames.map(id => {
  const recipe = approvedRecipe(id);
  return [id, {recipe, standardTone: recipe.tone}];
}));

interface MaterialEditing {
  collection: LabSet;
  backup?: LabSet;

  assignment: MaterialAssignment;
  toneStandard: number;
  baseline: { assignment: MaterialAssignment; selectedCode: string; toneStandard: number } | null;
  selectedCode: string;
}
interface ReferenceAsset {
  imageUrl: string;
  sourceUrl: string;
  label: string;
  kind: "local" | "online";
  imageBlob?: Blob;
}

function NumberControl({ label, value, min, max, step, onValue }: {
  label: string; value: number; min: number; max: number; step: number; onValue: (next: number, transaction?: symbol) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const {language} = useI18n();
  const drag = useRef<symbol>();
  return <label className="fl-number"><span>{label}</span>
    {max - min < 10000 && <input aria-label={language === "en" ? `${label} slider` : label + (language==="zh-Hans"?"滑块":"滑桿")} className="block w-full accent-primary"
      type="range" min={min} max={max} step={step} value={value}
      onPointerDown={() => { drag.current = Symbol(label); }}
      onPointerUp={() => { drag.current = undefined; }}
      onPointerCancel={() => { drag.current = undefined; }}
      onBlur={() => { drag.current = undefined; }}
      onChange={(event) => { setDraft(null); onValue(event.target.valueAsNumber, drag.current); }} />}
    <input aria-label={label} className={FIELD_CLASS} type="number" min={min} max={max} step={step} value={draft ?? value}
      onChange={(event) => {
        setDraft(event.target.value);
        const next = event.target.valueAsNumber;
        if (Number.isFinite(next) && next >= min && next <= max) onValue(next);
      }}
      onBlur={() => setDraft(null)} />
  </label>;
}

export default function MaterialCalibration() {
  const [reviewPack, setReviewPack] = useState<LabSet>({});
  const [packName, setPackName] = useState("");
  const [threeUp, setThreeUp] = useState(false);
  const importSerial = useRef(0);
  const [packError, setPackError] = useState("");
  const [query, setQuery] = useState("");
  const [shape, setShape] = useState<PreviewGeometry>(location.pathname.startsWith("/admin/") || import.meta.env.PROD || new URLSearchParams(window.location.search).has("artwork") ? "product" : "disc");
  const [couponSize, setCouponSize] = useState(30);
  const [cylinderDiameter, setCylinderDiameter] = useState(30);
  const {language:uiLanguage}=useI18n();
  const localText = (en:string,tw:string,cn=tw)=>uiLanguage==="en"?en:uiLanguage==="zh-Hans"?cn:tw;
  const local = (text: string) => calibrationLabel(text, uiLanguage);
  const label=localText;
  const params = new URLSearchParams(window.location.search);
  const requestedArtwork = "#" + (params.get("artwork") ?? "073");
  const focusedModel=location.pathname.startsWith("/admin/")&&!params.has("artwork")?sessionStorage.getItem("cms-model"):null;
  const [showReference, setShowReference] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const productCatalog = useEditorProductsWithModels(shape === "product");
  const artworkList = useQuery({
    queryKey: ["lab-display-list"], enabled: shape === "product", staleTime: 60000,
    queryFn: ({signal}) => catalogue(signal,location.pathname.startsWith("/admin/")?"admin":false),
  });
  const artworks = (artworkList.data ?? []).map(m=>displayProduct(m,24));
  const allProducts = [...artworks, ...productCatalog.products];
  const matchingProducts = allProducts.filter(item => (item.id.startsWith("display:")
    ? item.name + " " + item.item_code
    : item.name + " " + item.item_code + " " + item.slug).toLowerCase().includes(productSearch.trim().toLowerCase()));
  const selectedProduct = selectedProductId ? allProducts.find(item => item.id === selectedProductId)
    : artworks.find(item=>item.id==="display:"+focusedModel) ?? artworks.find(item=>item.item_code===requestedArtwork) ?? artworks.find(item=>item.item_code==="#073") ?? artworks[0];
  const artwork = selectedProduct?.id.startsWith("display:");
  const film = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const bar = film.current;
    const item = bar?.querySelector<HTMLElement>('button[aria-pressed="true"]');
    if (bar && item) bar.scrollLeft = item.offsetLeft - (bar.clientWidth - item.offsetWidth) / 2;
  }, [selectedProduct?.id, productSearch, shape]);
  const [camera, setCamera] = useState(() => homeCamera(30));
  const [beforeMacro, setBeforeMacro] = useState<CameraPose | null>(null);
  const [wipe, setWipe] = useState(false);
  const [divider, setDivider] = useState(50);
  const [compare, setCompare] = useState(false);
  const [focusPreview, setFocusPreview] = useState(false);
  const compareBeforeFocus = useRef<boolean | null>(null);
  const initialEditing = useRef<MaterialEditing | null>(null);
  if (!initialEditing.current) {
    const initialCode = finishNames.find((_,i)=>String(i+1).padStart(2,"0")===params.get("finish"))
      ?? loadLastSelectedWincFinish() ?? WINC_FINISHES[0].id;
    const initialFinish = WINC_FINISHES.find(finish => finish.id === initialCode) ?? WINC_FINISHES[0];
    const initialAssignment = wincFinishAssignment(initialFinish);
    let collection = defaults;
    try {
      collection = readSet(localStorage.getItem(WINC_CALIBRATION_PROFILE_STORAGE_KEY), defaults);
    } catch { /* Storage can be disabled. The save indicator reports this below. */ }
    const savedRecipe = collection[initialFinish.id].recipe;
    initialEditing.current = {
      collection,
      assignment: savedRecipe ? applyCustom(initialAssignment, savedRecipe) : initialAssignment,
      toneStandard: collection[initialFinish.id].standardTone,
      baseline: null,
      selectedCode: initialFinish.id,
    };
  }
  const [profileSaveError, setProfileSaveError] = useState("");
  const [history, dispatch] = useReducer(
    (current: EditingHistory<MaterialEditing>, action: HistoryAction<MaterialEditing>) => {
      if (action.type !== "edit") return reduceHistory(current, action);
      return reduceHistory(current, { ...action, update: before => {
        const next = action.update(before);
        const entry = next.collection[next.selectedCode];
        if (!entry || next === before || (entry.recipe === next.assignment.recipe && entry.standardTone === next.toneStandard)) return next;
        const value = { recipe: next.assignment.recipe, standardTone: next.toneStandard };
        return { ...next, collection: { ...next.collection, [next.selectedCode]: value } };
      } });
    },
    initialEditing.current,
    editingHistory<MaterialEditing>,
  );
  const { assignment, toneStandard, baseline, selectedCode, collection, backup } = history.current;
  const reviewing = threeUp && compare && !wipe && !focusPreview;
  const imported = reviewPack[selectedCode];
  const selectedWinc = WINC_FINISHES.find(finish => finish.id === selectedCode);
  const selectedChart = calibrationCatalogue.find(finish => finish.code === selectedCode);
  const selected = selectedWinc
    ? { code: selectedWinc.id, name: selectedWinc.name, hex: selectedWinc.hex }
    : selectedChart;
  if (!selected) throw new Error(`Unknown calibration recipe ${selectedCode}`);
  const toneChoices = calibrationToneChoices(toneStandard);
  const curatedReference = selectedWinc ? CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === selectedWinc.id) : undefined;
  const alternateReferences = selectedWinc ? CALIBRATION_REFERENCE_ALTERNATES.filter(item => item.finishId === selectedWinc.id) : [];
  const representative = !!selectedWinc || !!REPRESENTATIVE_PRESETS[selectedCode];
  const limitations = selectedWinc ? wincRecipeLimitations(selectedWinc) : calibrationLimitations(selectedChart!);
  const { recipe } = assignment;
  const originalAngle = defaults[selectedCode]?.recipe.smoothingAngle ?? 0;
  const product = useCalibrationProduct(shape==="product", selectedProduct, artwork ? recipe.smoothingAngle ?? originalAngle : 0);
  const sizeMm = shape === "coupon" ? couponSize
    : shape === "cylinder" ? cylinderDiameter : product.sample?.sizeMm ?? 30;
  const artworkPose = product.sample?.home;
  const parts = useCalibrationParts(shape, sizeMm, product.sample?.parts);
  const mapping = calibrationMappingForGeometry(shape);
  const controlRecipe = resolveCalibrationRecipe(recipe, mapping);
  const original = useMemo(() => selectedWinc ? approvedRecipe(selectedWinc.id) : null, [selectedWinc]);
  const radial = controlRecipe.brushMode === "radial";
  const designControl = (key: "tone" | "roughness" | "anisotropy" | "groovePitch" | "grooveDepth" | "oxideCoverage" | "patinaSpread" | "grainStrength" | "microRoughness" | "pearlAmount", label: string) => {
    if (!supportsCalibrationParameter(key, mapping) || !isParameterActive(key, controlRecipe)) return null;
    const { min, max, step } = MATERIAL_PARAMETERS[key];
    return <NumberControl label={local(label)} min={min} max={max} step={step} value={controlRecipe[key] ?? 0}
      onValue={(value, transaction) => setParameter(key, value, transaction, key === "tone")} />;
  };
  const unsupportedStoredPlanarBrush = controlRecipe.brushMode === "off" && recipe.brushMode !== "off";
  const [rendererA, setRendererA] = useState<Renderer>("legacy");
  const [rendererB, setRendererB] = useState<Renderer>("editor");
  const [lighting, setLighting] = useState<Light>("balanced");
  const [lightAngle, setLightAngle] = useState(DEFAULT_LIGHT_AZIMUTH);
  const [lightElevation, setLightElevation] = useState(DEFAULT_LIGHT_ELEVATION);
  const [lightIntensity, setLightIntensity] = useState(350);
  const [environmentStrength, setEnvironmentStrength] = useState(1);
  const [exposure, setExposure] = useState(TONE_MAPPING_EXPOSURE);
  const [controlMode, setControlMode] = useState<"design" | "advanced">("design");
  const [reference, setReference] = useState<ReferenceAsset | null>(null);
  const referencesByFinish = useRef(new Map<string, { reference: ReferenceAsset; savedReferenceId: string }>());
  const previousReferenceFinish = useRef<string | null>(null);
  const [referenceLabel, setReferenceLabel] = useState("");
  const [referenceImageUrl, setReferenceImageUrl] = useState("");
  const [referenceSourceUrl, setReferenceSourceUrl] = useState("");
  const [referenceError, setReferenceError] = useState("");
  const [referenceImageFailed, setReferenceImageFailed] = useState(false);
  const [savedReferences, setSavedReferences] = useState<SavedCalibrationReference[]>([]);
  const [selectedSavedReferenceId, setSelectedSavedReferenceId] = useState("");
  const [referenceStoreError, setReferenceStoreError] = useState("");
  const activeReferenceSource = reference?.kind === "online"
    ? [...CALIBRATION_REFERENCE_SOURCES, ...CALIBRATION_REFERENCE_ALTERNATES].find(item =>
      item.finishId === selectedWinc?.id && safeHttpsUrl(item.imageUrl) === reference.imageUrl)
    : undefined;
  const isOwnerSelectedReference = reference?.kind === "online"
    && !!curatedReference
    && safeHttpsUrl(curatedReference.imageUrl) === reference.imageUrl;
  const displayedReferenceSource = activeReferenceSource ?? (!reference ? curatedReference : undefined);

  useLayoutEffect(() => {
    setBeforeMacro(null);
    setCamera(artworkPose ?? homeCamera(sizeMm, shape === "coupon"));
  }, [shape, sizeMm, artworkPose]);

  useEffect(() => {
    if (!selectedWinc) return;
    try {
      saveLastSelectedWincFinish(selectedWinc.id);
      const custom = Object.fromEntries(Object.entries(collection).filter(([key, entry]) =>
        JSON.stringify(entry) !== JSON.stringify(defaults[key])));
      localStorage.setItem(WINC_CALIBRATION_PROFILE_STORAGE_KEY, writeSet(custom));
      setProfileSaveError("");
    } catch {
      setProfileSaveError("Could not save this finish adjustment in this browser.");
    }
  }, [selectedWinc, collection]);

  useEffect(() => {
    let active = true;
    listSavedCalibrationReferences().then(references => {
      if (active) setSavedReferences(references);
    }).catch(error => {
      if (active) setReferenceStoreError(error instanceof Error ? error.message : "Local reference storage is unavailable.");
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const previousCode = previousReferenceFinish.current;
    if (previousCode === selectedCode) return;
    previousReferenceFinish.current = selectedCode;

    if (previousCode && reference) {
      referencesByFinish.current.set(previousCode, {
        reference: reference.kind === "local" ? { ...reference, imageUrl: "" } : reference,
        savedReferenceId: selectedSavedReferenceId,
      });
    } else if (previousCode) {
      referencesByFinish.current.delete(previousCode);
    }

    setReferenceError("");
    setReferenceImageFailed(false);
    const remembered = referencesByFinish.current.get(selectedCode);
    if (remembered) {
      const restored = remembered.reference.kind === "local"
        ? remembered.reference.imageBlob
          ? { ...remembered.reference, imageUrl: URL.createObjectURL(remembered.reference.imageBlob) }
          : null
        : remembered.reference;
      setSelectedSavedReferenceId(restored ? remembered.savedReferenceId : "");
      setReference(restored);
      setReferenceLabel(restored?.label ?? "");
      setReferenceImageUrl(restored?.kind === "online" ? restored.imageUrl : "");
      setReferenceSourceUrl(restored?.sourceUrl ?? "");
      return;
    }

    setSelectedSavedReferenceId("");
    const source = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === selectedCode);
    const imageUrl = source ? safeHttpsUrl(source.imageUrl) : null;
    const sourceUrl = source ? safeHttpsUrl(source.sourceUrl) : null;
    if (!source || !imageUrl || !sourceUrl) {
      setReference(null);
      setReferenceLabel("");
      setReferenceImageUrl("");
      setReferenceSourceUrl("");
      return;
    }

    setReference({ imageUrl, sourceUrl, label: source.label, kind: "online" });
    setReferenceLabel(source.label);
    setReferenceImageUrl(imageUrl);
    setReferenceSourceUrl(sourceUrl);
  }, [selectedCode, reference, selectedSavedReferenceId]);

  useEffect(() => {
    function onShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || !(event.metaKey || event.ctrlKey)) return;
      const target = event.target;
      if (target instanceof HTMLElement &&
        (target.isContentEditable || target.closest('textarea, select, [role="textbox"], input:not([type="range"])'))) return;
      const key = event.key.toLowerCase();
      if (key === "z" || (event.ctrlKey && key === "y")) {
        event.preventDefault();
        dispatch({ type: event.shiftKey || key === "y" ? "redo" : "undo" });
      }
    }
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

  function toggleMacro() {
    if (beforeMacro) {
      setCamera(beforeMacro);
      setBeforeMacro(null);
    } else {
      setBeforeMacro(camera);
      setCamera({ ...camera, zoom: camera.zoom * 8 });
    }
  }

  function resetCamera() {
    setBeforeMacro(null);
    setCamera(artworkPose ?? homeCamera(sizeMm, shape === "coupon"));
  }

  const toggleFocusPreview = useCallback(() => {
    if (focusPreview) {
      setFocusPreview(false);
      if (compareBeforeFocus.current !== null) setCompare(compareBeforeFocus.current);
      compareBeforeFocus.current = null;
      return;
    }
    compareBeforeFocus.current = compare;
    setCompare(false);
    setFocusPreview(true);
  }, [focusPreview, compare]);

  useEffect(() => {
    if (!focusPreview) return;
    const exitOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") toggleFocusPreview();
    };
    window.addEventListener("keydown", exitOnEscape);
    return () => window.removeEventListener("keydown", exitOnEscape);
  }, [focusPreview, toggleFocusPreview]);

  function selectPreset(code: string = selectedCode) {
    const wincFinish = WINC_FINISHES.find(item => item.id === code);
    const preset = REPRESENTATIVE_PRESETS[code];
    const finish = calibrationCatalogue.find(item => item.code === code);
    if (!wincFinish && !preset && !finish) return;
    const ownerStartingAssignment = wincFinish ? wincFinishAssignment(wincFinish) : undefined;
    const savedRecipe = wincFinish ? collection[wincFinish.id].recipe : undefined;
    const next = ownerStartingAssignment
      ? savedRecipe ? applyCustom(ownerStartingAssignment, savedRecipe) : ownerStartingAssignment
      : preset ?? calibrationStarter(finish!);
    const validated = materialAssignmentSchema.parse(next);
    const nextToneStandard = wincFinish
      ? collection[wincFinish.id].standardTone
      : validated.recipe.tone;
    dispatch({ type: "edit", update: current => ({ ...current, selectedCode: code, assignment: validated, toneStandard: nextToneStandard }) });
  }
  function applySet(restore = false) {
    const next = restore ? backup : reviewPack;
    if (!next?.[selectedCode]) return;
    dispatch({type:"edit", update: current => ({
      ...current, collection: next, backup: restore ? undefined : current.collection,
      assignment: applyCustom(current.assignment, next[current.selectedCode].recipe),
      toneStandard: next[current.selectedCode].standardTone,
    })});
  }
  function exportSet() {
    const url = URL.createObjectURL(new Blob([writeSet(collection)], {type:"application/json"}));
    const link = document.createElement("a");
    link.href = url;
    link.download = "WINC-10-Lab.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function resetRecipe() {
    const wincFinish = WINC_FINISHES.find(item => item.id === selectedCode);
    if (!wincFinish) return selectPreset(selectedCode);
    const start = wincFinishAssignment(wincFinish);
    dispatch({type:"edit",update:current=>({...current,assignment:start,toneStandard:start.recipe.tone})});
  }

  function saveBaseline() {
    setThreeUp(false);
    setWipe(false);
    dispatch({ type: "edit", update: current => ({ ...current, baseline: { assignment: current.assignment, selectedCode: current.selectedCode, toneStandard: current.toneStandard } }) });
    setCompare(true);
  }
  function restoreBaseline() {
    dispatch({ type: "edit", update: current => {
      if (!current.baseline) return current;
      const saved = current.baseline;
      return { ...current, assignment: saved.assignment, selectedCode: saved.selectedCode, toneStandard: saved.toneStandard };
    } });
  }

  function clearBaseline() {
    dispatch({ type: "edit", update: (current) => current.baseline ? { ...current, baseline: null } : current });
  }

  function preset(light: Light, angle: number, elevation: number, intensity: number, strength: number) {
    setLighting(light);
    setLightAngle(angle);
    setLightElevation(elevation);
    setLightIntensity(intensity);
    setEnvironmentStrength(strength);
    setExposure(TONE_MAPPING_EXPOSURE);
  }
  function resetInspectionConditions() {
    setLighting("balanced");
    setLightAngle(DEFAULT_LIGHT_AZIMUTH);
    setLightElevation(DEFAULT_LIGHT_ELEVATION);
    setLightIntensity(350);
    setEnvironmentStrength(1);
    setExposure(TONE_MAPPING_EXPOSURE);
  }

  const { yaw, pitch } = cameraAngles(camera);
  const splitView = compare && wipe && !!original;
  const assignmentA = baseline?.assignment ?? assignment;
  const viewARenderers: Renderer[] = ["shared"];
  const sourceIdA = assignmentA.kind === "standard" ? assignmentA.finishId : assignmentA.sourcePresetId;
  if (!baseline && COPPER_STANDARD.kind === "standard" && sourceIdA === COPPER_STANDARD.finishId) {
    viewARenderers.unshift("legacy");
    if (shape === "coupon") viewARenderers.push("editor");
  }
  const effectiveRendererA = viewARenderers.includes(rendererA) ? rendererA : "shared";
  const effectiveRenderer = (renderer: Renderer) => (renderer === "legacy" && selectedCode !== COPPER_CODE) || (renderer === "editor" && (shape !== "coupon" || selectedCode !== COPPER_CODE)) ? "shared" : renderer;
  const viewportProps = { shape, parts, sizeMm, pose: camera, onCameraChange: setCamera, lighting, lightAngle, lightElevation, lightIntensity, environmentStrength, exposure, focusResolution: focusPreview,
    empty: uiLanguage !== "en"
      ? product.error || productCatalog.error
        ? label("", "模型載入失敗，請檢查權限及檔案完整性。", "模型加载失败，请检查权限及文件完整性。")
        : label("", "正在載入模型…", "正在加载模型…")
      : artwork ? product.error ?? "Loading artwork…" : productCatalog.isLoading ? "Loading public product models…"
      : productCatalog.error ? "The public product model list could not load."
      : product.error ?? `Loading ${selectedProduct?.name ?? "product model"}…` };
  useEffect(() => () => {
    if (reference?.kind === "local") URL.revokeObjectURL(reference.imageUrl);
  }, [reference]);

  function handleLocalReference(file: File) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setReferenceError("Choose a PNG, JPEG or WebP reference image.");
      return;
    }
    const enteredLabel = referenceLabel.trim();
    const label = enteredLabel && enteredLabel !== reference?.label ? enteredLabel : file.name;
    setReferenceImageFailed(false);
    setReferenceError("");
    setReferenceLabel(label);
    setShowReference(true);
    setReference({ imageUrl: URL.createObjectURL(file), sourceUrl: "", label, kind: "local", imageBlob: file });
    setReferenceSourceUrl("");
    setSelectedSavedReferenceId("");
  }

  function useOnlineReference() {
    const imageUrl = safeHttpsUrl(referenceImageUrl);
    const sourceUrl = safeHttpsUrl(referenceSourceUrl);
    if (!imageUrl || !sourceUrl) {
      setReferenceError("Use HTTPS for both the direct image URL and its source page.");
      return;
    }
    setReferenceImageFailed(false);
    setReferenceError("");
    setShowReference(true);
    setReference({ imageUrl, sourceUrl, label: referenceLabel.trim() || "Online finish reference", kind: "online" });
    setSelectedSavedReferenceId("");
  }

  function loadReferenceSource(source: CalibrationReferenceSource) {
    const imageUrl = safeHttpsUrl(source.imageUrl);
    const sourceUrl = safeHttpsUrl(source.sourceUrl);
    if (!imageUrl || !sourceUrl) {
      setReferenceError("This public sample has an invalid image or source URL.");
      return;
    }
    setReferenceImageFailed(false);
    setReferenceError("");
    setReferenceLabel(source.label);
    setReferenceImageUrl(imageUrl);
    setReferenceSourceUrl(sourceUrl);
    setShowReference(true);
    setReference({ imageUrl, sourceUrl, label: source.label, kind: "online" });
    setSelectedSavedReferenceId("");
  }

  function loadCuratedReference() {
    if (curatedReference) loadReferenceSource(curatedReference);
  }

  function updateReferenceLabel(label: string) {
    setReferenceLabel(label);
    setReference(current => current ? { ...current, label: label || "Finish reference" } : current);
  }

  function updateReferenceSource(source: string) {
    setReferenceSourceUrl(source);
    const safeSource = safeHttpsUrl(source) ?? "";
    setReference(current => current ? { ...current, sourceUrl: safeSource } : current);
  }

  function removeReference() {
    if (reference?.kind === "local") URL.revokeObjectURL(reference.imageUrl);
    setReference(null);
    setReferenceLabel("");
    setReferenceImageUrl("");
    setReferenceSourceUrl("");
    setReferenceError("");
    setReferenceImageFailed(false);
    setSelectedSavedReferenceId("");
  }

  async function refreshSavedReferences() {
    try {
      setSavedReferences(await listSavedCalibrationReferences());
      setReferenceStoreError("");
    } catch (error) {
      setReferenceStoreError(error instanceof Error ? error.message : "Could not access this browser's saved references.");
    }
  }

  async function saveCurrentReference() {
    if (!reference) return;
    const record: SavedCalibrationReference = {
      schemaVersion: 1,
      id: crypto.randomUUID(),
      finishId: selectedCode,
      label: reference.label.trim() || "Finish reference",
      kind: reference.kind,
      imageBlob: reference.kind === "local" ? reference.imageBlob : undefined,
      imageUrl: reference.kind === "online" ? safeHttpsUrl(reference.imageUrl) ?? undefined : undefined,
      sourceUrl: reference.sourceUrl,
      savedAt: Date.now(),
    };
    try {
      await saveCalibrationReference(record);
      await refreshSavedReferences();
      setSelectedSavedReferenceId(record.id);
    } catch (error) {
      setReferenceStoreError(error instanceof Error ? error.message : "Could not save this reference on this browser.");
    }
  }

  function loadSavedReference(id: string) {
    setSelectedSavedReferenceId(id);
    const saved = savedReferences.find(item => item.id === id);
    if (!saved) return;
    const imageUrl = saved.kind === "local" && saved.imageBlob ? URL.createObjectURL(saved.imageBlob) : saved.imageUrl;
    if (!imageUrl) return;
    setReferenceImageFailed(false);
    setReferenceError("");
    setReferenceStoreError("");
    setReferenceLabel(saved.label);
    setReferenceImageUrl(saved.kind === "online" ? saved.imageUrl ?? "" : "");
    setReferenceSourceUrl(saved.sourceUrl);
    setShowReference(true);
    setReference({ imageUrl, sourceUrl: saved.sourceUrl, label: saved.label, kind: saved.kind, imageBlob: saved.imageBlob });
  }

  async function removeSavedReference() {
    if (!selectedSavedReferenceId) return;
    try {
      await deleteSavedCalibrationReference(selectedSavedReferenceId);
      setSelectedSavedReferenceId("");
      await refreshSavedReferences();
    } catch (error) {
      setReferenceStoreError(error instanceof Error ? error.message : "Could not remove this saved reference.");
    }
  }
  function setParameter<K extends keyof MaterialRecipe>(key: K, value: MaterialRecipe[K], transaction?: symbol, promoteToneToStandard = false) {
    dispatch({ type: "edit", transaction, update: (current) => {
      const sameValue = JSON.stringify(current.assignment.recipe[key]) === JSON.stringify(value);
      const toneStandard = key === "tone" && promoteToneToStandard ? value as number : current.toneStandard;
      if (sameValue && toneStandard === current.toneStandard) return current;
      if (sameValue) return { ...current, toneStandard };
      const result = materialRecipeSchema.safeParse({ ...current.assignment.recipe, [key]: value });
      return result.success ? { ...current, toneStandard, assignment: applyCustom(current.assignment, result.data) } : current;
    } });
  }
  function setOxidationLook(look: CalibrationOxidationLook) {
    dispatch({ type: "edit", update: current => {
      const recipe = applyCalibrationOxidationLook(current.assignment.recipe, look);
      if (JSON.stringify(recipe) === JSON.stringify(current.assignment.recipe)) return current;
      return { ...current, assignment: applyCustom(current.assignment, recipe) };
    } });
  }
  const angle = controlRecipe.brushAngle * Math.PI / 180;
  const acrossX = -Math.sin(angle);
  const acrossY = Math.cos(angle);
  const grooveOffset = acrossX * recipe.brushOrigin[0] + acrossY * recipe.brushOrigin[1];
  const options = <>
    {selectedCode === COPPER_CODE && <option value="legacy">{local(RENDERER_LABELS.legacy)}</option>}
    <option value="shared">{local(RENDERER_LABELS.shared)}</option>
    {shape === "coupon" && selectedCode === COPPER_CODE && <option value="editor">{local(RENDERER_LABELS.editor)}</option>}
  </>;
  const sampleNumber = (code: string) => String(finishNames.indexOf(code)+1).padStart(2,"0");
  const previewNumber = selectedWinc ? sampleNumber(selectedWinc.id) : "07";
  const matches = WINC_FINISHES.filter(f => `${f.id} ${local(f.name)}`.toLowerCase().includes(query.trim().toLowerCase()));
  const swatches = useLabSwatches(selectedCode, collection,
    JSON.stringify([shape, sizeMm, shape === "product" && selectedProduct?.id, lighting, lightAngle, lightElevation,
      lightIntensity, environmentStrength, exposure, camera, rendererB, recipe.smoothingAngle]));
  const previous = imported?.recipe ?? (baseline?.selectedCode === selectedCode ? baseline.assignment.recipe : original);
  const previousTitle = imported ? "Imported" : baseline?.selectedCode === selectedCode ? "Saved A" : "Approved G";
  function status(id: string) {
    const active = JSON.stringify(collection[id].recipe);
    if (reviewPack[id] && active === JSON.stringify(reviewPack[id].recipe)) return "Applied";
    if (active !== JSON.stringify(defaults[id].recipe)) return "Modified";
    return reviewPack[id] ? "Ready" : "Approved G";
  }
  const applied = finishNames.filter(id => status(id) === "Applied").length;
  return <main className={`fl-shell${focusPreview ? " fl-preview-focus" : ""}`}>
    <header className="fl-header">

      <h1><Aperture aria-hidden="true" size={22}/> {label("Material & Finish Lab","材質及表面處理實驗室","材质及表面处理实验室")}</h1>
      <p className="mt-1 text-sm" data-testid="calibration-assignment-identity" data-kind={assignment.kind}
        data-cyc-code={assignment.kind === "standard" ? assignment.cycCode : undefined}
        data-source-code={assignment.kind === "custom" ? assignment.sourceFinishCode : undefined}
        data-winc-id={selectedWinc?.id}>
        {selectedWinc ? label("WINC recipe","配方","配方")+" · "+local(selected.name) : assignment.kind === "standard" ? `${selected.code} · ${selected.name}` : "Custom calibration · source: " + selected.name}
      </p>
      <span className="fl-status" data-testid="calibration-profile-status" role="status">
        {(profileSaveError && label(profileSaveError,"無法儲存配方，請檢查本機儲存空間。","无法保存配方，请检查本机存储空间。")) || <><Check size={15} aria-hidden="true"/> {label("Autosave · this browser","自動儲存於此瀏覽器","自动保存于此浏览器")}</>}
      </span>
    </header>
    {focusPreview && <button className="fl-focus-exit" type="button" data-testid="focus-preview-exit" onClick={toggleFocusPreview}>{local("Exit focus · Esc")}</button>}
    <div className="fl-workspace">
      <aside className="fl-library" aria-label={localText("Finish library", "表面處理庫", "表面处理库")}>
        <h2>{label("Finishes","表面處理","表面处理")} <span>{matches.length} {label("profiles","款")}</span></h2>
        <label className="fl-search">
          <Search size={15} aria-hidden="true" />
          <input type="search" aria-label={label("Search finishes","搜尋表面處理","搜索表面处理")} placeholder={label("Search finishes","搜尋表面處理","搜索表面处理")} value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        <div className="fl-library-list">
          {!matches.length && <p role="status">{label("No matching finishes","沒有相符的表面處理","没有匹配的表面处理")}</p>}
          {matches.map(f =>
            <button key={f.id} type="button" data-testid="calibration-finish" data-code={f.id}
              aria-pressed={f.id === selectedCode} className={f.id === selectedCode ? "fl-active" : ""} onClick={() => selectPreset(f.id)}>
              {swatches.images[f.id]
                ? <img className="fl-swatch" alt="" src={swatches.images[f.id]} />
                : <SurfaceImage className="fl-swatch" id={selectedProduct && artwork && shape==="product" ? selectedProduct.item_code.slice(1) : ""} code={sampleNumber(f.id)} />}
              <span title={f.hex}><strong>{local(f.name)}</strong><small>{local(status(f.id))}</small></span>
              {f.id === selectedCode && <Check size={15} aria-hidden="true" />}
            </button>)}
        </div>
        <div className="fl-profiles">
          <div className="fl-pack-actions">
            <button type="button" onClick={() => document.getElementById("lab-import")?.click()}>{label("Import","匯入","导入")}</button>
            <button type="button" onClick={exportSet}>{local("Export 10")}</button>
          </div>
          <input id="lab-import" hidden type="file" aria-label={localText("Open review profiles", "開啟待覆核配方", "开启待覆核配方")} accept=".json" onChange={async event => {
            const file = event.currentTarget.files?.[0];
            if (!file) return;
            event.currentTarget.value = "";
            const serial = ++importSerial.current;
            setReviewPack({});
            setPackName("");
            setPackError("");
            try {
              const text = file.size <= 100000 ? await file.text() : null;
              if (serial !== importSerial.current) return;
              setReviewPack(readSet(text, defaults, true));
              setPackName(file.name);
            } catch {
              if (serial === importSerial.current) setPackError("Choose a valid set of ten WINC profiles under 100 KB.");
            }
          }} />
          {packError && <p role="alert">{uiLanguage==="en"?packError:label("","無法匯入，請選擇有效的十款材質配方。","无法汇入，请选择有效的十款材质配方。")}</p>}
          {imported && <><p role="status" title={packName}>{packName} · {applied}{localText("/10 applied", "/10 已套用", "/10 已套用")}</p>
            <div className="fl-pack-actions">
              <button type="button" title={local(selected.name)} onClick={() => dispatch({ type: "edit", update: current => ({
                ...current, assignment: applyCustom(current.assignment, imported.recipe), toneStandard: imported.standardTone,
              }) })}>{label("Apply one","套用此款","应用此款")}</button>
              <button type="button" className="fl-primary" disabled={applied === 10} onClick={() => applySet()}>{label("Apply all","全部套用","全部应用")}</button>
            </div></>}
          {backup && <button type="button" className="fl-revert" onClick={() => applySet(true)}>{label("Restore previous set","還原上一套","还原上一套")}</button>}
        </div>
      </aside>
      <section aria-label={localText("A/B comparison", "並排比較", "并排比较")} className="fl-stage">
        <div className="fl-stage-bar">
        <div className="fl-toolbar">
          <label className="fl-choice"><Sun size={15} aria-hidden="true"/><span className="sr-only">{label("Lighting","燈光","灯光")}</span>
            <select aria-label={label("Lighting","燈光","灯光")} className={FIELD_CLASS} value={lighting} onChange={(e) => setLighting(e.target.value as Light)}>
              <option value="balanced">{label("Neutral studio","中性燈光","中性灯光")}</option><option value="studio">{label("Classic studio","經典燈光","经典灯光")}</option><option value="direction">{label("Studio + directional light","攝影棚及定向光","摄影棚及定向光")}</option><option value="inspection">{label("Directional inspection","定向光檢查","定向光检查")}</option>
            </select>
          </label>
          <label className="fl-choice"><Box size={15} aria-hidden="true"/><span className="sr-only">{local("Preview geometry")}</span>
            <select aria-label={local("Preview geometry")} className={FIELD_CLASS} value={shape}
              onChange={(event) => setShape(event.target.value as PreviewGeometry)}>
              {Object.entries(PREVIEW_GEOMETRIES).map(([key, label]) => <option key={key} value={key}>{local(label)}</option>)}
            </select>
          </label>
          {shape === "coupon" && <label className="text-sm">{local("Coupon width")}
            <select aria-label={local("Coupon width")} className={FIELD_CLASS} value={couponSize} onChange={(event) => setCouponSize(Number(event.target.value))}>
              {[15, 30, 60].map((mm) => <option key={mm} value={mm}>{mm} {label("mm","毫米","毫米")}</option>)}
            </select>
          </label>}
          {shape === "cylinder" && <label className="text-sm">{local("Cylinder diameter")}
            <select aria-label={local("Cylinder diameter")} className={FIELD_CLASS} value={cylinderDiameter} onChange={(event) => setCylinderDiameter(Number(event.target.value))}>
              {[15, 30, 60].map((mm) => <option key={mm} value={mm}>{mm} {label("mm","毫米","毫米")}</option>)}
            </select>
          </label>}
          {shape === "product" && <div className="grid min-w-[210px] gap-1">
            <label className="text-sm"><span className="sr-only">{local("Find artwork or product")}</span>
              <input aria-label={local("Find artwork or product")} className={FIELD_CLASS} value={productSearch} onChange={event => setProductSearch(event.target.value)} placeholder={label("Find artwork…","搜尋素材…","搜索素材…")} />
            </label>
            <label className="text-sm"><span className="sr-only">{local("Product model")}</span>
              <select aria-label={local("Product model")} className={FIELD_CLASS} value={selectedProduct?.id ?? ""} onChange={event => setSelectedProductId(event.target.value)}>
                <option value="">{label("Default artwork","預設素材","默认素材")}</option>
                {matchingProducts.map(item => <option key={item.id} value={item.id}>{item.id.startsWith("display:") ? item.item_code+" · "+(uiLanguage==="en" ? item.name.split(" · ")[0] : item.name.split(" · ")[0].split(" ")[0].replace(/[鈕環繩飾屬標誌連]/g, c=>uiLanguage==="zh-Hans"?"钮环绳饰属标志连"["鈕環繩飾屬標誌連".indexOf(c)]:c)) : item.name+" · "+item.item_code}</option>)}
              </select>
            </label>
            {productCatalog.hasNextPage && <button type="button" className={FIELD_CLASS} disabled={productCatalog.isFetchingNextPage} onClick={() => void productCatalog.fetchNextPage()}>
              {productCatalog.isFetchingNextPage ? localText("Loading products…", "正在載入產品…", "正在载入产品…") : localText("Load next 250 products", "再載入二百五十款產品", "再载入二百五十款产品")}
            </button>}
            {selectedProduct && !artwork && <p className="text-xs text-muted-foreground" data-testid="product-scale-status">{selectedProduct.model_scale_status === "confirmed" && selectedProduct.model_scale_factor ? localText("Confirmed scale", "已確認比例", "已确认比例") : localText("Scale not confirmed", "尚未確認比例", "尚未确认比例")} {localText("· preview uses the stored physical-size transform only after confirmation.", "· 確認實際尺寸後，預覽才會套用已儲存的比例。", "· 确认实际尺寸后，预览才会套用已储存的比例。")}</p>}
            {!productCatalog.isLoading && !matchingProducts.length && <p className="text-xs text-muted-foreground">{uiLanguage!=="en" ? label("","沒有符合的產品，請更改搜尋條件。","没有符合的产品，请更改搜索条件。") : productCatalog.hasNextPage ? "No loaded products match this search yet. Load the next page to search further." : "No public products with stored models match this search."}</p>}
            {selectedProduct && product.error && <p className="text-xs text-amber-300" role="status">{label(product.error, "模型載入失敗，請檢查存取權限及檔案完整性。", "模型加载失败，请检查访问权限及文件完整性。")}</p>}
            {selectedProduct && product.sample && <p className="text-xs text-muted-foreground" data-testid="calibration-product-loaded">{artwork ? local("Preview") : local("Extent")} · {product.sample.sizeMm.toFixed(2)} {label("mm","毫米","毫米")}</p>}
          </div>}
        </div>
        {shape==="product" && artwork && <label className="fl-smooth">{local("Surface smoothing")}
          <select aria-label={local("Surface smoothing")} value={recipe.smoothingAngle ?? originalAngle} onChange={e=>setParameter("smoothingAngle",Number(e.target.value))}>
            {[0,10,15,20,25,30,35,40,45].map(n=><option key={n} value={n}>{n?n+"°":local("Off")}</option>)}
          </select>
        </label>}
        <details className="fl-setup">
          <summary><SlidersHorizontal size={14} aria-hidden="true"/> {local("Light & camera")} <ChevronDown size={14} aria-hidden="true"/></summary>
          <div className="fl-settings">
          <NumberControl label={localText("Environment reflection strength", "環境反射強度", "环境反射强度")} value={environmentStrength} min={0} max={2} step={0.05} onValue={setEnvironmentStrength} />
          <NumberControl label={localText("Exposure", "曝光", "曝光")} value={exposure} min={0.25} max={2} step={0.01} onValue={setExposure} />
          <NumberControl label={localText("Orbit yaw", "水平旋轉", "水平旋转")} value={yaw} min={-180} max={180} step={1} onValue={(value) => setCamera(cameraFromAngles(camera, value, pitch))} />
          <NumberControl label={localText("Orbit pitch", "俯仰角度", "俯仰角度")} value={pitch} min={-88} max={88} step={1} onValue={(value) => setCamera(cameraFromAngles(camera, yaw, value))} />
          <button type="button" data-testid="reset-inspection-conditions" onClick={resetInspectionConditions}>{label("Reset match conditions","重設比較條件","重置比较条件")}</button>
          </div>
        {(lighting === "direction" || lighting === "inspection") && <div className="grid grid-cols-2 gap-3"><NumberControl label="Inspection light azimuth (°)" value={lightAngle} min={0} max={360} step={1} onValue={setLightAngle}/><NumberControl label="Inspection light elevation (°)" value={lightElevation} min={0} max={90} step={1} onValue={setLightElevation}/><NumberControl label="Inspection light intensity (350 = 1)" value={lightIntensity} min={0} max={1000} step={5} onValue={setLightIntensity}/></div>}
          {lighting === "inspection" && <p className="text-xs text-muted-foreground">{localText("A shared neutral reflection floor keeps curved metallic samples visible while the adjustable light inspects brushing and highlight direction. Compare the appearance with the owner-selected online finish image.", "中性反射底光可讓曲面金屬保持清晰。", "中性反射底光可让曲面金属保持清晰。")}</p>}
        {lighting === "balanced" && <p className="text-xs text-muted-foreground">{localText("Common neutral reflection environment for comparing the ten owner-selected online appearance targets. It stays identical across recipes; lighting and exposure are not per-finish corrections.", "用同一中性光源比較十款定稿。", "用同一中性光源比较十款定稿。")}</p>}
        <p className="text-xs text-muted-foreground" data-testid="shared-inspection-state">{localText("A/B views share camera, geometry, lighting, environment reflection strength and exposure. Preview environment strength is separate from the finish recipe. Reset match conditions restores the shared neutral studio, environment strength and default exposure.", "兩個視圖共用鏡頭、模型、光線、反射強度及曝光。", "两个视图共用镜头、模型、光线、反射强度及曝光。")}</p>
        <p className="text-xs text-muted-foreground" data-testid="camera-navigation-help">{localText("Drag to orbit · right-drag or two-finger drag to pan · scroll or pinch to zoom. Pan in Macro to inspect off-centre surface detail.", "拖動旋轉，按右鍵拖動或用雙指平移，滾動或捏合縮放。", "拖动旋转，按右键拖动或用双指平移，滚动或捏合缩放。")}</p>
        </details>
        </div>
        {shape==="product" && artworks.length > 0 && <div ref={film} className="fl-film" aria-label={localText("Artwork previews", "素材預覽", "素材预览")}>
          {matchingProducts.filter(item=>item.id.startsWith("display:")).map(item=>
            <button key={item.id} type="button" aria-pressed={item.id===selectedProduct?.id}
              aria-label={uiLanguage==="en"?item.name:item.item_code} title={uiLanguage==="en"?item.name:item.item_code} onClick={()=>setSelectedProductId(item.id)}>
              <SurfaceImage id={item.item_code.slice(1)} code={previewNumber} />
              {item.item_code}
            </button>)}
        </div>}
        <div className="fl-presets" role="group" aria-label={localText("Designer lighting", "設計燈光", "设计灯光")}>
          <Sun size={15}/>
          <button aria-pressed={lighting==="balanced"} onClick={resetInspectionConditions}>{local("Neutral")}</button>
          <button aria-pressed={lighting==="direction" && lightAngle===45} onClick={() => preset("direction", 45, 68, 180, 0.88)}>{local("Softbox")}</button>
          <button aria-pressed={lighting==="inspection" && lightAngle===165} onClick={() => preset("inspection", 165, 19, 560, 0.8)}>{local("Raking light")}</button>
          <button aria-pressed={lighting==="direction" && lightAngle===320} onClick={() => preset("direction", 320, 42, 290, 1)}>{local("Edge light")}</button>
        </div>
        <div className="fl-view-actions">
          <button type="button" aria-pressed={reviewing} onClick={() => {
            if (!reference) loadCuratedReference();
            setWipe(false);
            setCompare(!reviewing);
            setShowReference(!reviewing);
            setThreeUp(!reviewing);
          }}>{local("Three views")}</button>
          {reference && <button type="button" aria-pressed={showReference} onClick={()=>{setThreeUp(false);setShowReference(!showReference)}}>
            <Images size={15} /> {local("Reference")}
          </button>}
          {original && <button type="button" data-testid="lab-wipe" aria-pressed={splitView} onClick={() => {
            setThreeUp(false); setCompare(!splitView); setWipe(!splitView);
          }}>{splitView ? local("Exit split") : local("Compare with G")}</button>}
          <button type="button" aria-pressed={compare && !splitView && !reviewing} onClick={() => { setThreeUp(false); setWipe(false); setCompare(reviewing || !compare || splitView); }}><SplitSquareHorizontal size={15} aria-hidden="true"/>{compare && !splitView && !reviewing ? local("Exit A/B") : local("Compare A/B")}</button>
          <button type="button" data-testid="focus-preview-toggle" aria-pressed={focusPreview} onClick={toggleFocusPreview}><Focus size={15} aria-hidden="true"/> {label("Focus preview","專注預覽","专注预览")}</button>
          <button type="button" onClick={resetCamera}>{label("Reset camera","重設視角","重置视角")}</button>
          <button type="button" onClick={() => setCamera(cameraFromAngles(camera, 0, 0))}>{label("Front view","正面","正面")}</button>
        </div>
        <div className={`fl-display-grid ${reviewing ? "fl-triple" : ""} ${reference && showReference ? "fl-has-reference" : ""}`} data-testid="calibration-display-grid">
          <div className={`fl-views ${splitView ? "fl-wipe" : compare ? "fl-compare" : ""}`}>
            {compare && <div className="fl-view" style={splitView ? { clipPath: `inset(0 ${100-divider}% 0 0)` } : undefined}>
              <label className="block text-sm">{reviewing ? previousTitle : local("View A")}
                <select aria-label={local("View A")} className={FIELD_CLASS} value={effectiveRendererA}
                  disabled={viewARenderers.length === 1}
                  onChange={(e) => setRendererA(e.target.value as Renderer)}>
                  {viewARenderers.map(renderer => <option key={renderer} value={renderer}>{local(RENDERER_LABELS[renderer])}</option>)}
                </select>
              </label>
              <CalibrationViewport {...viewportProps} side="A" renderer={splitView || reviewing ? "shared" : effectiveRendererA} recipe={reviewing && previous ? previous : splitView && original ? original : assignmentA.recipe} />
            </div>}
            <div className="fl-view">
              <label className="block text-sm">{reviewing ? local("Current") : local("View B")}
                <select aria-label={local("View B")} className={FIELD_CLASS} value={effectiveRenderer(rendererB)}
                  onChange={(e) => setRendererB(e.target.value as Renderer)}>{options}</select>
              </label>
              <CalibrationViewport {...viewportProps} swatches={{...swatches, active:selectedCode}} side="B" renderer={splitView || reviewing ? "shared" : effectiveRenderer(rendererB)} recipe={recipe} />
            </div>
            {splitView && <div className="fl-divider">
              <span>{local("Approved G")}</span><span>{local("Current")}</span>
              <i style={{ left: divider + "%" }} />
              <input type="range" aria-label={localText("Compare original and current", "比較原版及目前效果", "比较原版及目前效果")} min={0} max={100} value={divider} onChange={e => setDivider(e.target.valueAsNumber)} />
            </div>}
          </div>
          {reference && showReference && <aside className="fl-reference-pane" data-testid="calibration-reference-pane">
            <div className="flex items-start justify-between gap-2">
              <div><h3 className="text-sm font-semibold">{local("Reference image")}</h3><p className="text-xs text-muted-foreground">{local(reference.label)}</p></div>
              <button type="button" aria-label={localText("Remove reference image", "移除參考圖", "移除参考图")} onClick={() => {setThreeUp(false);removeReference()}}>{label("Remove","移除","移除")}</button>
            </div>
            <div className="fl-reference-image-wrap">
              {referenceImageFailed ? <label role="alert">{localText("Reference unavailable. Choose a local image.", "無法載入參考圖，請選擇本機圖片。", "无法载入参考图，请选择本机图片。")}
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file)handleLocalReference(file)}}/>
              </label>
                : <img src={reference.imageUrl} alt={local(reference.label)+" · "+label("third-party digital appearance reference","第三方外觀參考","第三方外观参考")} onError={() => setReferenceImageFailed(true)} />}
            </div>
            <span className="fl-reference-disclaimer">
              {uiLanguage!=="en" ? label("","參考圖片只供外觀比較，並非實物樣板。","参考图片仅供外观比较，并非实物样板。") : isOwnerSelectedReference
                ? "Owner-selected digital appearance target · source image credited to its publisher · not a WINC physical sample"
                : reference.kind === "online"
                  ? "Supplementary digital comparator · source image credited to its publisher · not the selected target or a WINC physical sample"
                  : "User-provided image for visual comparison · source and usage rights are not verified · not a WINC physical sample"}
            </span>
            {reference.sourceUrl && <a className="text-xs underline" href={reference.sourceUrl} target="_blank" rel="noopener noreferrer">{localText("Open cited source page", "開啟圖片來源", "开启图片来源")}</a>}
          </aside>}
        </div>
        <div className="fl-actions">
          <button type="button" onClick={saveBaseline}>{baseline ? local("Overwrite A baseline") : local("Save A baseline")}</button>
          <button type="button" disabled={!baseline} onClick={restoreBaseline}>{label("Restore A","還原基準","还原基准")}</button>
          <button type="button" disabled={!baseline} onClick={clearBaseline}>{label("Clear baseline","清除基準","清除基准")}</button>
          <button type="button" aria-pressed={!!beforeMacro} onClick={toggleMacro}><ZoomIn size={15} aria-hidden="true"/>{beforeMacro ? local("Exit Macro") : local("Macro 8×")}</button>
        </div>
        <details className="fl-drawer">
          <summary><Images size={16} aria-hidden="true"/> {local("Reference images")} <span>{local("Upload, link or choose a saved image")}</span><ChevronDown size={15} aria-hidden="true"/></summary>
        <section className="fl-reference-tools" aria-label={localText("Reference image tools", "參考圖工具", "参考图工具")}>
          <div className="fl-reference-heading"><div><h3 className="text-sm font-semibold">{local("Reference comparison")}</h3><p className="text-xs text-muted-foreground">{localText("Compare the preview with the image currently shown. The source note below follows that image.", "比較目前預覽和參考圖。下方會顯示圖片來源。", "比较目前预览和参考图。下方会显示图片来源。")}</p></div>
            {curatedReference && <div className="flex flex-wrap items-center gap-2">{displayedReferenceSource && <a className="text-xs underline" href={displayedReferenceSource.sourceUrl} target="_blank" rel="noopener noreferrer" data-testid="curated-reference-link">{local(displayedReferenceSource.label)}</a>}<button type="button" onClick={loadCuratedReference} data-testid="load-curated-reference">{localText("Load primary image", "載入主要圖片", "载入主要图片")}</button>{activeReferenceSource && <button type="button" onClick={() => updateReferenceSource(activeReferenceSource.sourceUrl)}>{localText("Use as source page", "設為來源頁面", "设为来源页面")}</button>}</div>}
          </div>
          <p className="text-xs text-muted-foreground" data-testid="active-reference-context">
            {uiLanguage!=="en" ? label("","請核對參考圖的來源及用途。","请核对参考图的来源及用途。") : activeReferenceSource?.relationship ?? (reference
              ? "This image was entered or uploaded separately from the curated targets. Check its source and suitability before using it to tune a WINC recipe."
              : "Load a curated or supplemental image to compare it with the current preview.")}
          </p>
          {alternateReferences.map((alternate, index) => <div key={`${alternate.finishId}-${alternate.imageUrl}`} className="flex flex-wrap items-center gap-2 rounded border border-border/60 px-2 py-1.5" data-testid="alternate-reference-option">
            <a className="text-xs underline" href={alternate.sourceUrl} target="_blank" rel="noopener noreferrer">{local(alternate.label)}</a>
            <span className="min-w-0 flex-1 text-xs text-muted-foreground">{label(alternate.relationship,"第三方參考圖，點選名稱查看原始來源。","第三方参考图，点击名称查看原始来源。")}</span>
            <button type="button" onClick={() => loadReferenceSource(alternate)} data-testid={`load-alternate-reference-${index}`}>{localText("Load alternate image", "載入其他圖片", "载入其他图片")}</button>
          </div>)}
          <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto]" data-testid="saved-reference-library">
            <label>{localText("Saved references · this browser", "本機已儲存的參考圖", "本机已储存的参考图")}
              <select aria-label={localText("Saved reference", "已儲存參考圖", "已储存参考图")} className={FIELD_CLASS} value={selectedSavedReferenceId} onChange={event => loadSavedReference(event.target.value)}>
                <option value="">{localText("Choose a saved reference", "選擇參考圖", "选择参考图")}</option>
                {savedReferences.map(item => <option key={item.id} value={item.id}>{item.finishId} · {local(item.label)}</option>)}
              </select>
            </label>
            <div className="flex flex-wrap items-end gap-2">
              <button type="button" onClick={saveCurrentReference} disabled={!reference} data-testid="save-reference-local">{localText("Save to this browser", "儲存至此瀏覽器", "储存至此浏览器")}</button>
              <button type="button" onClick={removeSavedReference} disabled={!selectedSavedReferenceId} data-testid="remove-reference-local">{localText("Remove saved item", "移除已儲存項目", "移除已储存项目")}</button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{localText("Uploaded files are stored locally in this browser only and are not uploaded. Online references save their HTTPS image and source links; the original website continues hosting the image.", "本機圖片只會儲存在此瀏覽器。網上圖片只儲存連結。", "本机图片只会储存在此浏览器。网上图片只储存连结。")}</p>
          {referenceStoreError && <p role="alert" className="text-xs text-amber-300">{uiLanguage==="en"?referenceStoreError:label("","無法存取本機圖片，請檢查瀏覽器儲存空間。","无法存取本机图片，请检查浏览器储存空间。")}</p>}
          <div className="grid grid-cols-2 gap-2">
            <label>{localText("Upload an authorized reference image", "選擇已獲授權的參考圖", "选择已获授权的参考图")}<input aria-label={localText("Upload reference image", "上載參考圖", "上载参考图")} type="file" accept="image/png,image/jpeg,image/webp" className="block w-full text-xs" onChange={(e) => { const file = e.target.files?.[0]; if (file) handleLocalReference(file); }} /></label>
            <label>{localText("Reference label", "參考圖名稱", "参考图名称")}<input aria-label={localText("Reference label", "參考圖名稱", "参考图名称")} className={FIELD_CLASS} value={local(referenceLabel)} onChange={e => updateReferenceLabel(e.target.value)} placeholder={localText("Supplier, finish, date", "供應商、表面處理、日期", "供应商、表面处理、日期")} /></label>
            <label>{localText("Direct image URL (HTTPS)", "圖片安全網址", "图片安全网址")}<input aria-label={localText("Direct reference image URL", "圖片網址", "图片网址")} className={FIELD_CLASS} value={referenceImageUrl} onChange={e => setReferenceImageUrl(e.target.value)} placeholder={localText("https://…/sample.jpg", "輸入圖片網址", "输入图片网址")} /></label>
            <label>{localText("Source page URL (HTTPS)", "來源頁面安全網址", "来源页面安全网址")}<input aria-label={localText("Reference source page URL", "來源頁面網址", "来源页面网址")} className={FIELD_CLASS} value={referenceSourceUrl} onChange={e => updateReferenceSource(e.target.value)} placeholder={localText("https://manufacturer.example/finish", "輸入來源網址", "输入来源网址")} /></label>
          </div>
          <div className="fl-reference-actions"><button type="button" onClick={useOnlineReference}>{localText("Compare online image", "比較網上圖片", "比较网上图片")}</button>{referenceError && <span role="alert" className="text-xs">{uiLanguage==="en"?referenceError:label("","請檢查圖片格式、網址及來源頁面。","请检查图片格式、网址及来源页面。")}</span>}</div>
          {reference?.kind === "online" && <p className="text-xs text-muted-foreground">{localText("Online image content remains hosted by its source. Use images you are authorized to reference and keep the source URL attached.", "圖片仍由原網站提供，請先確認使用權限。", "图片仍由原网站提供，请先确认使用权限。")}</p>}
        </section>
        </details>
        <details className="fl-drawer">
          <summary>{local("Recipe & preview details")} <ChevronDown size={15} aria-hidden="true"/></summary>
      <p className="mt-1 text-sm text-muted-foreground">{uiLanguage==="en" ? <>{selectedWinc ? "WINC colour reference" : "Chart colour reference"} {selected.hex} (sRGB) · {recipe.conductorF0 ? `Conductor F0 [${recipe.conductorF0.join(", ")}] (linear RGB)` : "Dielectric material"} · {recipe.conductorF0 ? `WINC R/A/Ring/Grv/Age applied · metal F0 kept separate from HEX${selectedWinc && recipe.tone !== 0 ? ` · Lab tone ${recipe.tone.toFixed(2)}` : ""}${selectedWinc && recipe.baseColour.toUpperCase() !== "#FFFFFF" ? ` · Lab reflectance tint ${recipe.baseColour}` : ""}` : "Dielectric material inputs applied"} · {selectedWinc ? "browser profile autosaves" : `online visual-match review ${representative ? "pending" : "not yet calibrated"}`}</> : <>{label("","參考色","参考色")} {selected.hex} · {recipe.conductorF0 ? label("","金屬反射率","金属反射率")+" "+recipe.conductorF0.join(" / ") : label("","非金屬","非金属")} · {label("","色調","色调")} {recipe.tone} · {label("","反光色","反光色")} {recipe.baseColour}</>}</p>
      {selectedWinc && <p className="mt-1 text-xs text-muted-foreground" data-testid="winc-recipe-values">{localText("WINC values · R", "定稿參數 · 粗糙度", "定稿参数 · 粗糙度")} {selectedWinc.roughness.toFixed(2)} {localText("· A", "· 各向異性", "· 各向异性")} {selectedWinc.anisotropy.toFixed(2)} {localText("· Ring", "· 紋路角度", "· 纹路角度")} {selectedWinc.ringDegrees}{localText("° · Grv", "° · 紋深", "° · 纹深")} {selectedWinc.grooveStrength.toFixed(2)} {localText("· Age", "· 仿舊程度", "· 仿旧程度")} {selectedWinc.age.toFixed(2)}{localText(". Ring remains unchanged and sets the linear brush direction. Select Radial lines in the Lab controls for center-out brushing on products and planar previews. Grv is normalized to 0–0.1 mm peak-to-valley depth; Age controls procedural patina coverage.", "。角度控制直紋方向，選擇放射紋可由中心向外拉絲。紋深對應零至零點一毫米，仿舊程度控制氧化覆蓋率。", "。角度控制直纹方向，选择放射纹可由中心向外拉丝。纹深对应零至零点一毫米，仿旧程度控制氧化覆盖率。")}</p>}
        <p className="text-sm text-muted-foreground">
          {uiLanguage!=="en" ? label("","紋理及氧化效果按模型表面方向計算。確認產品實際尺寸後再比較紋理間距。","纹理及氧化效果按模型表面方向计算。确认产品实际尺寸后再比较纹理间距。") : shape === "disc" || shape === "plate" ? "Planar front supports mapped brushing, grain and oxidation. Bevel, sides and rear use product-local triplanar grain and oxidation; directional brushing applies to the front only."
            : shape === "coupon" ? "Original planar regression coupon with physical millimetre mapping."
              : shape === "cylinder" ? "Engineering cylinder: axial linear brushing with whole-period seam continuity. This fixture validates the axial mapping only; it does not apply WINC Ring direction to arbitrary curved products. Product-local triplanar grain and oxidation are active; edge patina follows the cylinder ends only."
                : shape === "sphere" ? "Product-local triplanar grain, oxidation and linear brushing are active. Brush direction is projected from the product-local XY frame onto the surface; concentric and radial brushing and edge-only patina are unavailable. Anisotropy fades where that direction aligns with the surface normal."
                  : "Confirmed-scale product geometry uses product-local triplanar grain, oxidation and linear brushing. Brush direction projects from the product-local XY frame onto the surface; concentric and radial brushing and edge-only patina are unavailable. Anisotropy fades where the direction aligns with the surface normal."}

        </p>
        {!selectedWinc && !representative && <p className="border border-amber-700/30 bg-amber-50/40 p-2 text-xs text-amber-950" data-testid="uncalibrated-recipe-notice">{localText("Uncalibrated digital starting point. The chart swatch is a colour reference, not metallic F0 or a measured physical reflectance. Editing remains custom and does not activate this CYC code as a preset.", "尚未校準。色板只供顏色參考，不能代表金屬反光。", "尚未校准。色板只供颜色参考，不能代表金属反光。")}</p>}
        {limitations.length > 0 && <p className="text-xs text-muted-foreground" data-testid="calibration-limitations">{uiLanguage==="en" ? limitations.join(" · ") : label("","部分效果受模型形狀或比例限制。","部分效果受模型形状或比例限制。")}</p>}
        </details>
      </section>
      <section aria-label={localText("Material controls", "材質控制", "材质控制")} className="fl-inspector">
        <div className="fl-actions">
          <h2>{label("Adjustments","調校","调整")}</h2>
          <button type="button" aria-label={localText("Undo", "復原", "复原")} title={localText("Undo", "復原", "复原")} disabled={!history.past.length} onClick={() => dispatch({ type: "undo" })}><Undo2 size={15}/></button>
          <button type="button" aria-label={localText("Redo", "重做", "重做")} title={localText("Redo", "重做", "重做")} disabled={!history.future.length} onClick={() => dispatch({ type: "redo" })}><Redo2 size={15}/></button>
          {selectedWinc && <button type="button" title={localText("Use the approved G profile", "使用已定稿配方", "使用已定稿配方")} onClick={()=>{
            const next=approvedRecipe(selectedWinc.id);
            dispatch({type:"edit",update:current=>({...current,assignment:applyCustom(current.assignment,next),toneStandard:next.tone})});
          }}>{label("Load G","載入定稿","载入定稿")}</button>}
          <button type="button" title={localText("Restore WINC starting values", "還原原始數值", "还原原始数值")} onClick={resetRecipe}>{label("Reset recipe","重設配方","重置配方")}</button>
        </div>
        <div className="fl-control-mode" role="group" aria-label={localText("Material control level", "材質調校模式", "材质调校模式")}>
          <button type="button" aria-pressed={controlMode === "design"} onClick={() => setControlMode("design")}>{label("Design","設計","设计")}</button>
          <button type="button" aria-pressed={controlMode === "advanced"} onClick={() => setControlMode("advanced")}>{label("Advanced","進階","高级")}</button>
        </div>
        {controlMode === "design" ? <div key={selectedCode} className="fl-design" data-testid="design-controls">
          <section>
            <h3>{local("Light & reflection")}</h3>
            {designControl("tone", "Brightness")}
            {designControl("roughness", "Roughness")}
            {shape === "product" && <NumberControl label={label("Recess shadow","凹位陰影","凹位阴影")} min={0} max={1} step={0.01}
              value={recipe.recessShadow ?? 0} onValue={(value, transaction) => setParameter("recessShadow", value, transaction)} />}
            {designControl("anisotropy", radial ? local("Radial reflection") : local("Directional reflection"))}
            {(recipe.pearlAmount ?? 0) > 0 && designControl("pearlAmount", "Pearl intensity")}
          </section>
          {supportsCalibrationParameter("oxideCoverage", mapping) && <section className={(original?.oxideCoverage ?? 0) > 0 ? "" : "order-last"}>
            <h3>{label("Patina","氧化效果","氧化效果")}</h3>
            {designControl("oxideCoverage", "Oxidation")}
            {designControl("patinaSpread", "Patch spread")}
            {controlRecipe.oxideCoverage > 0 && shape === "product" && <>
              <NumberControl label={label("Recess oxidation","凹位氧化","凹位氧化")} min={0} max={1} step={0.01} value={recipe.recessOxidation ?? 0}
                onValue={(value, transaction) => setParameter("recessOxidation", value, transaction)} />
              <NumberControl label={label("Edge wear","邊緣磨損","边缘磨损")} min={0} max={1} step={0.01} value={recipe.ridgeWear ?? 0}
                onValue={(value, transaction) => setParameter("ridgeWear", value, transaction)} />
            </>}
            {controlRecipe.oxideCoverage > 0 && <CalibrationColourControl label={label("Oxide colour","氧化顏色","氧化颜色")} inputLabel={label("Oxide colour","氧化顏色","氧化颜色")} value={recipe.secondaryColour} onChange={value => setParameter("secondaryColour", value)} />}
          </section>}
          <section>
            <h3>{radial ? local("Radial brushing") : controlRecipe.brushMode === "linear" ? local("Linear brushing") : local("Texture")}</h3>
          {controlRecipe.oxideCoverage > 0 && (mapping === "planar" || mapping === "radial" || mapping === "cylinder") && <label className="block text-sm">{localText("Oxidation look", "氧化外觀", "氧化外观")}
            <select aria-label={localText("Oxidation look", "氧化外觀", "氧化外观")} className={FIELD_CLASS} value={calibrationOxidationLookFor(recipe)} onChange={event => setOxidationLook(event.target.value as CalibrationOxidationLook)}>
              {calibrationOxidationLookFor(recipe) === "custom" && <option value="custom" disabled>{label("Custom settings","自訂設定","自定义设置")}</option>}
              {CALIBRATION_OXIDATION_LOOKS.map(look => <option key={look.id} value={look.id}>{local(look.label)}</option>)}
            </select>
            <span className="mt-1 block text-xs text-muted-foreground">{localText("Connected patina is experimental. Adjust patterns in Advanced.", "連續斑駁屬試驗功能，可於進階設定調整。", "连续斑驳属试验功能，可于进阶设定调整。")}</span>
          </label>}
          {(mapping === "planar" || mapping === "radial" || mapping === "cylinder" || mapping === "volume") && <label className="block text-sm">{local("Brushing")}
            <select aria-label={local("Brushing")} className={FIELD_CLASS} value={controlRecipe.brushMode} onChange={(e) => setParameter("brushMode", e.target.value as MaterialRecipe["brushMode"])}>
              <option value="off">{label("Off","關閉","关闭")}</option><option value="linear">{label("Linear","直紋","直纹")}</option>{mapping==="volume" && <option value="radial">{label("Radial lines","放射紋","放射纹")}</option>}{(mapping === "planar" || mapping === "radial") && <><option value="circular">{label("Concentric circular","同心圓紋","同心圆纹")}</option><option value="radial">{label("Radial lines","放射紋","放射纹")}</option></>}
            </select>
          </label>}
          {unsupportedStoredPlanarBrush && <p className="text-xs text-muted-foreground">{localText("This brush mode is inactive on the current geometry.", "此模型不支援目前的拉絲模式。", "此模型不支援目前的拉丝模式。")}</p>}

            {designControl("grooveDepth", "Depth (mm)")}
            {designControl("groovePitch", "Spacing (mm)")}
            {designControl("grainStrength", "Grain")}
            {designControl("microRoughness", "Micro roughness")}
          </section>
          <section>
            <h3>{label("Colour","顏色","颜色")}</h3>
            <details><summary>{label("Quick tones","快速色調","快速色调")}</summary>
          <div className="space-y-1" role="group" aria-label={localText("Quick tone options", "快速色調選項", "快速色调选项")} data-testid="quick-tone-options">
            <div className="flex items-center justify-between text-sm"><span>{label("Brightness tone","亮度","亮度")}</span><span aria-live="polite">{recipe.tone.toFixed(2)}</span></div>
            <div className="grid grid-cols-3 gap-1.5">
              {([
                ["lighter", "Slightly lighter tone", toneChoices.lighter],
                ["standard", "Standard tone", toneChoices.standard],
                ["darker", "Slightly darker tone", toneChoices.darker],
              ] as const).map(([key, label, tone]) => <button key={key} type="button" aria-label={local(label)} aria-pressed={recipe.tone === tone} title={`${local(label)} · ${calibrationTonePreviewHex(recipe.baseColour, recipe.conductorF0, tone)}`} className="flex min-w-0 items-center justify-center gap-1.5 rounded border border-input px-1.5 py-1.5 text-xs aria-pressed:border-primary" onClick={() => setParameter("tone", tone)}>
                <span aria-hidden="true" className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/20" style={{ backgroundColor: calibrationTonePreviewHex(recipe.baseColour, recipe.conductorF0, tone) }} />
                <span>{key === "standard" ? local("Standard") : key === "lighter" ? local("Lighter") : local("Darker")}</span>
              </button>)}
            </div>
            <p className="text-xs text-muted-foreground">{local("Advanced tone edits set the standard for this finish.")}</p>
          </div>
            </details>
            <CalibrationColourControl label={recipe.conductorF0 ? local("Reflectance tint") : local("Base colour")} inputLabel={recipe.conductorF0 ? local("Reflectance tint") : local("Base colour")} value={recipe.baseColour} onChange={value => setParameter("baseColour", value)} />
          </section>
        </div> : <>
          <div className="grid grid-cols-2 gap-2">
            <CalibrationColourControl label={recipe.conductorF0 ? localText("F0 tint · changes metal reflectance", "反光色調", "反光色调") : local("Base colour")} inputLabel={recipe.conductorF0 ? local("Reflectance tint") : local("Base colour")} value={recipe.baseColour} onChange={value => setParameter("baseColour", value)} />
            {controlRecipe.oxideCoverage > 0 && <CalibrationColourControl label={label("Oxide colour","氧化顏色","氧化颜色")} inputLabel={label("Oxide colour","氧化顏色","氧化颜色")} value={recipe.secondaryColour} onChange={value => setParameter("secondaryColour", value)} />}
          </div>
          {mapping === "planar" || mapping === "radial" || mapping === "cylinder" ? <>
            <label className="block text-sm">{local("Brush mode")}
              <select aria-label={localText("Brush mode", "拉絲模式", "拉丝模式")} className={FIELD_CLASS} value={controlRecipe.brushMode} onChange={(e) => setParameter("brushMode", e.target.value as MaterialRecipe["brushMode"])}>
                <option value="off">{label("Off","關閉","关闭")}</option><option value="linear">{label("Linear","直紋","直纹")}</option>{(mapping === "planar" || mapping === "radial") && <><option value="circular">{label("Concentric circular","同心圓紋","同心圆纹")}</option><option value="radial">{label("Radial lines","放射紋","放射纹")}</option></>}
              </select>
            </label>
            {unsupportedStoredPlanarBrush && <p className="text-xs text-muted-foreground">{label("This geometry supports product-local linear brushing only. Its saved planar brush mode is preserved but rendered as off here.","此模型僅支援沿部件方向的直紋拉絲。","此模型仅支援沿部件方向的直纹拉丝。")}</p>}
          </> : <>
            <label className="block text-sm">{local("Brush mode")}
              <select aria-label={localText("Brush mode", "拉絲模式", "拉丝模式")} className={FIELD_CLASS} value={controlRecipe.brushMode} onChange={(e) => setParameter("brushMode", e.target.value as MaterialRecipe["brushMode"])}>
                <option value="off">{label("Off","關閉","关闭")}</option><option value="linear">{label("Linear","直紋","直纹")}</option><option value="radial">{label("Radial lines","放射紋","放射纹")}</option>
              </select>
            </label>
            <p className="text-xs text-muted-foreground">{label("Radial highlights follow the local surface and viewing angle. Use the origin controls to move the centre.","放射反光會隨表面及視角改變，調整起點可移動放射中心。","放射反光会随表面及视角改变，调整起点可移动放射中心。")}</p>
          </>}
          {controlRecipe.oxideCoverage > 0 && (mapping === "planar" || mapping === "radial" || mapping === "cylinder") && <label className="block text-sm">{local("Patina distribution")}
            <select aria-label={localText("Patina distribution", "斑駁分布", "斑驳分布")} className={FIELD_CLASS} value={recipe.patinaMask} onChange={(e) => setParameter("patinaMask", e.target.value as MaterialRecipe["patinaMask"])}>
              <option value="uniform">{label("Patch field","斑駁分布","斑驳分布")}</option><option value="edge">{label("Edge and patch field","邊緣及斑駁分布","边缘及斑驳分布")}</option>
            </select>
          </label>}
          {supportsCalibrationParameter("oxideCoverage", mapping) && controlRecipe.oxideCoverage > 0 && <label className="block text-sm">{local("Oxidation blend")}
            <select aria-label={localText("Oxidation blend", "氧化混合", "氧化混合")} className={FIELD_CLASS} value={recipe.patinaMode} onChange={(e) => setParameter("patinaMode", e.target.value as MaterialRecipe["patinaMode"])}>
              <option value="linearBlend">{label("Continuous blend","連續混合","连续混合")}</option><option value="softCoverage">{label("Patch coverage","斑駁覆蓋","斑驳覆盖")}</option>
            </select>
            <span className="mt-1 block text-xs text-muted-foreground">{label("Changes how the shared renderer blends oxidation across the surface.","調整表面氧化效果的混合方式。","调整表面氧化效果的混合方式。")}</span>
          </label>}
          {controlRecipe.oxideCoverage > 0 && mapping === "volume" && <p className="text-xs text-muted-foreground">{label("Curved surfaces use seamless patch oxidation; edge-only masks are not available here.","曲面採用連續斑駁效果，無法單獨指定邊緣。","曲面采用连续斑驳效果，无法单独指定边缘。")}</p>}
          {(["brushOrigin", "oxideOrigin"] as const).map((key) => {
            const show = key === "oxideOrigin" ? controlRecipe.oxideCoverage > 0
              : (mapping === "planar" || mapping === "radial" || mapping === "volume") && (controlRecipe.brushMode === "circular" || recipe.brushMode === "radial") && (recipe.grooveDepth > 0 || recipe.anisotropy > 0);
            if (!show) return null;
            return <div key={key} className="grid grid-cols-2 gap-2">
              {(["X", "Y"] as const).map((axis, index) => <NumberControl key={axis}
                label={uiLanguage==="en" ? `${key === "brushOrigin" ? "Brush" : "Oxide"} ${axis} (mm)` : (key==="brushOrigin"?label("","拉絲","拉丝"):"氧化")+(axis==="X"?"水平":"垂直")+"（毫米）"}
                min={-1000} max={1000} step={0.1} value={recipe[key][index]} onValue={(next, transaction) => {
                    const result = originComponent.safeParse(next);
                    if (!result.success) return;
                    const point: [number, number] = [...recipe[key]];
                    point[index] = result.data;
                    setParameter(key, point, transaction);
                  }} />)}
            </div>;
          })}
          {controlRecipe.brushMode === "linear" && controlRecipe.grooveDepth > 0 && <NumberControl
            label={label("Groove offset (mm)","凹槽偏移（毫米）","凹槽偏移（毫米）")} value={Math.round(grooveOffset * 1000) / 1000} min={-1000} max={1000} step={0.1}
            onValue={(value, transaction) => setParameter("brushOrigin", [acrossX * value, acrossY * value], transaction)} />}
          {shape === "product" && recipe.oxideCoverage > 0 && <details className="fl-group" open>
            <summary className="cursor-pointer text-sm font-semibold">{label("Product relief","產品凹凸","产品凹凸")}</summary>
            <div className="fl-group-body">
              <NumberControl label={label("Recess oxidation","凹位氧化","凹位氧化")} min={0} max={1} step={0.01} value={recipe.recessOxidation ?? 0}
                onValue={(value, transaction) => setParameter("recessOxidation", value, transaction)} />
              <NumberControl label={label("Raised edge wear","凸邊磨損","凸边磨损")} min={0} max={1} step={0.01} value={recipe.ridgeWear ?? 0}
                onValue={(value, transaction) => setParameter("ridgeWear", value, transaction)} />
              <p className="text-xs">{localText("Uses local surface height. Hidden undercuts and details smaller than the sampling grid may be missed.", "按局部表面高度計算。隱藏凹位及細小特徵可能無法呈現。", "按局部表面高度计算。隐藏凹位及细小特征可能无法呈现。")}</p>
            </div>
          </details>}
          {([ ["Colour and reflection", ["tone", "metalness", "roughness", "anisotropy", "ior"]], ["Surface brushing", ["brushAngle", "groovePitch", "grooveDepth"]], ["Microtexture", ["grainSize", "grainStrength", "microRoughness"]], ["Oxidation and ageing", ["oxideCoverage", "patinaSpread", "patinaDetail", "patinaMorphology", "patinaMorphologyScale", "patinaBoundarySoftness", "patinaBoundaryRoughness", "patinaMaterialBlend", "patinaRoughness", "patinaReflectanceRetention", "patinaPatchContribution", "patinaEdgeWidthMm", "patinaPatternStrength"]], ["Coating", ["clearcoat", "coatRoughness", "pearlAmount", "pearlIor", "pearlThickness"]], ["Procedural seed", ["seed"]] ] as [string, NumericParameter[]][]).map(([title, keys]) => {
            const active = NUMBER_KEYS.filter((key) => keys.includes(key) && supportsCalibrationParameter(key, mapping) && isParameterActive(key, controlRecipe));
            if (!active.length) return null;
            return <details key={title} open={title === "Colour and reflection"} className="fl-group"><summary className="cursor-pointer text-sm font-semibold">{local(title)}</summary><div className="fl-group-body">
            {active.map((key) => {
              const { label: parameterName, min, max, step } = MATERIAL_PARAMETERS[key];
              const isPatinaMorphologyScale = key === "patinaMorphologyScale";
              const isConnectedField = controlRecipe.patinaFieldModel === "connected";
              const morphologyFrequencyRange = MATERIAL_PARAMETERS.patinaMorphologyScale;
              const morphologyBandCenter = isConnectedField
                ? connectedPatinaBandCenterMm(controlRecipe.patinaSpread, controlRecipe.patinaMorphologyScale)
                : patinaMorphologyBandCenterMm(controlRecipe.patinaSpread, controlRecipe.patinaMorphologyScale);
              const morphologyBandCenterMin = isConnectedField
                ? connectedPatinaBandCenterMm(controlRecipe.patinaSpread, morphologyFrequencyRange.max)
                : patinaMorphologyBandCenterMm(controlRecipe.patinaSpread, morphologyFrequencyRange.max);
              const morphologyBandCenterMax = isConnectedField
                ? connectedPatinaBandCenterMm(controlRecipe.patinaSpread, morphologyFrequencyRange.min)
                : patinaMorphologyBandCenterMm(controlRecipe.patinaSpread, morphologyFrequencyRange.min);
              const controlLabel = selectedWinc && key === "brushAngle" ? "Ring direction (°)"
                : isPatinaMorphologyScale ? isConnectedField ? "Connected pattern wavelength (estimated mm)" : "Morphology band centre (estimated mm)" : parameterName;
              const controlValue = isPatinaMorphologyScale ? morphologyBandCenter
                : key === "patinaRoughness" ? recipe.patinaRoughness ?? recipe.roughness
                  : recipe[key] ?? ({ ior: 1.5, pearlAmount: 0, pearlIor: 1.3, pearlThickness: 250, patinaBoundarySoftness: 0.1, patinaMaterialBlend: 0.5, patinaReflectanceRetention: 0, patinaPatchContribution: 0.4, patinaEdgeWidthMm: Math.max(min, legacyPatinaEdgeWidthMm(sizeMm * 0.5)), patinaPatternStrength: 1 } as Partial<Record<NumericParameter, number>>)[key] ?? min;
              const controlMin = isPatinaMorphologyScale ? morphologyBandCenterMin : min;
              const controlMax = isPatinaMorphologyScale ? morphologyBandCenterMax : max;
              const controlStep = isPatinaMorphologyScale ? Math.max(0.001, (controlMax - controlMin) / 200) : step;
              return <div key={key}>
                <NumberControl label={local(controlLabel)} min={controlMin} max={controlMax} step={controlStep}
                value={controlValue} onValue={(value, transaction) => {
                  if (key === "patinaMorphologyScale") {
                    setParameter("patinaMorphologyScale", isConnectedField
                      ? connectedPatinaScaleForBandCenterMm(controlRecipe.patinaSpread, value, morphologyFrequencyRange.min, morphologyFrequencyRange.max)
                      : patinaMorphologyFrequencyForBandCenterMm(controlRecipe.patinaSpread, value, morphologyFrequencyRange.min, morphologyFrequencyRange.max), transaction);
                  } else {
                    setParameter(key, value, transaction, key === "tone");
                  }
                }} />
                {key === "patinaSpread" && (() => {
                  const bands = patinaWavelengthBandsMm(controlRecipe.patinaSpread);
                  return <p className="mt-1 text-xs text-muted-foreground" data-testid="patina-cell-scale">
                    {localText("Base cell", "基礎單元", "基础单元")} {patinaCellSizeMm(controlRecipe.patinaSpread).toFixed(2)} {label("mm","毫米","毫米")} {localText("· estimated wavelengths at 1×: broad", "· 原大估算波長：粗紋", "· 原大估算波长：粗纹")} {bands.broad[0].toFixed(2)}–{bands.broad[1].toFixed(2)} {label("mm","毫米","毫米")}{localText(", fine", "，細紋", "，细纹")} {bands.fine[0].toFixed(2)}–{bands.fine[1].toFixed(2)} {label("mm","毫米","毫米")}{localText(", morphology", "，斑紋", "，斑纹")} {bands.morphology[0].toFixed(2)}–{bands.morphology[1].toFixed(2)} {label("mm","毫米","毫米")}{localText(". Domain warp is", "。扭曲範圍", "。扭曲范围")} {bands.organicWarp[0].toFixed(2)}–{bands.organicWarp[1].toFixed(2)} {label("mm","毫米","毫米")}{localText(". Detail blends broad toward fine; the morphology frequency control scales the mottling band. Procedural estimates, not factory measurements.", "。細節控制粗細，頻率調整斑紋。此為預覽估算值。", "。细节控制粗细，频率调整斑纹。此为预览估算值。")}
                  </p>;
                })()}
                {key === "patinaDetail" && <p className="mt-1 text-xs text-muted-foreground">{label("Blends broad oxide clouds toward finer mottling; keeps oxidation coverage and physical spread independently adjustable.","在大片氧化與細小斑駁之間調整，覆蓋率及分布可分開設定。","在大片氧化与细小斑驳之间调整，覆盖率及分布可分开设定。")}</p>}
                {key === "patinaMorphology" && <p className="mt-1 text-xs text-muted-foreground">{label("Blends broad oxidation clouds with the selected organic mottling field. Oxidation coverage stays approximately stable.","將大片氧化和自然斑駁混合，保持覆蓋率大致不變。","将大片氧化和自然斑驳混合，保持覆盖率大致不变。")}</p>}
                {key === "patinaMorphologyScale" && (() => {
                  if (isConnectedField) {
                    const [short, long] = connectedPatinaWavelengthBandMm(controlRecipe.patinaSpread, controlRecipe.patinaMorphologyScale);
                    return <p className="mt-1 text-xs text-muted-foreground" data-testid="patina-morphology-wavelength">{localText("Estimated connected-field band:", "連續紋理估算範圍", "连续纹理估算范围")} {short.toFixed(2)}–{long.toFixed(2)} {label("mm","毫米","毫米")} {localText("(centre", "（中心", "（中心")} {morphologyBandCenter.toFixed(2)} {label("mm","毫米","毫米")}{localText("). Texture-space estimate, not a measured patina size. This slider scales the shared connected field directly; the estimate is exploratory, not a factory measurement.", "）。估算值只供紋理預覽，並非實測斑塊大小。", "）。估算值只供纹理预览，并非实测斑块大小。")}</p>;
                  }
                  const [short, long] = patinaWavelengthBandsMm(controlRecipe.patinaSpread).morphology;
                  const frequency = controlRecipe.patinaMorphologyScale;
                  return <p className="mt-1 text-xs text-muted-foreground" data-testid="patina-morphology-wavelength">{localText("Estimated band:", "估算範圍", "估算范围")} {(short / frequency).toFixed(2)}–{(long / frequency).toFixed(2)} {label("mm","毫米","毫米")} {localText("(centre", "（中心", "（中心")} {morphologyBandCenter.toFixed(2)} {label("mm","毫米","毫米")}{localText("). This is a procedural wavelength estimate, not a patch diameter. Adjusts the shared pattern scale only; owner oxidation coverage and spread stay separate.", "）。此數值為波長估算，並非斑塊直徑。", "）。此数值为波长估算，并非斑块直径。")}</p>;
                })()}
                {key === "patinaBoundarySoftness" && <p className="mt-1 text-xs text-muted-foreground">{label("Controls the transition around soft-coverage oxide patches. Smaller values make island edges clearer; larger values soften them. Derivative filtering remains active to reduce aliasing.","數值越小，氧化斑塊邊緣越清晰。","数值越小，氧化斑块边缘越清晰。")}</p>}
                {key === "patinaBoundaryRoughness" && <p className="mt-1 text-xs text-muted-foreground">{label("Adds fine, deterministic irregularity only at organic oxide patch edges. It keeps the requested average coverage and physical scale; it does not change the WINC starting recipe. Use 0 to preserve the existing edge shape.","調整氧化斑塊邊緣的細微變化。","调整氧化斑块边缘的细微变化。")}</p>}
                {key === "patinaMaterialBlend" && <p className="mt-1 text-xs text-muted-foreground">{label("Controls how strongly oxidized pixels mix toward the oxide colour and dielectric reflection. Oxidation coverage still controls the patch area; this is a material blend, not transparency.","調整氧化色及反光混合程度。","调整氧化色及反光混合程度。")}</p>}
                {key === "patinaRoughness" && <p className="mt-1 text-xs text-muted-foreground">{label("Optional separate roughness for oxide patches. Older recipes keep their previous appearance until this value is changed; higher values make the oxidized material more matte.","單獨設定氧化部分的粗糙度。","单独设定氧化部分的粗糙度。")}</p>}
                {key === "patinaReflectanceRetention" && <p className="mt-1 text-xs text-muted-foreground">{label("Keeps some of the original metal's coloured reflection in the oxide. Zero uses the existing neutral dielectric reflection; one keeps the original conductor F0 in oxidized areas.","保留氧化層下的金屬色反光。","保留氧化层下的金属色反光。")}</p>}
                {key === "patinaPatchContribution" && <p className="mt-1 text-xs text-muted-foreground">{label("In edge mode, controls how much of the patch field remains mixed with the rim. Lower values reduce face mottling.","調整邊緣與表面斑駁的混合比例。","调整边缘与表面斑驳的混合比例。")}</p>}
                {key === "patinaEdgeWidthMm" && <p className="mt-1 text-xs text-muted-foreground">{label("Physical inward width for circular-disc rims and cylinder ends. Untuned recipes keep the existing proportional edge mask until this value is changed.","從圓片及圓柱邊緣向內計算的寬度。","从圆片及圆柱边缘向内计算的宽度。")}</p>}
                {key === "patinaPatternStrength" && <p className="mt-1 text-xs text-muted-foreground">{label("Scales stochastic oxide patches from uniform coverage (0) to the existing patch pattern (1), preserving the selected edge-aged contribution.","由均勻覆蓋逐步調整至自然斑駁。","由均匀覆盖逐步调整至自然斑驳。")}</p>}
                {key === "grainSize" && controlRecipe.brushMode === "radial" && mapping === "radial" && (() => {
                  const period = radialTexturePeriod(14.5, controlRecipe.grainSize);
                  return <p className="mt-1 text-xs text-muted-foreground" data-testid="radial-grain-scale">{period.angularCells} {localText("angular texture cells in", "個角向紋理單元，分為", "个角向纹理单元，分为")} {period.tileCount} {localText("whole tiles ·", "個完整區塊 ·", "个完整区块 ·")} {period.effectiveCellMm.toFixed(4)} {label("mm","毫米","毫米")} {localText("effective edge scale; the digital grain stretches 4× radially.", "為邊緣尺度，顆粒沿放射方向伸展四倍。", "为边缘尺度，颗粒沿放射方向伸展四倍。")}</p>;
                })()}
                {key === "groovePitch" && controlRecipe.brushMode === "radial" && mapping === "radial" && (() => {
                  const period = radialBrushPeriod(14.5, controlRecipe.groovePitch);
                  return <p className="mt-1 text-xs text-muted-foreground" data-testid="radial-brush-period">{period.cycles} {localText("whole radial periods · requested", "個完整放射週期 · 設定間距", "个完整放射周期 · 设定间距")} {controlRecipe.groovePitch.toFixed(3)} {label("mm","毫米","毫米")}{localText(", effective", "，實際", "，实际")} {period.effectivePitchMm.toFixed(5)} {label("mm","毫米","毫米")} {localText("spacing at the 14.5 mm disc edge; spacing converges toward the centre.", "為圓片半徑十四點五毫米處的間距，愈近中心愈密。", "为圆片半径十四点五毫米处的间距，愈近中心愈密。")}</p>;
                })()}
              </div>;
            })}
          </div></details>;
          })}
        </>}
      </section>
    </div>
  </main>;
}
