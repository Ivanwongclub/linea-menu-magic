import { REPRESENTATIVE_PRESETS } from "../lib/materials/representativePresets";
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { linearToHex } from "../lib/materials/colour";
import { COPPER_CODE, COPPER_STANDARD } from "../lib/materials/copperFixture";
import { applyCustom, isParameterActive, MATERIAL_PARAMETERS, materialRecipeSchema, originComponent, type MaterialRecipe, type NumericParameter } from "../lib/materials/recipe";
import { CalibrationViewport, useCalibrationParts, type Light, type Renderer } from "./CalibrationViewport";
import { cameraAngles, cameraFromAngles, homeCamera, type CameraPose } from "./calibrationCamera";
import { PREVIEW_GEOMETRIES, type PreviewGeometry } from "./calibrationGeometry";
import { editingHistory, reduceHistory, type EditingHistory, type HistoryAction } from "./calibrationHistory";
import { useCalibrationProduct } from "./calibrationProduct";

import "./MaterialCalibration.css";
import { calibrationCatalogue } from "./calibrationCatalogue";
import { calibrationMappingForGeometry, resolveCalibrationRecipe, supportsCalibrationParameter } from "./calibrationMapping";

const FIELD_CLASS = "w-full min-w-0 rounded border border-input bg-background px-2 py-1.5 text-sm";
const NUMBER_KEYS = Object.keys(MATERIAL_PARAMETERS) as NumericParameter[];
const RENDERER_LABELS: Record<Renderer, string> = {
  legacy: "Legacy renderer",
  shared: "G1 calibration renderer",
  editor: "G1 editor model",
};
interface MaterialEditing {
  assignment: typeof COPPER_STANDARD;
  baseline: typeof COPPER_STANDARD | null;
  selectedCode: string;
}

