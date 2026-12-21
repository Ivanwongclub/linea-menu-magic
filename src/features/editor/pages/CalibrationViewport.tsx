import type { SwatchRequest, SwatchReceiver } from "./useLabSwatches";
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { DoubleSide, Group, Material, Matrix4, Mesh, Vector2, type BufferGeometry } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { EditorModelScene } from "../components/EditorModel";
import { ProceduralStudio } from "../components/ProceduralStudio";
import { finishMaterial } from "../lib/finishMaterial";
import { GL_SETTINGS } from "../lib/renderSettings";
import { BALANCED_CALIBRATION_STUDIO, DIRECTIONAL_INSPECTION_STUDIO, STUDIO } from "../lib/studioEnvironment";
import { productRelief } from "../lib/materials/productRelief";
import { compileMaterial } from "../lib/materials/compileMaterial";
import { COPPER_LEGACY, copperCoupon } from "../lib/materials/copperFixture";
import type { MaterialRecipe } from "../lib/materials/recipe";
import { prepareMaterialSurface, type MaterialSurface } from "../lib/materials/surfaceFrame";
import { cylinderFixture, periodicPitch, prepareVolumeFixture } from "../lib/materials/curvedFixture";
import { CalibrationCamera, type CameraPose } from "./calibrationCamera";
import { calibrationSphere, solidCalibrationSample, type PreviewGeometry } from "./calibrationGeometry";
import { calibrationMappingForGeometry, resolveCalibrationRecipe } from "./calibrationMapping";
import { calibrationLightPosition } from "./calibrationLighting";

export type Renderer = "legacy" | "shared" | "editor";
export type Light = "studio" | "direction" | "inspection" | "balanced";
type SamplePart = { relief?: ReturnType<typeof productRelief>; geometry: BufferGeometry; surface?: MaterialSurface; mapping?: "radial" | "volume" | "cylinder" };

const UNIT_SURFACE = { halfSizeMm: new Vector2(1, 1), centreMm: new Vector2() };
const PREPARE = { prepare: prepareMaterialSurface, compile: compileMaterial };

function mappedPart(geometry: BufferGeometry, frontZ: number): SamplePart {
  const surface = prepareMaterialSurface(geometry, new Matrix4(), frontZ);
  if (!surface) throw new Error("Calibration front geometry must be planar.");
  geometry.dispose();
  return { geometry: surface.geometry, surface };
}

export function useCalibrationParts(shape: PreviewGeometry, sizeMm: number, product?: BufferGeometry[]) {
  const parts = useMemo<SamplePart[]>(() => {
    if (shape === "product") {
      if (!product?.length) return [];
      const relief = productRelief(product, sizeMm);
      return product.map(geometry => ({ geometry: geometry.hasAttribute("g1ProductMm") ? geometry : prepareVolumeFixture(geometry), mapping: "volume", relief }));
    }
    if (shape === "cylinder") {
      const surface = cylinderFixture(sizeMm / 2, sizeMm);
      return [{ geometry: surface.geometry, surface, mapping: "cylinder" }];
    }
    if (shape === "sphere") { const source = calibrationSphere(); const geometry = prepareVolumeFixture(source); source.dispose(); return [{ geometry, mapping: "volume" }]; }
    if (shape === "coupon") {
      const scale = sizeMm / 30;
      return [mappedPart(copperCoupon().scale(scale, scale, scale), 0)];
    }
    const { front, edge, rear } = solidCalibrationSample(shape === "plate");
    const mappedEdge = prepareVolumeFixture(edge);
    const mappedRear = prepareVolumeFixture(rear);
    edge.dispose();
    rear.dispose();
    return [{ ...mappedPart(front, 1.5), mapping: shape === "disc" ? "radial" : undefined }, { geometry: mappedEdge, mapping: "volume" }, { geometry: mappedRear, mapping: "volume" }];
  }, [shape, sizeMm, product]);
  useEffect(() => () => {
    parts[0]?.relief?.texture.dispose();
    parts.forEach(({ geometry }) => geometry.dispose());
  }, [parts]);
  return parts;
}

