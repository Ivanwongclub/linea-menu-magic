import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Vector3, type PerspectiveCamera } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/features/i18n/I18nProvider";
import { ProceduralStudio } from "../components/ProceduralStudio";
import { cornersOf, fitDistance, homeDirection } from "../lib/framing";
import { disposePreviewScene, loadPreviewModel, MODEL_FILE_ACCEPT, PreviewFileError, type PreviewModel } from "../lib/localModelPreview";
import { GL_SETTINGS } from "../lib/renderSettings";

function PreviewScene({ model, resetCount }: { model: PreviewModel; resetCount: number }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera, invalidate, size } = useThree();

  useLayoutEffect(() => {
    const { min, max } = model.bounds;
    const radius = model.bounds.getSize(new Vector3()).length() / 2;
    const centre = model.bounds.getCenter(new Vector3());
    const corners = cornersOf({ minX: min.x, maxX: max.x, minY: min.y, maxY: max.y, minZ: min.z, maxZ: max.z });
    const perspective = camera as PerspectiveCamera;
    const direction = homeDirection();
    const distance = fitDistance(perspective, centre, corners, direction, radius * 4);
    perspective.position.copy(centre).addScaledVector(direction, distance);
    perspective.near = distance / 1000;
    perspective.far = distance * 100;
    perspective.updateProjectionMatrix();
    if (controls.current) {
      controls.current.target.copy(centre);
      controls.current.minDistance = radius * 0.05;
      controls.current.maxDistance = distance * 10;
      controls.current.update();
    }
    invalidate();
  }, [camera, invalidate, model, resetCount, size]);

  return (
    <>
      <ProceduralStudio />
      <ambientLight intensity={0.6} />
      <directionalLight position={[3, 5, 4]} intensity={1.8} />
      <primitive object={model.scene} />
      <OrbitControls ref={controls} makeDefault />
    </>
  );
}

export default function LocalModelPreview() {
  const { t } = useI18n();
  const [files, setFiles] = useState<File[]>([]);
  const [model, setModel] = useState<PreviewModel | null>(null);
  const [error, setError] = useState<PreviewFileError | null>(null);
  const [resetCount, setResetCount] = useState(0);

  useEffect(() => {
    if (!files.length) return;
    let active = true;
    let loaded: PreviewModel | undefined;
    void loadPreviewModel(files).then((result) => {
      if (!active) {
        disposePreviewScene(result.scene);
        return;
      }
      loaded = result;
      setModel(result);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof PreviewFileError ? reason : new PreviewFileError("editor.preview.loadError"));
    });
    return () => {
      active = false;
      if (loaded) disposePreviewScene(loaded.scene);
    };
  }, [files]);

  return (
    <section className="mx-auto w-full max-w-7xl space-y-5 px-6 py-10 lg:px-8">
      <Link to="/designer-studio" className="text-sm underline underline-offset-4">{t("studioIntro.title")}</Link>
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("editor.preview.title")}</h1>
        <p id="preview-formats" className="text-sm text-muted-foreground">{t("editor.preview.formats")}</p>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          type="file"
          multiple
          accept={MODEL_FILE_ACCEPT}
          aria-label={t("editor.preview.chooseFiles")}
          aria-describedby="preview-formats"
          className="max-w-full text-sm file:mr-3 file:cursor-pointer file:border file:border-input file:bg-background file:px-3 file:py-2 file:text-sm file:font-medium file:text-foreground"
          onChange={(event) => {
            const selection = Array.from(event.currentTarget.files ?? []);
            if (!selection.length) return;
            setModel(null);
            setError(null);
            setFiles(selection);
            event.currentTarget.value = "";
          }}
        />
        {model && <Button variant="outline" onClick={() => setResetCount((count) => count + 1)}>{t("editor.preview.resetView")}</Button>}
      </div>
      <div className="relative grid h-[clamp(20rem,62vh,42rem)] place-items-center border border-border bg-secondary">
        {model ? (
          <Canvas
            camera={{ fov: 40 }}
            gl={GL_SETTINGS}
            dpr={[1, 1.5]}
            frameloop="demand"
            aria-label={model.name}
            fallback={<p className="p-6 text-sm" role="alert">{t("editor.preview.webgl")}</p>}
          >
            <PreviewScene model={model} resetCount={resetCount} />
          </Canvas>
        ) : (
          <p className="p-6 text-center text-sm text-muted-foreground" role={error ? "alert" : "status"}>
            {error ? t(error.key, { file: error.file ?? "" }) : t(files.length ? "editor.preview.loading" : "editor.preview.empty")}
          </p>
        )}
      </div>
      {model && <p className="break-all text-sm text-muted-foreground" role="status">{model.name}</p>}
    </section>
  );
}