function NumberControl({ label, value, min, max, step, onValue }: {
  label: string; value: number; min: number; max: number; step: number; onValue: (next: number, transaction?: symbol) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const drag = useRef<symbol>();
  return <label className="fl-number"><span>{label}</span>
    {max - min < 10000 && <input aria-label={`${label} slider`} className="block w-full accent-primary"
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
  const [query, setQuery] = useState("");
  const [shape, setShape] = useState<PreviewGeometry>("disc");
  const [couponSize, setCouponSize] = useState(30);
  const [cylinderDiameter, setCylinderDiameter] = useState(30);
  const product = useCalibrationProduct(shape === "product");
  const sizeMm = shape === "coupon" ? couponSize
    : shape === "cylinder" ? cylinderDiameter : product.sample?.sizeMm ?? 30;
  const parts = useCalibrationParts(shape, sizeMm, product.sample?.parts);
  const [camera, setCamera] = useState(() => homeCamera(30));
  const [beforeMacro, setBeforeMacro] = useState<CameraPose | null>(null);
  const [compare, setCompare] = useState(false);
  const [history, dispatch] = useReducer(
    (current: EditingHistory<MaterialEditing>, action: HistoryAction<MaterialEditing>) => reduceHistory(current, action),
    { assignment: COPPER_STANDARD, baseline: null, selectedCode: COPPER_CODE },
    editingHistory<MaterialEditing>,
  );
  const { assignment, baseline, selectedCode } = history.current;
  const selected = calibrationCatalogue.find(f => f.code === selectedCode)!;
  const { recipe } = assignment;
  const mapping = calibrationMappingForGeometry(shape);
  const controlRecipe = resolveCalibrationRecipe(recipe, mapping);
  const unsupportedStoredCircularBrush = shape === "cylinder" && recipe.brushMode === "circular";
  const [rendererA, setRendererA] = useState<Renderer>("legacy");
  const [rendererB, setRendererB] = useState<Renderer>("editor");
  const [lighting, setLighting] = useState<Light>("studio");
  const [lightAngle, setLightAngle] = useState(45);
  const [lightIntensity, setLightIntensity] = useState(350);

  useLayoutEffect(() => {
    setBeforeMacro(null);
    setCamera(homeCamera(sizeMm, shape === "coupon"));
  }, [shape, sizeMm]);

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
    setCamera(homeCamera(sizeMm, shape === "coupon"));
  }

  function selectPreset(code: string = selectedCode) {
    const preset = REPRESENTATIVE_PRESETS[code];
    if (!preset) return;
    dispatch({ type: "edit", update: current => ({ ...current, selectedCode: code, assignment: preset }) });
  }
  function saveBaseline() {
    dispatch({ type: "edit", update: current => ({ ...current, baseline: current.assignment }) });
    setCompare(true);
  }
  function restoreBaseline() {
    dispatch({ type: "edit", update: current => {
      if (!current.baseline) return current;
      const saved = current.baseline;
      const code = saved.kind === "standard" ? saved.cycCode : Object.keys(REPRESENTATIVE_PRESETS).find(k => {
        const p = REPRESENTATIVE_PRESETS[k]; return p.kind === "standard" && p.finishId === saved.sourcePresetId;
      });
      return { ...current, assignment: saved, selectedCode: code ?? current.selectedCode };
    } });
  }

  function clearBaseline() {
    dispatch({ type: "edit", update: (current) => current.baseline ? { ...current, baseline: null } : current });
  }

  const { yaw, pitch } = cameraAngles(camera);
  const assignmentA = baseline ?? assignment;
  const viewARenderers: Renderer[] = ["shared"];
  const sourceIdA = assignmentA.kind === "standard" ? assignmentA.finishId : assignmentA.sourcePresetId;
  if (!baseline && COPPER_STANDARD.kind === "standard" && sourceIdA === COPPER_STANDARD.finishId) {
    viewARenderers.unshift("legacy");
    if (shape === "coupon") viewARenderers.push("editor");
  }
  const effectiveRendererA = viewARenderers.includes(rendererA) ? rendererA : "shared";
  const effectiveRenderer = (renderer: Renderer) => (renderer === "legacy" && selectedCode !== COPPER_CODE) || (renderer === "editor" && (shape !== "coupon" || selectedCode !== COPPER_CODE)) ? "shared" : renderer;
  const viewportProps = { shape, parts, sizeMm, pose: camera, onCameraChange: setCamera, lighting, lightAngle, lightIntensity,
    empty: product.error ?? "Loading the 20 mm Shank Button…" };
  const [reference, setReference] = useState<string | null>(null);
  const referenceRef = useRef<string | null>(null);
  useLayoutEffect(() => () => { if (referenceRef.current) URL.revokeObjectURL(referenceRef.current); }, []);
  function setParameter<K extends keyof MaterialRecipe>(key: K, value: MaterialRecipe[K], transaction?: symbol) {
    dispatch({ type: "edit", transaction, update: (current) => {
      if (JSON.stringify(current.assignment.recipe[key]) === JSON.stringify(value)) return current;
      const result = materialRecipeSchema.safeParse({ ...current.assignment.recipe, [key]: value });
      return result.success ? { ...current, assignment: applyCustom(current.assignment, result.data) } : current;
    } });
  }
  const angle = controlRecipe.brushAngle * Math.PI / 180;
  const acrossX = -Math.sin(angle);
  const acrossY = Math.cos(angle);
  const grooveOffset = acrossX * recipe.brushOrigin[0] + acrossY * recipe.brushOrigin[1];
  const options = <>
    {selectedCode === COPPER_CODE && <option value="legacy">{RENDERER_LABELS.legacy}</option>}
    <option value="shared">{RENDERER_LABELS.shared}</option>
    {shape === "coupon" && selectedCode === COPPER_CODE && <option value="editor">{RENDERER_LABELS.editor}</option>}
  </>;
  return <main className="fl-shell">
    <header className="fl-header">
      <h1 className="text-2xl font-semibold">Material &amp; Finish Lab</h1>
      <p className="mt-1 text-sm">{assignment.kind === "standard" ? `${selected.code} · ${selected.name}` : "Custom calibration · source: " + selected.name}</p>
      <p className="mt-1 text-sm text-muted-foreground">Factory chart {selected.hex} · {recipe.conductorF0 ? `Linear F0 [${recipe.conductorF0.join(", ")}] · ${linearToHex(recipe.conductorF0)}` : "Dielectric coating"} · Experimental recipe</p>
    </header>
    <div className="fl-workspace">
      <aside className="fl-library"><h2>Factory library</h2><p>135 chart records · G1 calibration only</p><input aria-label="Search finishes" placeholder="Search code or finish" value={query} onChange={e => setQuery(e.target.value)} />
      <div className="fl-library-list">{calibrationCatalogue.filter(f => `${f.code} ${f.name}`.toLowerCase().includes(query.toLowerCase())).map(f => <button key={f.code} type="button" disabled={!REPRESENTATIVE_PRESETS[f.code]} className={f.code === selectedCode ? "fl-active" : ""} onClick={() => selectPreset(f.code)}><span className="fl-swatch" style={{background:f.hex}}/><span><strong>{f.code}</strong><small>{f.name}</small></span></button>)}</div><p>Eight editable experimental recipes; remaining records are chart references.</p></aside>
      <section aria-label="A/B comparison" className="fl-stage">
        <div className="fl-toolbar">
          <label className="text-sm">Lighting
            <select aria-label="Lighting" className={FIELD_CLASS} value={lighting} onChange={(e) => setLighting(e.target.value as Light)}>
              <option value="studio">Editor studio</option><option value="direction">Studio + directional light</option>
            </select>
          </label>
          <label className="text-sm">Preview geometry
            <select aria-label="Preview geometry" className={FIELD_CLASS} value={shape}
              onChange={(event) => setShape(event.target.value as PreviewGeometry)}>
              {Object.entries(PREVIEW_GEOMETRIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          {shape === "coupon" && <label className="text-sm">Coupon width
            <select aria-label="Coupon width" className={FIELD_CLASS} value={couponSize} onChange={(event) => setCouponSize(Number(event.target.value))}>
              {[15, 30, 60].map((mm) => <option key={mm} value={mm}>{mm} mm</option>)}
            </select>
          </label>}
          {shape === "cylinder" && <label className="text-sm">Cylinder diameter
            <select aria-label="Cylinder diameter" className={FIELD_CLASS} value={cylinderDiameter} onChange={(event) => setCylinderDiameter(Number(event.target.value))}>
              {[15, 30, 60].map((mm) => <option key={mm} value={mm}>{mm} mm</option>)}
            </select>
          </label>}
        </div>
        {lighting === "direction" && <div className="grid grid-cols-2 gap-3"><NumberControl label="Inspection light angle (°)" value={lightAngle} min={0} max={360} step={1} onValue={setLightAngle}/><NumberControl label="Inspection light intensity (350 = 1)" value={lightIntensity} min={0} max={1000} step={5} onValue={setLightIntensity}/></div>}
        <div className="fl-view-actions">
          <button type="button" aria-pressed={compare} onClick={() => setCompare(!compare)}>{compare ? "Exit A/B" : "Compare A/B"}</button>
          <button type="button" onClick={resetCamera}>Reset camera</button>
          <button type="button" onClick={() => setCamera(cameraFromAngles(camera, 0, 0))}>Front view</button>
          <NumberControl label="Orbit yaw" value={yaw} min={-180} max={180} step={1} onValue={(value) => setCamera(cameraFromAngles(camera, value, pitch))} />
          <NumberControl label="Orbit pitch" value={pitch} min={-88} max={88} step={1} onValue={(value) => setCamera(cameraFromAngles(camera, yaw, value))} />
        </div>
        <div className={`fl-views ${compare ? "fl-compare" : ""}`}>
          {compare && <div className="fl-view">
            <label className="block text-sm">View A
              <select aria-label="View A" className={FIELD_CLASS} value={effectiveRendererA}
                disabled={viewARenderers.length === 1}
                onChange={(e) => setRendererA(e.target.value as Renderer)}>
                {viewARenderers.map(renderer => <option key={renderer} value={renderer}>{RENDERER_LABELS[renderer]}</option>)}
              </select>
            </label>
            <CalibrationViewport {...viewportProps} side="A" renderer={effectiveRendererA} recipe={assignmentA.recipe} />
          </div>}
          <div className="fl-view">
            <label className="block text-sm">View B
              <select aria-label="View B" className={FIELD_CLASS} value={effectiveRenderer(rendererB)}
                onChange={(e) => setRendererB(e.target.value as Renderer)}>{options}</select>
            </label>
            <CalibrationViewport {...viewportProps} side="B" renderer={effectiveRenderer(rendererB)} recipe={recipe} />
          </div>
        </div>
        <div className="fl-actions">
          <button type="button" onClick={saveBaseline}>{baseline ? "Overwrite A baseline" : "Save A baseline"}</button>
          <button type="button" disabled={!baseline} onClick={restoreBaseline}>Restore A</button>
          <button type="button" disabled={!baseline} onClick={clearBaseline}>Clear baseline</button>
          <button type="button" aria-pressed={!!beforeMacro} onClick={toggleMacro}>{beforeMacro ? "Exit Macro" : "Macro 8×"}</button>
        </div>
        <section className="fl-reference"><label className="block text-sm">Reference photograph<input type="file" accept="image/png,image/jpeg,image/webp" className="block text-sm" onChange={(e) => { const file = e.target.files?.[0]; if (!file || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) return; if (referenceRef.current) URL.revokeObjectURL(referenceRef.current); referenceRef.current = URL.createObjectURL(file); setReference(referenceRef.current); }} /></label>{reference && <><a href={reference} target="_blank" rel="noreferrer"><img src={reference} alt="Uploaded finish reference" className="max-h-80 max-w-full object-contain" /></a><button className="text-sm underline" onClick={() => { if (referenceRef.current) URL.revokeObjectURL(referenceRef.current); referenceRef.current = null; setReference(null); }}>Remove reference</button></>}</section>
        <p className="text-sm text-muted-foreground">
          {shape === "disc" || shape === "plate" ? "Mapped planar front. Bevel, sides and rear use an unbrushed material fallback."
            : shape === "coupon" ? "Original planar regression coupon with physical millimetre mapping."
              : shape === "cylinder" ? "Engineering cylinder: axial linear grooves only; pitch rounded to whole circumference periods. Grain, oxide and circular brushing disabled on this fixture."
                : shape === "sphere" ? "Experimental product-local grain; directional brushing and oxidation remain unsupported."
                  : "Unbrushed material fallback. Curved-surface calibration is pending."}
          {" "}Factory visual acceptance pending.
        </p>
      </section>
      <section aria-label="Material controls" className="fl-inspector">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{assignment.kind === "custom" ? "Custom calibration" : `${selectedCode} reference`}</h2>
          <button className="rounded border border-input px-2 py-1 text-sm" type="button" onClick={() => selectPreset()}>Reset recipe</button>
        </div>
        <div className="fl-actions">
          <button type="button" disabled={!history.past.length} onClick={() => dispatch({ type: "undo" })}>Undo</button>
          <button type="button" disabled={!history.future.length} onClick={() => dispatch({ type: "redo" })}>Redo</button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm">{recipe.conductorF0 ? "Reflectance tint" : "Base colour"}<input className="block w-full" type="color" value={recipe.baseColour} onChange={(e) => setParameter("baseColour", e.target.value)} /></label>
          {controlRecipe.oxideCoverage > 0 && <label className="text-sm">Oxide colour<input className="block w-full" type="color" value={recipe.secondaryColour} onChange={(e) => setParameter("secondaryColour", e.target.value)} /></label>}
        </div>
        {mapping === "planar" || mapping === "cylinder" ? <>
          <label className="block text-sm">Brush mode
            <select aria-label="Brush mode" className={FIELD_CLASS} value={controlRecipe.brushMode} onChange={(e) => setParameter("brushMode", e.target.value as MaterialRecipe["brushMode"])}>
              <option value="off">Off</option><option value="linear">Linear</option>{mapping === "planar" && <option value="circular">Circular</option>}
            </select>
          </label>
          {unsupportedStoredCircularBrush && <p className="text-xs text-muted-foreground">This cylinder supports axial linear brushing only. Its saved circular brush is preserved and rendered as off here.</p>}
        </> : <p className="text-xs text-muted-foreground">{mapping === "volume" ? "Brushing and oxidation are unsupported on the sphere; the saved recipe is preserved." : "Procedural surface effects are unsupported on this product preview; the saved recipe is preserved."}</p>}
        {controlRecipe.oxideCoverage > 0 && <label className="block text-sm">Patina distribution
          <select aria-label="Patina distribution" className={FIELD_CLASS} value={recipe.patinaMask} onChange={(e) => setParameter("patinaMask", e.target.value as MaterialRecipe["patinaMask"])}>
            <option value="uniform">Patch field</option><option value="edge">Edge and patch field</option>
          </select>
        </label>}
        {(["brushOrigin", "oxideOrigin"] as const).map((key) => {
          const show = key === "oxideOrigin" ? controlRecipe.oxideCoverage > 0
            : mapping === "planar" && recipe.brushMode === "circular" && (recipe.grooveDepth > 0 || recipe.anisotropy > 0);
          if (!show) return null;
          return <div key={key} className="grid grid-cols-2 gap-2">
            {(["X", "Y"] as const).map((axis, index) => <NumberControl key={axis}
              label={`${key === "brushOrigin" ? "Brush" : "Oxide"} ${axis} (mm)`}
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
          label="Groove offset (mm)" value={Math.round(grooveOffset * 1000) / 1000} min={-1000} max={1000} step={0.1}
          onValue={(value, transaction) => setParameter("brushOrigin", [acrossX * value, acrossY * value], transaction)} />}
        {([ ["Colour and reflection", ["tone", "metalness", "roughness", "anisotropy", "ior"]], ["Surface brushing", ["brushAngle", "groovePitch", "grooveDepth"]], ["Microtexture", ["grainSize", "grainStrength"]], ["Oxidation and ageing", ["oxideCoverage", "patinaSpread"]], ["Coating", ["clearcoat", "coatRoughness", "pearlAmount", "pearlIor", "pearlThickness"]], ["Procedural seed", ["seed"]] ] as [string, NumericParameter[]][]).map(([title, keys]) => {
          const active = NUMBER_KEYS.filter((key) => keys.includes(key) && supportsCalibrationParameter(key, mapping) && isParameterActive(key, controlRecipe));
          if (!active.length) return null;
          return <details key={title} open={title === "Colour and reflection"} className="fl-group"><summary className="cursor-pointer text-sm font-semibold">{title}</summary><div className="fl-group-body">
          {active.map((key) => {
            const { label, min, max, step } = MATERIAL_PARAMETERS[key];
            return <NumberControl key={key} label={label} min={min} max={max} step={step}
              value={recipe[key] ?? ({ ior: 1.5, pearlAmount: 0, pearlIor: 1.3, pearlThickness: 250 } as Partial<Record<NumericParameter, number>>)[key] ?? min} onValue={(value, transaction) => setParameter(key, value, transaction)} />;
          })}
        </div></details>;
        })}
      </section>
    </div>
  </main>;
}
