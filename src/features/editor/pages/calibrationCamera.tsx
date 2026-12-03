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
  return cameraFromAngles({ position: [0, 0, sizeMm * 2.45], target: [0, 0, 0], zoom: 1 }, coupon ? 7 : 35, coupon ? -9 : 24);
}

export function CalibrationCamera({ pose, onChange }: { pose: CameraPose; onChange: (pose: CameraPose) => void }) {
  const { camera, gl, invalidate } = useThree();
  const controlsRef = useRef<OrbitControls>();
  const applying = useRef(false);
  const update = useRef(onChange);
  update.current = onChange;
  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const controls = new OrbitControls(camera, gl.domElement);
    controls.enablePan = false;
    controls.minDistance = 3;
    controls.maxDistance = 700;
    controls.minPolarAngle = 0.02;
    controls.maxPolarAngle = Math.PI - 0.02;
    controlsRef.current = controls;
    const change = () => {
      invalidate();
      if (applying.current) return;
      update.current({ position: camera.position.toArray(), target: controls.target.toArray(), zoom: camera.zoom });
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
    camera.position.fromArray(pose.position);
    controls.target.fromArray(pose.target);
    camera.zoom = pose.zoom;
    camera.updateProjectionMatrix();
    controls.update();
    applying.current = false;
    invalidate();
  }, [camera, pose, invalidate]);
  useFrame(() => {
    if (camera instanceof PerspectiveCamera && controlsRef.current) {
      gl.domElement.dataset.cameraPose = JSON.stringify({
        position: camera.position.toArray(), target: controlsRef.current.target.toArray(), zoom: camera.zoom,
      });
    }
  });
  return null;
}
