import { useLayoutEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { MathUtils, PerspectiveCamera, Spherical, Vector3 } from "three";
import { OrbitControls } from "three-stdlib";

type Point = [number, number, number];

export interface CameraPose {
  position: Point;
  target: Point;
  zoom: number;
}

export function cameraFromAngles(pose: CameraPose, yaw: number, pitch: number): CameraPose {
  const offset = new Vector3(...pose.position).sub(new Vector3(...pose.target));
  const angles = new Spherical(offset.length(), MathUtils.degToRad(90 - pitch), MathUtils.degToRad(yaw));
  return { ...pose, position: offset.setFromSpherical(angles).add(new Vector3(...pose.target)).toArray() };
}

export function cameraAngles(pose: CameraPose) {
  const { theta, phi } = new Spherical().setFromVector3(new Vector3(...pose.position).sub(new Vector3(...pose.target)));
  return { yaw: Math.round(MathUtils.radToDeg(theta)), pitch: Math.round(90 - MathUtils.radToDeg(phi)) };
}

export function homeCamera(sizeMm: number, coupon = false) {
  const framing = coupon ? 2.45 : 1.9;
  return cameraFromAngles({ position: [0, 0, sizeMm * framing], target: [0, 0, 0], zoom: 1 }, coupon ? 7 : 35, coupon ? -9 : 24);
}

export function CalibrationCamera({ pose, onChange, fitTallViewport = false }: { pose: CameraPose; onChange: (pose: CameraPose) => void; fitTallViewport?: boolean }) {
  const { camera, gl, invalidate, size } = useThree();
  const controlsRef = useRef<OrbitControls>();
  const applying = useRef(false);
  const fitFactor = useRef(1);
  const update = useRef(onChange);
  update.current = onChange;
  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const controls = new OrbitControls(camera, gl.domElement);
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.minDistance = 3;
    controls.maxDistance = 700;
    controls.minPolarAngle = 0.02;
    controls.maxPolarAngle = Math.PI - 0.02;
    controlsRef.current = controls;
    const change = () => {
      invalidate();
      if (applying.current) return;
      const target = controls.target.clone();
      const normalizedPosition = camera.position.clone().sub(target).divideScalar(fitFactor.current).add(target);
      update.current({ position: normalizedPosition.toArray(), target: target.toArray(), zoom: camera.zoom });
    };
    controls.addEventListener("change", change);
    return () => {
      controls.removeEventListener("change", change);
      controls.dispose();
      controlsRef.current = undefined;
    };
  }, [camera, gl, invalidate]);
  useLayoutEffect(() => {
    const controls = controlsRef.current;
    if (!controls || !(camera instanceof PerspectiveCamera)) return;
    applying.current = true;
    controls.target.fromArray(pose.target);
    // Keep the calibrated camera pose stable while widening the framing only
    // for narrow previews, including A/B and full-screen inspection. The stored pose remains
    // normalized, so leaving focus mode restores the exact prior camera.
    fitFactor.current = fitTallViewport && size.height > size.width ? size.height / Math.max(size.width, 1) : 1;
    camera.position.fromArray(pose.position);
    camera.position.sub(controls.target).multiplyScalar(fitFactor.current).add(controls.target);
    camera.zoom = pose.zoom;
    camera.updateProjectionMatrix();
    controls.update();
    applying.current = false;
    invalidate();
  }, [camera, pose, invalidate, size.width, size.height, fitTallViewport]);
  useFrame(() => {
    if (camera instanceof PerspectiveCamera && controlsRef.current) {
      gl.domElement.dataset.cameraPose = JSON.stringify({
        position: camera.position.toArray(), target: controlsRef.current.target.toArray(), zoom: camera.zoom,
      });
    }
  });
  return null;
}
