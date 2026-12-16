import { useRef, useState, type PointerEvent } from "react";
import { Html } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useI18n } from "@/features/i18n/I18nProvider";
import { useEditorStore } from "../../store/useEditorStore";
import { ContourEditor } from "./ContourEditor";
import { scaleContour, decodeRuns, encodeRuns, lassoHits } from "../../lib/zones";
import { sourceFace, type ModelPart } from "../../lib/modelParts";
import type { Zone } from "../../lib/recipe";

type Point = [number, number];

// Render only visible product meshes with depth testing. Vertex IDs use the
// same unshared triangle vertices as zoneIndex, even after BVH index sorting.
function pickFaces(gl: THREE.WebGLRenderer, camera: THREE.Camera, parts: ModelPart[], meshes: THREE.Mesh[], mask: ImageData, contour: boolean, preview?: HTMLCanvasElement) {
  const { width, height, data } = mask;
  const target = new THREE.WebGLRenderTarget(width, height);
  const scene = new THREE.Scene();
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, blending: THREE.NoBlending, glslVersion: THREE.GLSL3,
    uniforms: { base: { value: 0 } },
    vertexShader: `uniform int base;
      flat out uint face;
      void main() {
        face = uint(base + gl_VertexID / 3 + 1);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader: `flat in highp uint face;
      out vec4 idColour;
      void main() {
        idColour = vec4(uvec4(face, face>>8u, face>>16u, face>>24u) & uvec4(255u)) / 255.0;
      }`,
  });
  const ranges: { start: number; part: ModelPart }[] = [];
  let total = 0;
  for (const [i, mesh] of meshes.entries()) {
    const part = parts[i];
    if (!mesh.visible || !part) continue;
    const start = total;
    ranges.push({ start, part });
    total += mesh.geometry.getAttribute("position").count / 3;
    const proxy = new THREE.Mesh(mesh.geometry, material);
    proxy.frustumCulled = false;
    proxy.matrixAutoUpdate = false;
    proxy.matrix.copy(mesh.matrixWorld);
    proxy.onBeforeRender = () => {
      material.uniforms.base.value = start;
      material.uniformsNeedUpdate = true;
    };
    scene.add(proxy);
  }
  const previous = gl.getRenderTarget(), colour = gl.getClearColor(new THREE.Color()), alpha = gl.getClearAlpha();
  const pixels = new Uint8Array(width * height * 4);
  try {
    gl.setRenderTarget(target);
    gl.setClearColor(0, 0);
    gl.clear();
    gl.render(scene, camera);
    if (preview) {
      const shade = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
      try {
        scene.overrideMaterial = shade;
        gl.clear();
        gl.render(scene, camera);
        gl.readRenderTargetPixels(target, 0, 0, width, height, pixels);
        const ctx = preview.getContext("2d")!;
        const image = ctx.createImageData(width, height);
        for (let i = 0; i < width * height; i++) {
          const offset = ((height - 1 - Math.floor(i / width)) * width + i % width) * 4;
          if (!pixels[offset + 3]) continue;
          const light = 75 + .32 * pixels[offset+1] - .25 * pixels[offset] + .32 * pixels[offset+2];
          image.data.set([light, light+7, light+12, 255], i*4);
        }
        ctx.putImageData(image,0,0);
        return [];
      } finally { shade.dispose(); }
    }
    gl.readRenderTargetPixels(target, 0, 0, width, height, pixels);
  } finally {
    gl.setRenderTarget(previous);
    gl.setClearColor(colour, alpha);
    target.dispose();
    material.dispose();
  }
  const hits = lassoHits(pixels, data, width, height, contour).filter(i => i < total).sort((a,b) => a-b);
  let group = 0;
  return hits.map(i => {
    while (ranges[group+1]?.start <= i) group++;
    return sourceFace(ranges[group].part, i - ranges[group].start);
  });
}

export function ZoneLasso({ zone, parts, meshes, subtract }: { zone: Zone; parts: ModelPart[]; meshes: THREE.Mesh[]; subtract: boolean }) {
  const { gl, camera, size } = useThree();
  const editing = useEditorStore(s => s.zoneTool === "edit");
  const contour = useEditorStore(s => s.zoneTool === "contour");
  const en = useI18n().language === "en";
  const points = useRef<Point[]>([]);
  const [message, setMessage] = useState("");
  const scale = Math.min(2, 1600 / Math.max(size.width,size.height));
  function draw(e: PointerEvent<HTMLCanvasElement>, finish = false) {
    const el = e.currentTarget;
    if (!el.hasPointerCapture(e.pointerId)) return;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) * el.width / rect.width;
    const y = (e.clientY - rect.top) * el.height / rect.height;
    const path = points.current;
    path.push([x,y]);
    const ctx = el.getContext("2d")!;
    ctx.clearRect(0,0,el.width,el.height);
    ctx.beginPath();
    for (const [a,b] of path) ctx.lineTo(a,b);
    ctx.closePath();
    ctx.fillStyle = finish ? "white" : subtract ? "#ed75463d" : "#16bb9844";
    ctx.fill("evenodd");
    if (!finish) {
      ctx.lineWidth = 2 * scale;
      ctx.strokeStyle = subtract ? "#ff7143" : "#00ab8b";
      ctx.stroke();
      return;
    }
    const mask = ctx.getImageData(0,0,el.width,el.height);
    ctx.clearRect(0,0,el.width,el.height);
    const hits = path.length > 3 ? pickFaces(gl, camera, parts, meshes, mask, contour) : [];
    if (!hits.length) return setMessage(en ? "No faces selected · try a larger loop" : "未選中表面，請放大圈選範圍");
    const faces = new Set(decodeRuns(zone.faces ?? []));
    for (const hit of hits) subtract ? faces.delete(hit) : faces.add(hit);
    const state = useEditorStore.getState();
    if (contour) {
      const count = Math.min(64, path.length);
      const matrix = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).toArray();
      const points = Array.from({length:count}, (_,i): Point => {
        const [x,y] = path[Math.floor(i*path.length/count)];
        return [2*x/el.width-1, 1-2*y/el.height];
      });
      state.updateZone(zone.id, { faces: encodeRuns(hits), contour: { matrix, points, aspect: el.width / el.height, size: state.modelSizeMm ?? undefined } });
    } else state.updateZone(zone.id, { faces: encodeRuns(faces), contour: undefined });
    if (!state.zoneDraft) state.commit();
  }
  if (editing && zone.contour) {
    const saved = scaleContour(zone.contour, useEditorStore.getState().modelSizeMm);
    const view = new THREE.Camera();
    view.projectionMatrix.fromArray(saved.matrix);
    view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
    const close = () => useEditorStore.getState().setPaintZone(null);
    return <Html fullscreen zIndexRange={[14,14]}>
      <ContourEditor en={en} initial={saved.points} aspect={saved.aspect ?? size.width / size.height}
        cancel={close} renderModel={canvas => pickFaces(gl, view, parts, meshes,
          new ImageData(canvas.width, canvas.height), true, canvas)}
        apply={(points,mask) => {
          const hits = pickFaces(gl, view, parts, meshes, mask, true);
          if (!hits.length) return false;
          const state = useEditorStore.getState();
          state.updateZone(zone.id, { faces: encodeRuns(hits), contour: { ...saved, points } });
          if (!state.zoneDraft) state.commit();
          close();
          return true;
        }} />
    </Html>;
  }
  return <Html fullscreen zIndexRange={[14,14]}>
    <canvas data-testid="zone-lasso" width={Math.round(size.width*scale)} height={Math.round(size.height*scale)}
      style={{ width:size.width, height:size.height, touchAction:"none", cursor:"crosshair" }}
      onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}
      onPointerDown={e => {
        e.stopPropagation();
        if (!e.isPrimary || e.button !== 0) return;
        setMessage("");
        points.current = [];
        e.currentTarget.setPointerCapture(e.pointerId);
        draw(e);
      }} onPointerMove={e => { e.stopPropagation(); draw(e); }} onPointerUp={e => { e.stopPropagation(); draw(e,true); }}
      onPointerCancel={e => e.currentTarget.getContext("2d")?.clearRect(0,0,e.currentTarget.width,e.currentTarget.height)} />
    <div role="status" className="pointer-events-none absolute left-16 top-3 rounded bg-black/75 px-3 py-2 text-xs text-white">
      {message || (contour ? (en ? "Draw a new outline" : "繪畫新輪廓") : subtract ? (en ? "Draw to subtract" : "圈選移除") : (en ? "Draw to select visible faces" : "圈選可見表面"))}
    </div>
  </Html>;
}
