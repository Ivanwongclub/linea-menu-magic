import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Color, HalfFloatType, NormalBlending, ShaderMaterial, Vector2, WebGLRenderTarget, type Object3D } from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { OutlinePass } from "three/examples/jsm/postprocessing/OutlinePass.js";

interface SelectionOutlinePassProps {
  selectedObjects: Object3D[];
  enabled: boolean;
  artwork?: boolean;
}

const OVERLAY_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const OVERLAY_FRAGMENT = /* glsl */ `
  uniform sampler2D outlineTexture;
  varying vec2 vUv;
  void main() {
    gl_FragColor = texture2D(outlineTexture, vUv);
    #include <colorspace_fragment>
  }
`;

/**
 * Three's depth-aware screen-space outline, composited as a transparent overlay
 * after the regular editor render so selection cannot change material colour.
 */
export function SelectionOutlinePass({ selectedObjects, enabled, artwork }: SelectionOutlinePassProps) {
  const { camera, gl, scene, size } = useThree();
  const pipeline = useMemo(() => {
    const drawingBufferSize = gl.getDrawingBufferSize(new Vector2());
    const target = new WebGLRenderTarget(drawingBufferSize.x, drawingBufferSize.y, {
      type: HalfFloatType,
      depthBuffer: false,
      stencilBuffer: false,
    });
    target.texture.name = "EditorSelectionOutline.overlay";
    target.texture.generateMipmaps = false;

    const outlinePass = new OutlinePass(drawingBufferSize, scene, camera, []);
    outlinePass.renderToScreen = false;
    outlinePass.visibleEdgeColor.set(artwork ? "#00ffd9" : "#ffffff");
    outlinePass.hiddenEdgeColor.set("#000000");
    outlinePass.edgeStrength = artwork ? 2.2 : 0.25;
    outlinePass.edgeThickness = artwork ? 1.5 : 1;
    outlinePass.edgeGlow = 0;
    outlinePass.downSampleRatio = 2;
    // OutlinePass normally draws occluded edges in a second colour. For the
    // editor selection cue, discard those samples so foreground materials
    // remain untouched and only visible contours are composited.
    const edgeShader = outlinePass.edgeDetectionMaterial.fragmentShader;
    const visibilityBranch = "vec3 edgeColor = 1.0 - visibilityFactor > 0.001 ? visibleEdgeColor : hiddenEdgeColor;";
    const edgeOutput = "gl_FragColor = vec4(edgeColor, 1.0) * vec4(d);";
    if (!edgeShader.includes(visibilityBranch) || !edgeShader.includes(edgeOutput)) {
      throw new Error("Three.js OutlinePass visibility shader is incompatible with the editor selection contour.");
    }
    outlinePass.edgeDetectionMaterial.fragmentShader = edgeShader
      .replace(visibilityBranch, "vec3 edgeColor = visibleEdgeColor;")
      .replace(edgeOutput, "gl_FragColor = vec4(edgeColor, 1.0) * vec4(d * (1.0 - visibilityFactor));");
    outlinePass.edgeDetectionMaterial.needsUpdate = true;

    const overlayMaterial = new ShaderMaterial({
      uniforms: { outlineTexture: { value: target.texture } },
      vertexShader: OVERLAY_VERTEX,
      fragmentShader: OVERLAY_FRAGMENT,
      transparent: true,
      blending: NormalBlending,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const quad = new FullScreenQuad(overlayMaterial);
    return { target, outlinePass, overlayMaterial, quad };
  }, [camera, gl, scene, artwork]);

  useEffect(() => {
    const drawingBufferSize = gl.getDrawingBufferSize(new Vector2());
    pipeline.target.setSize(drawingBufferSize.x, drawingBufferSize.y);
    pipeline.outlinePass.setSize(drawingBufferSize.x, drawingBufferSize.y);
  }, [gl, pipeline, size.height, size.width]);

  useEffect(() => () => {
    pipeline.outlinePass.dispose();
    pipeline.target.dispose();
    pipeline.overlayMaterial.dispose();
    pipeline.quad.dispose();
  }, [pipeline]);

  useFrame(({ gl: renderer, scene: frameScene, camera: frameCamera }, delta) => {
    renderer.render(frameScene, frameCamera);
    if (!enabled || selectedObjects.length === 0) return;

    pipeline.outlinePass.selectedObjects = selectedObjects;
    const previousTarget = renderer.getRenderTarget();
    const clearColour = renderer.getClearColor(new Color());
    const clearAlpha = renderer.getClearAlpha();
    const autoClear = renderer.autoClear;
    try {
      renderer.setRenderTarget(pipeline.target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, true);
      pipeline.outlinePass.render(renderer, pipeline.target, pipeline.target, delta, false);
      renderer.setRenderTarget(null);
      renderer.autoClear = false;
      pipeline.quad.render(renderer);
    } finally {
      renderer.autoClear = autoClear;
      renderer.setClearColor(clearColour, clearAlpha);
      renderer.setRenderTarget(previousTarget);
    }
  }, 1);

  return null;
}
