import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text());
  });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  const results = await page.evaluate(async () => {
    const THREE = await import("/node_modules/.vite/deps/three.js");
    const { buildStudioScene, disposeScene, STUDIO, BALANCED_CALIBRATION_STUDIO } = await import("/src/features/editor/lib/studioEnvironment.ts");
    const { TONE_MAPPING_EXPOSURE } = await import("/src/features/editor/lib/renderSettings.ts");
    const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, stencil: true });
    renderer.setSize(256, 256, false);
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = TONE_MAPPING_EXPOSURE;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    document.body.append(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.set(0, 0, 4);
    camera.lookAt(0, 0, 0);

    const pixel = () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 256;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(renderer.domElement, 0, 0);
      const offset = (128 * 256 + 128) * 4;
      return Array.from(context.getImageData(0, 0, 256, 256).data.slice(offset, offset + 3));
    };
    const render = (material, environment) => {
      const scene = new THREE.Scene();
      scene.background = new THREE.Color("#242426");
      if (environment) {
        const pmrem = new THREE.PMREMGenerator(renderer);
        const studio = buildStudioScene(environment);
        const target = pmrem.fromScene(studio, 0.02, 0.1, 500);
        scene.environment = target.texture;
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), material);
        scene.add(mesh);
        renderer.render(scene, camera);
        const value = pixel();
        target.dispose(); pmrem.dispose(); disposeScene(studio);
        mesh.geometry.dispose(); material.dispose();
        return value;
      }
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), material);
      scene.add(mesh);
      renderer.render(scene, camera);
      const value = pixel();
      mesh.geometry.dispose(); material.dispose();
      return value;
    };
    const gray = new THREE.Color().setHex(0x808080, THREE.SRGBColorSpace);
    const warmRed = new THREE.Color().setHex(0xc0392b, THREE.SRGBColorSpace);
    const outputs = {
      basicToneMapped: render(new THREE.MeshBasicMaterial({ color: gray.clone() }), null),
      basicLinearOutput: render(new THREE.MeshBasicMaterial({ color: gray.clone(), toneMapped: false }), null),
      basicToneMappedRed: render(new THREE.MeshBasicMaterial({ color: warmRed.clone() }), null),
      basicLinearOutputRed: render(new THREE.MeshBasicMaterial({ color: warmRed.clone(), toneMapped: false }), null),
      standardNoEnvironment: render(new THREE.MeshStandardMaterial({ color: gray.clone(), roughness: 0.3, metalness: 0 }), null),
      standardEditorStudio: render(new THREE.MeshStandardMaterial({ color: gray.clone(), roughness: 0.3, metalness: 0 }), STUDIO),
      standardNeutralStudio: render(new THREE.MeshStandardMaterial({ color: gray.clone(), roughness: 0.3, metalness: 0 }), BALANCED_CALIBRATION_STUDIO),
      standardEditorStudioRed: render(new THREE.MeshStandardMaterial({ color: warmRed.clone(), roughness: 0.3, metalness: 0 }), STUDIO),
      standardNeutralStudioRed: render(new THREE.MeshStandardMaterial({ color: warmRed.clone(), roughness: 0.3, metalness: 0 }), BALANCED_CALIBRATION_STUDIO),
    };
    const sphere = new THREE.Scene();
    sphere.background = new THREE.Color("#242426");
    const pmrem = new THREE.PMREMGenerator(renderer);
    const studio = buildStudioScene(STUDIO);
    const target = pmrem.fromScene(studio, 0.02, 0.1, 500);
    sphere.environment = target.texture;
    const proxyMaterial = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0.972, 0.96, 0.915), metalness: 1, roughness: 0.1,
    });
    const chromeProxy = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), proxyMaterial);
    sphere.add(chromeProxy);
    renderer.render(sphere, camera);
    outputs.silverSphereCenter = pixel();
    chromeProxy.geometry.dispose(); proxyMaterial.dispose();
    target.dispose(); pmrem.dispose(); disposeScene(studio); renderer.dispose();
    return outputs;
  });
  const closeRgb = (actual, expected, tolerance) => actual.every((value, index) => Math.abs(value - expected[index]) <= tolerance);
  assert.ok(closeRgb(results.basicLinearOutput, [128, 128, 128], 1), "unlit linear-to-sRGB output should preserve an sRGB #808080 swatch");
  assert.ok(closeRgb(results.basicLinearOutputRed, [192, 57, 43], 1), "unlit linear-to-sRGB output should preserve an sRGB #C0392B swatch");
  assert.ok(results.standardNoEnvironment.every(channel => channel <= 3), "the standard dielectric without illumination should remain black");
  assert.ok(results.standardEditorStudio.some(channel => channel > 50), "the Editor Studio PMREM should illuminate the dielectric");
  assert.ok(results.standardNeutralStudio.some(channel => channel > 50), "the Neutral PMREM should illuminate the dielectric");
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ results, browserErrors: errors }, null, 2));
} finally {
  await browser.close();
}