function SamplePartMesh({ part, recipe, renderer, effectivePitch }: {
  part: SamplePart; recipe: MaterialRecipe; renderer: Renderer; effectivePitch?: number;
}) {
  const mesh = useRef<Mesh>(null);
  const invalidate = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    const target = mesh.current;
    if (!target) return;
    // Cylinder test uses axial grooves only; seam-periodic pitch is explicit.
    const mapping = part.mapping ?? (part.surface ? "planar" : "fallback");
    const effective = resolveCalibrationRecipe(recipe, mapping, effectivePitch ?? recipe.groovePitch);
    const compilerMapping = mapping === "fallback" ? "planar" : mapping;
    const material = renderer === "legacy"
      ? finishMaterial(COPPER_LEGACY)
      : compileMaterial(effective, part.surface ?? UNIT_SURFACE, compilerMapping, part.relief);
    if (!part.surface && part.mapping !== "volume") {
      // Preserve the compiler's clean reflectance, roughness and coating.
      // Unsupported parts use the stock isotropic shader without a planar map.
      material.onBeforeCompile = Material.prototype.onBeforeCompile;
      material.customProgramCacheKey = Material.prototype.customProgramCacheKey;
      material.anisotropy = 0;
    }
    if (part.relief) material.side = DoubleSide;
    target.material = material;
    invalidate();
    return () => material.dispose();
  }, [recipe, renderer, part, effectivePitch, invalidate]);
  return <mesh ref={mesh} geometry={part.geometry} dispose={null} />;
}

function EditorCoupon({ recipe, sizeMm }: { recipe: MaterialRecipe; sizeMm: number }) {
  const source = useMemo(() => {
    const group = new Group();
    group.add(new Mesh(copperCoupon()));
    return group;
  }, []);
  const controls = useRef<OrbitControlsImpl>(null);
  const calibration = useMemo(() => ({ ...PREPARE, recipe }), [recipe]);
  useEffect(() => () => {
    const mesh = source.children[0] as Mesh;
    mesh.geometry.dispose();
    if (!Array.isArray(mesh.material)) mesh.material.dispose();
  }, [source]);
  return <EditorModelScene
    url="g1:copper-calibration"
    source={source}
    scaleFactor={1}
    variantScale={sizeMm / 30}
    sizePrimaryMm={sizeMm}
    isMetal
    finish={COPPER_LEGACY}
    colour={null}
    sourceMaterials={false}
    controlsRef={controls}
    markedGroupIndices={[]}
    hideMarked={false}
    layers={[]}
    logoSources={{}}
    calibration={calibration}
  />;
}

function FrameReport({ state }: { state: string }) {
  const invalidate = useThree(scene => scene.invalidate);
  useLayoutEffect(() => invalidate(), [state, invalidate]);
  useFrame(({ gl }) => {
    gl.domElement.dataset.calibrationFrame = state;
  });
  return null;
}

function CalibrationExposure({ exposure }: { exposure: number }) {
  const { gl, invalidate } = useThree();
  useEffect(() => {
    const previous = gl.toneMappingExposure;
    gl.toneMappingExposure = exposure;
    invalidate();
    return () => { gl.toneMappingExposure = previous; };
  }, [gl, exposure, invalidate]);
  return null;
}

/** Preview-only global PMREM gain; it never enters the editable material recipe. */
function EnvironmentReflectionStrength({ strength }: { strength: number }) {
  const scene = useThree(state => state.scene);
  useFrame(() => {
    scene.traverse(object => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        const environmentMaterial = material as Material & { envMapIntensity?: number };
        if (typeof environmentMaterial.envMapIntensity === "number" && environmentMaterial.envMapIntensity !== strength) {
          environmentMaterial.envMapIntensity = strength;
        }
      }
    });
  });
  return null;
}

interface SwatchQueue {
  pending: SwatchRequest[];
  receive: SwatchReceiver;
  active: string;
}

