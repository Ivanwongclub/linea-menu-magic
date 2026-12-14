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
    const { buildStudioScene, disposeScene, STUDIO } = await import("/src/features/editor/lib/studioEnvironment.ts");
    const { GL_SETTINGS, CAMERA_AZIMUTH_DEG, CAMERA_ELEVATION_DEG } = await import("/src/features/editor/lib/renderSettings.ts");
    const { fitDistance, cornersOf, homeDirection } = await import("/src/features/editor/lib/framing.ts");
    const { solidCalibrationSample } = await import("/src/features/editor/pages/calibrationGeometry.ts");
    const { homeCamera } = await import("/src/features/editor/pages/calibrationCamera.tsx");
    const { colourMaterial } = await import("/src/features/editor/lib/finishMaterial.ts");
    const { compileMaterial } = await import("/src/features/editor/lib/materials/compileMaterial.ts");
    const { prepareMaterialSurface } = await import("/src/features/editor/lib/materials/surfaceFrame.ts");
    const { prepareVolumeFixture } = await import("/src/features/editor/lib/materials/curvedFixture.ts");
    const { COPPER_RECIPE } = await import("/src/features/editor/lib/materials/copperFixture.ts");

    const renderer = new THREE.WebGLRenderer({ ...GL_SETTINGS, antialias: false, preserveDrawingBuffer: true, stencil: true });
    const width = 512, height = 334;
    renderer.setSize(width, height, false);
    document.body.append(renderer.domElement);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const studio = buildStudioScene(STUDIO);
    const environment = pmrem.fromScene(studio, 0.02, 0.1, 500);
    const aspect = width / height;
    const background = new THREE.Color("#242426");
    const unitSurface = { halfSizeMm: new THREE.Vector2(1, 1), centreMm: new THREE.Vector2() };

    const poseDirection = (yaw, pitch) => {
      const yawRad = THREE.MathUtils.degToRad(yaw);
      const pitchRad = THREE.MathUtils.degToRad(pitch);
      return new THREE.Vector3(Math.cos(pitchRad) * Math.sin(yawRad), Math.sin(pitchRad), Math.cos(pitchRad) * Math.cos(yawRad));
    };
    const materialFor = (hex, mode) => {
      if (mode === "editor-colourMaterial") return colourMaterial(hex);
      const recipe = {
        ...COPPER_RECIPE, baseColour: hex, conductorF0: undefined, metalness: 0, roughness: 0.3,
        tone: 0, brushMode: "off", anisotropy: 0, grooveDepth: 0, grainStrength: 0,
        microRoughness: 0, oxideCoverage: 0, clearcoat: 0,
      };
      return recipe;
    };
    const legacyGeometry = () => {
      // Matches discObj(96, 7.5, 0.5): 15 mm diameter × 1 mm thick, front normal +Z.
      return new THREE.CylinderGeometry(7.5, 7.5, 1, 96, 1, false).rotateX(Math.PI / 2);
    };
    const legacyCamera = (geometry, yaw, pitch) => {
      const box = new THREE.Box3().setFromBufferAttribute(geometry.getAttribute("position"));
      const centre = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const corners = cornersOf({ minX: box.min.x, maxX: box.max.x, minY: box.min.y, maxY: box.max.y, minZ: box.min.z, maxZ: box.max.z });
      const camera = new THREE.PerspectiveCamera(35, aspect, 0.01, 2000);
      const direction = poseDirection(yaw, pitch);
      const distance = fitDistance(camera, centre, corners, direction, Math.max(size.length(), 1) * 2);
      camera.position.copy(centre).addScaledVector(direction, distance);
      camera.lookAt(centre);
      camera.updateProjectionMatrix();
      return { camera, distance };
    };
    const labParts = () => {
      const parts = solidCalibrationSample(false);
      const frontSurface = prepareMaterialSurface(parts.front, new THREE.Matrix4(), 1.5);
      if (!frontSurface) throw new Error("Lab disc front could not be prepared for planar mapping");
      const edge = prepareVolumeFixture(parts.edge);
      const rear = prepareVolumeFixture(parts.rear);
      parts.front.dispose(); parts.edge.dispose(); parts.rear.dispose();
      return [
        { geometry: frontSurface.geometry, surface: frontSurface, mapping: "planar" },
        { geometry: edge, surface: unitSurface, mapping: "volume" },
        { geometry: rear, surface: unitSurface, mapping: "volume" },
      ];
    };
    const readPixels = () => {
      const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      context.canvas.width = width; context.canvas.height = height;
      context.drawImage(renderer.domElement, 0, 0);
      const { data } = context.getImageData(0, 0, width, height);
      const samplePatch = [];
      for (let y = height / 2 - 2; y <= height / 2 + 2; y++) {
        for (let x = width / 2 - 2; x <= width / 2 + 2; x++) {
          const i = (Math.floor(y) * width + Math.floor(x)) * 4;
          samplePatch.push([data[i], data[i + 1], data[i + 2]]);
        }
      }
      const median = samples => [0, 1, 2].map(channel => samples.map(rgb => rgb[channel]).sort((a, b) => a - b)[Math.floor(samples.length / 2)]);
      const centerIndex = (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4;
      const materialPixels = [];
      for (let i = 0; i < data.length; i += 4) {
        if (Math.abs(data[i] - 36) + Math.abs(data[i + 1] - 36) + Math.abs(data[i + 2] - 38) > 18) materialPixels.push([data[i], data[i + 1], data[i + 2]]);
      }
      return {
        centerPixel: Array.from(data.slice(centerIndex, centerIndex + 3)),
        center5x5Median: median(samplePatch),
        renderedSubjectMedian: median(materialPixels),
        subjectPixelCount: materialPixels.length,
      };
    };
    const run = ({ hex, geometryKind, cameraKind, materialKind }) => {
      const scene = new THREE.Scene();
      scene.background = background;
      scene.environment = environment.texture;
      let parts;
      let camera;
      let distance;
      if (geometryKind === "legacy-obj") {
        const geometry = legacyGeometry();
        const yaw = cameraKind === "legacy-editor-fit" ? CAMERA_AZIMUTH_DEG : 35;
        const pitch = cameraKind === "legacy-editor-fit" ? CAMERA_ELEVATION_DEG : 24;
        ({ camera, distance } = legacyCamera(geometry, yaw, pitch));
        parts = [{ geometry, surface: undefined, mapping: "direct" }];
      } else {
        parts = labParts();
        const pose = homeCamera(30);
        camera = new THREE.PerspectiveCamera(35, aspect, 0.03, 1200);
        camera.position.fromArray(pose.position); camera.lookAt(new THREE.Vector3(...pose.target)); camera.updateProjectionMatrix();
        distance = camera.position.length();
      }
      for (const part of parts) {
        const material = materialKind === "lab-shared-compiler" && part.mapping !== "direct"
          ? compileMaterial(materialFor(hex, "recipe"), part.surface, part.mapping)
          : materialFor(hex, "editor-colourMaterial");
        scene.add(new THREE.Mesh(part.geometry, material));
      }
      renderer.render(scene, camera);
      const pixels = readPixels();
      scene.traverse(object => {
        const mesh = object;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
      });
      return { hex, geometry: geometryKind, camera: cameraKind, material: materialKind, fittedDistanceMm: Number(distance.toFixed(3)), ...pixels };
    };

    const cases = [];
    for (const hex of ["#808080", "#C0392B"]) {
      cases.push(run({ hex, geometryKind: "legacy-obj", cameraKind: "legacy-editor-fit", materialKind: "editor-colourMaterial" }));
      cases.push(run({ hex, geometryKind: "legacy-obj", cameraKind: "lab-angles-fit", materialKind: "editor-colourMaterial" }));
      cases.push(run({ hex, geometryKind: "lab-30mm-bevel-disc", cameraKind: "lab-homeCamera", materialKind: "editor-colourMaterial" }));
      cases.push(run({ hex, geometryKind: "lab-30mm-bevel-disc", cameraKind: "lab-homeCamera", materialKind: "lab-shared-compiler" }));
    }
    renderer.dispose(); environment.dispose(); pmrem.dispose(); disposeScene(studio);
    return {
      renderer: { ...GL_SETTINGS, threeRevision: THREE.REVISION, studio: "original shared STUDIO PMREM", canvas: `${width}x${height}` },
      cameraContracts: { legacy: { azimuthDeg: CAMERA_AZIMUTH_DEG, elevationDeg: CAMERA_ELEVATION_DEG, framing: "fitDistance at 60% viewport fill" }, lab: { ...homeCamera(30), azimuthDeg: 35, elevationDeg: 24 } },
      geometryContracts: { legacy: "15 mm diameter × 1 mm OBJ disc analogue", lab: "30 mm real beveled calibration disc" },
      cases,
    };
  });
  assert.equal(results.cases.length, 8);
  assert.ok(results.cases.every(result => result.subjectPixelCount > 1000), "all controlled fixtures should occupy measurable pixels");
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ ...results, browserErrors: errors }, null, 2));
} finally {
  await browser.close();
}
