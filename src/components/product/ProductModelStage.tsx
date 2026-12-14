import { Component, Suspense, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { Canvas, useLoader, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Box3, Mesh, MeshPhongMaterial, MeshStandardMaterial, Vector3, type Material, type PerspectiveCamera } from "three";
import { cn } from "@/lib/utils";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { useI18n } from "@/features/i18n/I18nProvider";
import { CatalogueModelLoader, hasSourceMaterials } from "@/features/editor/lib/catalogueModel";
import { decoratedFaceRotation } from "@/features/editor/lib/prepareModel";
import { cornersOf, fitDistance, homeDirection } from "@/features/editor/lib/framing";
import { colourMaterial, finishMaterial } from "@/features/editor/lib/finishMaterial";
import { GL_SETTINGS } from "@/features/editor/lib/renderSettings";
import { ProceduralStudio } from "@/features/editor/components/ProceduralStudio";
import type { PickerFinish } from "@/features/editor/hooks/useFinishOptions";

interface SceneProps {
  url: string;
  hex?: string | null;
  finish: PickerFinish | null;
  roughness: number | null;
  compactMobile?: boolean;
}

class StageBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function ModelScene({ url, hex, finish, roughness }: SceneProps) {
  const loaded = useLoader(CatalogueModelLoader, url);
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera, invalidate, size, gl } = useThree();
  const { group, bounds } = useMemo(() => {
    const group = loaded.clone(true);
    group.quaternion.copy(decoratedFaceRotation(group));
    const initial = new Box3().setFromObject(group, true);
    const diameter = initial.getSize(new Vector3()).length();
    if (!(diameter > 0 && Number.isFinite(diameter))) throw new Error("No renderable geometry");
    group.scale.setScalar(2 / diameter);
    group.position.copy(initial.getCenter(new Vector3())).multiplyScalar(-2 / diameter);
    return { group, bounds: new Box3().setFromObject(group, true) };
  }, [loaded]);
  const material = useMemo(() => {
    if (hasSourceMaterials(url) && !finish) return null;
    // The lightweight product preview has no occlusion bake.
    const surface = finish ? finishMaterial({ ...finish, two_tone: false }, null, hex ?? undefined) : colourMaterial(hex);
    if (roughness != null) surface.roughness = roughness;
    return surface;
  }, [url, hex, finish, roughness]);
  useEffect(() => () => material?.dispose(), [material]);
  const sourceVariants = useMemo(() => {
    const variants = new Map<Material, Material>();
    if (material || (!hex && roughness == null)) return variants;
    loaded.children.forEach((part) => {
      if (!(part instanceof Mesh)) return;
      for (const original of Array.isArray(part.material) ? part.material : [part.material]) {
        if (variants.has(original)) continue;
        const surface = original.clone();
        if (surface instanceof MeshStandardMaterial || surface instanceof MeshPhongMaterial) {
          if (hex) {
            surface.color.set(hex);
            surface.map = null;
          }
          if (roughness != null && surface instanceof MeshStandardMaterial) {
            surface.roughness = roughness;
            surface.roughnessMap = null;
          }
          if (roughness != null && surface instanceof MeshPhongMaterial) surface.shininess = (1 - roughness) ** 2 * 220;
        }
        variants.set(original, surface);
      }
    });
    return variants;
  }, [loaded, material, hex, roughness]);
  useEffect(() => () => sourceVariants.forEach((surface) => surface.dispose()), [sourceVariants]);

  useLayoutEffect(() => {
    group.children.forEach((child, index) => {
      const source = loaded.children[index];
      if (!(child instanceof Mesh && source instanceof Mesh)) return;
      const variant = (original: Material) => sourceVariants.get(original) ?? original;
      child.material = material ?? (Array.isArray(source.material) ? source.material.map(variant) : variant(source.material));
    });
    gl.domElement.dataset.modelReady = "true";
    invalidate();
    return () => { delete gl.domElement.dataset.modelReady; };
  }, [group, loaded, material, sourceVariants, gl, invalidate]);

  useLayoutEffect(() => {
    const { min, max } = bounds;
    const centre = bounds.getCenter(new Vector3());
    const direction = homeDirection();
    const view = camera as PerspectiveCamera;
    const corners = cornersOf({ minX: min.x, minY: min.y, minZ: min.z, maxX: max.x, maxY: max.y, maxZ: max.z });
    const distance = fitDistance(view, centre, corners, direction, 4);
    view.position.copy(centre).addScaledVector(direction, distance);
    view.near = 0.01;
    view.far = 100;
    view.updateProjectionMatrix();
    controls.current?.target.copy(centre);
    controls.current?.update();
    invalidate();
  }, [bounds, camera, size, invalidate]);

  return <><primitive object={group} /><OrbitControls ref={controls} makeDefault minDistance={0.6} maxDistance={12} /></>;
}

export default function ProductModelStage(props: SceneProps) {
  const { t } = useI18n();
  const fallback = <p role="status" className="p-4 text-center text-sm text-muted-foreground">{t("editor.preview.loadError")}</p>;
  return (
    <div className={cn(
      "relative grid place-items-center overflow-hidden border border-border bg-secondary",
      props.compactMobile ? "aspect-[16/9] sticky top-[calc(var(--site-header-height)_+_0.5rem)] z-20 sm:static sm:aspect-square lg:aspect-square" : "aspect-square",
    )} data-testid="product-model-stage">
      <StageBoundary key={props.url} fallback={fallback}>
        <Canvas camera={{ fov: 37 }} gl={GL_SETTINGS} frameloop="demand" dpr={[1, 1.5]} fallback={fallback}>
          <ProceduralStudio />
          <ambientLight intensity={0.45} />
          <directionalLight position={[3, 5, 4]} intensity={1.4} />
          <Suspense fallback={null}><ModelScene {...props} /></Suspense>
        </Canvas>
      </StageBoundary>
    </div>
  );
}