// One preview at a time on the shared context. Restore the visible material
// synchronously, before the browser can present a temporary render.
function Swatches({ queue, parts, strength, state }: {
  queue: SwatchQueue; parts: SamplePart[]; strength: number; state: string;
}) {
  const { gl, scene, camera } = useThree();
  const { receive, active } = queue;
  const item = queue.pending.find(entry => entry.id === active || parts[0]?.relief);
  const key = item?.key;
  const next = useRef(item);
  next.current = item;
  useEffect(() => {
    const request = next.current;
    if (!request) return;
    const timer = window.setTimeout(() => {
      const canvas = gl.domElement;
      if (canvas.dataset.calibrationFrame !== state || gl.getContext().isContextLost()) return;
      const size = Math.min(canvas.width, canvas.height);
      if (!size) return;
      const icon = document.createElement("canvas");
      icon.width = icon.height = 160;
      const ctx = icon.getContext("2d");
      if (!ctx) return;
      const prior = scene.overrideMaterial;
      const material = request.id === active ? null : compileMaterial(
        resolveCalibrationRecipe(request.recipe, "volume"), UNIT_SURFACE, "volume", parts[0].relief);
      try {
        if (material) {
          material.side = DoubleSide;
          material.envMapIntensity = strength;
          scene.overrideMaterial = material;
          gl.render(scene, camera);
        }
        ctx.drawImage(canvas, (canvas.width-size)/2, (canvas.height-size)/2, size, size, 0, 0, 160, 160);
        receive(request, icon.toDataURL("image/webp"));
      } finally {
        if (material) {
          scene.overrideMaterial = prior;
          material.dispose();
          gl.render(scene, camera);
        }
      }
    }, request.id === active ? 220 : 450);
    return () => window.clearTimeout(timer);
  }, [active, key, scene, camera, gl, parts, receive, state, strength]);
  return null;
}

export function CalibrationViewport({ side, renderer, recipe, shape, parts, sizeMm, pose, onCameraChange,
  lighting, lightAngle, lightElevation, lightIntensity, environmentStrength, exposure, focusResolution, empty, swatches }: {
  swatches?: SwatchQueue;
  side: "A" | "B";
  renderer: Renderer;
  recipe: MaterialRecipe;
  shape: PreviewGeometry;
  parts: SamplePart[];
  sizeMm: number;
  pose: CameraPose;
  onCameraChange: (pose: CameraPose) => void;
  lighting: Light;
  lightAngle: number;
  lightElevation: number;
  lightIntensity: number;
  environmentStrength: number;
  exposure: number;
  focusResolution: boolean;
  empty?: ReactNode;
}) {
  const effectivePitch = shape === "cylinder" && renderer === "shared" && recipe.brushMode === "linear"
    ? periodicPitch(sizeMm / 2, recipe.groovePitch)
    : undefined;
  const mapping = calibrationMappingForGeometry(shape);
  const state = JSON.stringify({ renderer, recipe, mapping, shape, sizeMm, pose, lighting, lightAngle, lightElevation, lightIntensity, environmentStrength, exposure, focusResolution, effectivePitch });
  return (
    <>
      {effectivePitch !== undefined && <p className="text-sm text-muted-foreground">
        Pitch requested {recipe.groovePitch} mm · effective {effectivePitch.toFixed(9)} mm
      </p>}
      <div data-testid={`coupon-${side}`} data-calibration-state={state}
        data-mapped-parts={renderer === "legacy" ? 0 : parts.filter(part => part.surface).length} className="fl-canvas">
        {parts.length === 0 ? <div className="fl-preview-empty" role="status">{empty}</div> :
          <Canvas dpr={focusResolution ? [1, 2] : 1} frameloop="demand" gl={{ ...GL_SETTINGS, antialias: true, preserveDrawingBuffer: true }}
            camera={{ fov: 35, near: 0.03, far: 1200, position: pose.position }}>
            <color attach="background" args={["#242426"]} />
            <CalibrationCamera pose={pose} onChange={onCameraChange} fitTallViewport />
            <CalibrationExposure exposure={exposure} />
            <EnvironmentReflectionStrength strength={environmentStrength} />
            <ProceduralStudio config={lighting === "inspection" ? DIRECTIONAL_INSPECTION_STUDIO : lighting === "balanced" || lighting === "direction" ? BALANCED_CALIBRATION_STUDIO : STUDIO} />
            {(lighting === "direction" || lighting === "inspection") && <directionalLight position={calibrationLightPosition(lightAngle, lightElevation)} intensity={lightIntensity / 350} />}
            {shape === "coupon" && renderer === "editor" ? <EditorCoupon recipe={recipe} sizeMm={sizeMm} /> :
              parts.map((part) => <SamplePartMesh key={part.geometry.uuid} part={part} recipe={recipe} renderer={renderer} effectivePitch={effectivePitch} />)}
            <FrameReport state={state} />
            {swatches && <Swatches queue={swatches} state={state} parts={parts} strength={environmentStrength} />}
          </Canvas>}
      </div>
    </>
  );
}
