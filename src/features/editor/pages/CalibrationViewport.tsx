import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Group, Material, Matrix4, Mesh, Vector2, type BufferGeometry } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { EditorModelScene } from "../components/EditorModel";
import { ProceduralStudio } from "../components/ProceduralStudio";
import { finishMaterial } from "../lib/finishMaterial";
import { GL_SETTINGS } from "../lib/renderSettings";
import { compileMaterial } from "../lib/materials/compileMaterial";
import { COPPER_LEGACY, copperCoupon } from "../lib/materials/copperFixture";
import type { MaterialRecipe } from "../lib/materials/recipe";
import { prepareMaterialSurface, type MaterialSurface } from "../lib/materials/surfaceFrame";
import { cylinderFixture, periodicPitch, prepareVolumeFixture } from "../lib/materials/curvedFixture";
import { CalibrationCamera, type CameraPose } from "./calibrationCamera";
import { calibrationSphere, solidCalibrationSample, type PreviewGeometry } from "./calibrationGeometry";
import { calibrationMappingForGeometry, resolveCalibrationRecipe } from "./calibrationMapping";

export type Renderer = "legacy" | "shared" | "editor";
export type Light = "studio" | "direction";
type SamplePart = { geometry: BufferGeometry; surface?: MaterialSurface; mapping?: "volume" | "cylinder" };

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
    if (shape === "product") return product?.map(geometry => ({ geometry })) ?? [];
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
    return [mappedPart(front, 1.5), { geometry: edge }, { geometry: rear }];
  }, [shape, sizeMm, product]);
  useEffect(() => () => {
    if (shape !== "product") parts.forEach(({ geometry }) => geometry.dispose());
  }, [parts, shape]);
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
    const material = renderer === "legacy"
      ? finishMaterial(COPPER_LEGACY)
      : compileMaterial(effective, part.surface ?? UNIT_SURFACE, mapping === "volume" ? "volume" : "planar");
    if (!part.surface && part.mapping !== "volume") {
      // Preserve the compiler's clean reflectance, roughness and coating.
      // Unsupported parts use the stock isotropic shader without a planar map.
      material.onBeforeCompile = Material.prototype.onBeforeCompile;
      material.customProgramCacheKey = Material.prototype.customProgramCacheKey;
      material.anisotropy = 0;
    }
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

export function CalibrationViewport({ side, renderer, recipe, shape, parts, sizeMm, pose, onCameraChange,
  lighting, lightAngle, lightIntensity, empty }: {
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
  lightIntensity: number;
  empty?: ReactNode;
}) {
  const effectivePitch = shape === "cylinder" && renderer === "shared" && recipe.brushMode === "linear"
    ? periodicPitch(sizeMm / 2, recipe.groovePitch)
    : undefined;
  const mapping = calibrationMappingForGeometry(shape);
  const state = JSON.stringify({ renderer, recipe, mapping, shape, sizeMm, pose, lighting, lightAngle, lightIntensity, effectivePitch });
  return (
    <>
      {effectivePitch !== undefined && <p className="text-sm text-muted-foreground">
        Pitch requested {recipe.groovePitch} mm · effective {effectivePitch.toFixed(9)} mm
      </p>}
      <div data-testid={`coupon-${side}`} data-calibration-state={state}
        data-mapped-parts={renderer === "legacy" ? 0 : parts.filter(part => part.surface).length} className="fl-canvas">
        {parts.length === 0 ? <div className="fl-preview-empty" role="status">{empty}</div> :
          <Canvas dpr={1} frameloop="demand" gl={{ ...GL_SETTINGS, antialias: true, preserveDrawingBuffer: true }}
            camera={{ fov: 35, near: 0.03, far: 1200, position: pose.position }}>
            <color attach="background" args={["#242426"]} />
            <CalibrationCamera pose={pose} onChange={onCameraChange} />
            <ProceduralStudio />
            {lighting === "direction" && <directionalLight position={[25 * Math.cos(lightAngle * Math.PI / 180), 25 * Math.sin(lightAngle * Math.PI / 180), 37]} intensity={lightIntensity / 350} />}
            {shape === "coupon" && renderer === "editor" ? <EditorCoupon recipe={recipe} sizeMm={sizeMm} /> :
              parts.map((part) => <SamplePartMesh key={part.geometry.uuid} part={part} recipe={recipe} renderer={renderer} effectivePitch={effectivePitch} />)}
            <FrameReport state={state} />
          </Canvas>}
      </div>
    </>
  );
}
