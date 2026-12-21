import type { OrbitControls as Controls } from "three-stdlib";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Box3, Sphere, type Group } from "three";
import { RotateCcw } from "lucide-react";
import { BALANCED_CALIBRATION_STUDIO } from "../lib/studioEnvironment";
import { GL_SETTINGS } from "../lib/renderSettings";
import { ProceduralStudio } from "./ProceduralStudio";

export function ExportPreview({
  content,
  decoded,
  en,
  host,
  display,
}: {
  display: boolean;
  content: Group;
  decoded?: Group;
  en: boolean;
  host: RefObject<HTMLDivElement>;
}) {
  const [reset, setReset] = useState(0);
  const [angle, setAngle] = useState(0);
  const [aspect, setAspect] = useState(1);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect: r }]) => {
      if (r.height) setAspect(r.width / r.height);
    });
    observer.observe(panel.current!);
    return () => observer.disconnect();
  }, []);
  const sphere = useMemo(() => new Box3().setFromObject(content).getBoundingSphere(new Sphere()), [content]);
  const r = Math.max(0.001, sphere.radius);
  const distance = (1.08 * r) / Math.sin(Math.atan(Math.tan(Math.PI / 12) * Math.min(1, aspect)));
  const centre = sphere.center;
  const positionControls = useCallback(
    (ctrl: Controls | null) => {
      if (!ctrl) return;
      ctrl.object.position.copy(centre);
      ctrl.object.position.x += distance * Math.sin(angle);
      ctrl.object.position.z += distance * Math.cos(angle);
      ctrl.target.copy(centre);
      ctrl.update();
    },
    [centre, angle, distance],
  );
  return (
    <div ref={panel} className="relative h-full w-full bg-[#efefec]" data-testid="export-preview">
      <div ref={host} className="absolute inset-0">
        <Canvas
          dpr={[1, 1.5]}
          frameloop="demand"
          gl={{ ...GL_SETTINGS, antialias: true, preserveDrawingBuffer: true }}
          camera={{ fov: 30, near: r / 1000, far: 100 * r }}
          onCreated={({ gl }) => Object.assign(gl, GL_SETTINGS)}
        >
          <color attach="background" args={["#efefec"]} />
          <ProceduralStudio config={display ? BALANCED_CALIBRATION_STUDIO : undefined} />
          <primitive object={decoded ?? content} dispose={null} />
          <OrbitControls
            key={reset}
            makeDefault
            enableDamping={false}
            enablePan={false}
            minDistance={r * 0.1}
            maxDistance={r * 35}
            target={centre}
            ref={positionControls}
          />
        </Canvas>
      </div>
      <div className="absolute left-4 top-4 rounded-md bg-white/90 px-3 py-2 text-xs font-medium text-teal-950">
        {decoded ? "GLB" : en ? "Editor" : "編輯器"}
      </div>
      <div className="absolute bottom-4 right-4 flex gap-1 rounded-lg bg-white p-1 text-xs shadow-sm">
        <button
          type="button"
          className="flex items-center gap-1 rounded px-3 py-2 hover:bg-stone-100"
          onClick={() => {
            setAngle(0);
            setReset((x) => x + 1);
          }}
        >
          <RotateCcw size={13} />
          {en ? "Front" : "正面"}
        </button>
        <button
          type="button"
          data-testid="preview-angle"
          className="rounded px-3 py-2 hover:bg-stone-100"
          onClick={() => {
            setAngle((24 * Math.PI) / 180);
            setReset((x) => x + 1);
          }}
        >
          {en ? "Angle" : "斜角"} 24°
        </button>
        <button
          type="button"
          className="rounded px-3 py-2 hover:bg-stone-100"
          onClick={() => {
            setAngle(Math.PI);
            setReset((x) => x + 1);
          }}
        >
          {en ? "Back" : "背面"}
        </button>
      </div>
    </div>
  );
}
