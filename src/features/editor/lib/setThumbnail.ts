import { Box3, Group, HalfFloatType, Mesh, OrthographicCamera, Scene, Vector3, WebGLRenderTarget, type WebGLRenderer } from "three";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

// Share the editor's real mesh buffers, calibrated shaders, environment and output
// transform. Render offscreen so the editor camera and export tree never change.
export function drawSetThumbnail(canvas:HTMLCanvasElement, meshes:Mesh[], indices:number[],
  gl:WebGLRenderer, studio:Scene) {
  const ctx = canvas.getContext("2d");
  if (!ctx || !indices.length || gl.getContext().isContextLost()) return;
  const {width,height} = canvas;
  const scene = new Scene();
  scene.environment = studio.environment;
  scene.environmentRotation.copy(studio.environmentRotation);
  const group = new Group();
  const bounds = new Box3();
  for (const i of indices) {
    const source = meshes[i];
    if (!source) continue;
    if (!source.geometry.boundingBox) source.geometry.computeBoundingBox();
    bounds.union(source.geometry.boundingBox!);
    group.add(new Mesh(source.geometry,source.material));
  }
  if (bounds.isEmpty()) return;
  scene.add(group);
  const centre = bounds.getCenter(new Vector3());
  group.rotation.set(.24,-.48,0);
  group.position.copy(centre).negate().applyQuaternion(group.quaternion);
  group.updateMatrix();
  const size = bounds.applyMatrix4(group.matrix).getSize(new Vector3());
  const half = Math.max(size.x*height/width,size.y,.001)*.56;
  const camera = new OrthographicCamera(-half*width/height,half*width/height,half,-half,.01,5000);
  camera.position.z = 2000;
  const hdr = new WebGLRenderTarget(width,height,{type:HalfFloatType,samples:2});
  const output = new WebGLRenderTarget(width,height);
  const pass = new OutputPass();
  const previous = gl.getRenderTarget();
  const alpha = gl.getClearAlpha();
  const auto = gl.autoClear;
  try {
    gl.autoClear = true;
    gl.setClearAlpha(0);
    gl.setRenderTarget(hdr);
    gl.render(scene,camera);
    pass.render(gl,output,hdr,0,false);
    const pixels = new Uint8Array(width*height*4);
    gl.readRenderTargetPixels(output,0,0,width,height,pixels);
    const image = ctx.createImageData(width,height);
    const stride = width*4;
    for(let y=0;y<height;y++) image.data.set(pixels.subarray(y*stride,(y+1)*stride),(height-y-1)*stride);
    ctx.putImageData(image,0,0);
  } finally {
    gl.setRenderTarget(previous);
    gl.setClearAlpha(alpha);
    gl.autoClear = auto;
    hdr.dispose();output.dispose();pass.dispose();
  }
}
