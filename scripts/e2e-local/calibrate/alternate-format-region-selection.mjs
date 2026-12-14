import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { Buffer } from "node:buffer";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { zipSync } from "fflate";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/06/wincyc-alternate-format-selection";
const slug = "alternate-format-fixture";
const productId = "alternate-format-product";
const product = {
  id: productId, slug, name: "Alternate Format Fixture", item_code: "E2E-ALT-FORMAT",
  model_storage_path: "primary.stl", model_scale_status: "confirmed", model_scale_factor: 1,
  model_scale_reference_variant_id: "size-alt", material: { is_metal: false }, default_finish_id: null,
  model_branding_groups: [], model_branding_reference: null,
  product_size_variants: [{ id: "size-alt", size_primary_mm: 20, is_default: true, sort_order: 0 }], product_colours: [],
};
const alternateFormats = ["glb", "obj"].map(format => ({
  product_id: productId, format, storage_path: format === "glb" ? "alternate.glb" : "alternate.obj.zip",
  primary_storage_path: "primary.stl", raw_primary: 20, scale_factor: 1,
}));

function makePartsScene() {
  const scene = new THREE.Group();
  const left = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 4), new THREE.MeshStandardMaterial({ name: "Brass", color: "#b87333", metalness: 0.8, roughness: 0.3 }));
  left.name = "Left Brass Region";
  left.position.x = -6;
  const right = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 4), new THREE.MeshStandardMaterial({ name: "Enamel", color: "#e8e3d8", metalness: 0, roughness: 0.2 }));
  right.name = "Right Enamel Region";
  right.position.x = 6;
  scene.add(left, right);
  scene.updateMatrixWorld(true);
  return scene;
}

async function makeGlb(scene) {
  const priorReader = globalThis.FileReader;
  const priorProgress = globalThis.ProgressEvent;
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) { blob.arrayBuffer().then(value => { this.result = value; this.onload?.({ target: this }); this.onloadend?.({ target: this }); }).catch(error => this.onerror?.(error)); }
    readAsDataURL(blob) { blob.arrayBuffer().then(value => { this.result = `data:${blob.type};base64,${Buffer.from(value).toString("base64")}`; this.onload?.({ target: this }); this.onloadend?.({ target: this }); }).catch(error => this.onerror?.(error)); }
  };
  globalThis.ProgressEvent ??= class { constructor(type, init = {}) { this.type = type; Object.assign(this, init); } };
  try { return Buffer.from(await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: true })); }
  finally {
    if (priorReader === undefined) delete globalThis.FileReader; else globalThis.FileReader = priorReader;
    if (priorProgress === undefined) delete globalThis.ProgressEvent; else globalThis.ProgressEvent = priorProgress;
  }
}

function makeObjBundle() {
  const vertices = [];
  const faces = [];
  const materials = ["Brass", "Enamel"];
  const centres = [-6, 6];
  for (let box = 0; box < centres.length; box++) {
    const base = vertices.length + 1;
    const x = centres[box];
    vertices.push([x - 4, -2, -2], [x + 4, -2, -2], [x + 4, 2, -2], [x - 4, 2, -2], [x - 4, -2, 2], [x + 4, -2, 2], [x + 4, 2, 2], [x - 4, 2, 2]);
    faces.push({ name: box === 0 ? "Left_Brass_Region" : "Right_Enamel_Region", material: materials[box], indices: [[4, 3, 2, 1], [5, 6, 7, 8], [1, 2, 6, 5], [2, 3, 7, 6], [3, 4, 8, 7], [4, 1, 5, 8]].map(face => face.map(index => index + base - 1)) });
  }
  const lines = vertices.map(([x, y, z]) => `v ${x} ${y} ${z}`);
  for (const face of faces) {
    lines.push(`o ${face.name}`, `usemtl ${face.material}`);
    for (const indices of face.indices) lines.push(`f ${indices.join(" ")}`);
  }
  const obj = `${lines.join("\n")}\n`;
  const mtl = "newmtl Brass\nKd 0.72 0.32 0.08\nPm 0.8\nPr 0.3\nnewmtl Enamel\nKd 0.9 0.87 0.8\nPm 0\nPr 0.2\n";
  return Buffer.from(zipSync({ "alternate.obj": Buffer.from(obj), "alternate.mtl": Buffer.from(mtl) }, { level: 0 }));
}

await mkdir(evidence, { recursive: true });
const scene = makePartsScene();
const alternateGlb = await makeGlb(scene);
const primaryStl = new Uint8Array(new STLExporter().parse(scene, { binary: true }).buffer);
const alternateObjZip = makeObjBundle();
scene.traverse(object => {
  const mesh = object;
  if (!mesh.isMesh) return;
  mesh.geometry.dispose();
  (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(material => material.dispose());
});
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  const requests = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await page.route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    requests.push({ method: request.method(), path: url.pathname });
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,HEAD,OPTIONS" };
    if (url.pathname.startsWith("/rest/v1/")) {
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      assert.equal(request.method(), "GET", `fixture remains read-only: ${url.pathname}`);
      if (url.pathname.endsWith("/products")) return route.fulfill({ json: [product], headers });
      if (url.pathname.endsWith("/product_model_formats")) return route.fulfill({ json: alternateFormats, headers });
      return route.fulfill({ json: [], headers });
    }
    if (url.pathname === "/storage/v1/object/public/product-models/primary.stl") return route.fulfill({ body: Buffer.from(primaryStl), headers, contentType: "model/stl" });
    if (url.pathname === "/storage/v1/object/public/product-models/alternate.glb") return route.fulfill({ body: alternateGlb, headers, contentType: "model/gltf-binary" });
    if (url.pathname === "/storage/v1/object/public/product-models/alternate.obj.zip") return route.fulfill({ body: alternateObjZip, headers, contentType: "application/zip" });
    if (url.origin === new URL(base).origin || ["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) return route.continue();
    return route.abort();
  });

  await page.goto(`${base}/designer-studio/editor/new?product=${slug}&freezeCamera=1`, { waitUntil: "domcontentloaded" });
  const consent = page.getByRole("button", { name: "Reject All" });
  if (await consent.isVisible().catch(() => false)) await consent.click();
  const viewport = page.getByTestId("editor-viewport");
  const canvas = viewport.locator("canvas").first();
  await canvas.waitFor({ timeout: 30000 });
  const formatSelect = page.getByTestId("model-format-select");
  await formatSelect.waitFor();
  await formatSelect.selectOption("obj");
  assert.equal(await formatSelect.inputValue(), "obj");
  try {
    await page.waitForFunction(() => {
      const viewport = document.querySelector('[data-testid="editor-viewport"]');
      return viewport?.getAttribute("data-model-format") === "obj" && (viewport.getAttribute("data-parts") || "").includes("Left_Brass_Region");
    }, null, { timeout: 30000 });
  } catch (error) {
    console.error(JSON.stringify({ format: await formatSelect.inputValue(), dataFormat: await viewport.getAttribute("data-model-format"), parts: await viewport.getAttribute("data-parts"), errors, requests: requests.slice(-12), content: await viewport.innerText() }, null, 2));
    await page.screenshot({ path: `${evidence}/alternate-obj-mtl-load-failed.png` });
    throw error;
  }
  const partsToggle = page.getByTestId("parts-toggle");
  if (await partsToggle.getAttribute("aria-expanded") !== "true") await partsToggle.click();
  const rows = page.getByTestId("part-row");
  assert.equal(await rows.count(), 2);
  const objNames = (await rows.allInnerTexts()).map(text => text.trim().split("\n")[0]);
  assert.deepEqual(objNames, ["Left_Brass_Region · Brass", "Right_Enamel_Region · Enamel"], "alternate OBJ+MTL displays its own material-region names");
  await page.screenshot({ path: `${evidence}/alternate-obj-mtl-regions-1440x900.png`, animations: "disabled" });

  await canvas.click({ position: { x: 0.32 * (await canvas.boundingBox()).width, y: 0.55 * (await canvas.boundingBox()).height } });
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="part-row"]')[0]?.getAttribute("data-selected") === "true");
  assert.equal(await rows.nth(0).getAttribute("data-selected"), "true");
  assert.equal(await rows.nth(1).getAttribute("data-selected"), "false");
  assert.equal(await page.getByTestId("part-properties-name").innerText(), objNames[0]);
  assert.equal(await page.getByTestId("alternate-part-preview-note").count(), 1);
  assert.equal(await page.getByTestId("part-appearance").count(), 0, "alternate indices cannot edit primary appearance recipes");
  assert.equal(await page.getByTestId("copy-part-style").count(), 0, "alternate indices cannot be copied into primary appearance recipes");
  assert.equal(await page.getByTestId("outline-module").getAttribute("data-readonly"), "true", "alternate indices cannot edit primary part outline settings");
  assert.equal(await page.getByTestId("wireframe-toggle").count(), 0);
  await page.screenshot({ path: `${evidence}/alternate-obj-mtl-selected-1440x900.png`, animations: "disabled" });

  await canvas.click({ position: { x: 0.66 * (await canvas.boundingBox()).width, y: 0.48 * (await canvas.boundingBox()).height } });
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="part-row"]')[1]?.getAttribute("data-selected") === "true");
  assert.equal(await rows.nth(0).getAttribute("data-selected"), "false");
  const objProperties = page.getByTestId("part-properties");
  await objProperties.getByTestId("part-isolate").click();
  await page.waitForFunction(() => document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-model-mesh-count") === "1");
  await objProperties.getByTestId("part-isolate").click();
  await page.waitForFunction(() => Number(document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-model-mesh-count")) === 2);

  await page.getByTestId("model-format-select").selectOption("glb");
  await page.waitForFunction(() => {
    const viewport = document.querySelector('[data-testid="editor-viewport"]');
    return viewport?.getAttribute("data-model-format") === "glb" && (viewport.getAttribute("data-parts") || "").includes("Left_Brass_Region");
  }, null, { timeout: 30000 });
  assert.equal(await page.getByTestId("part-properties").count(), 0, "format switch clears previous OBJ+MTL region selection");
  const rowsForGlb = page.getByTestId("part-row");
  const glbNames = (await rowsForGlb.allInnerTexts()).map(text => text.trim().split("\n")[0]);
  assert.deepEqual(glbNames, ["Left_Brass_Region · Brass", "Right_Enamel_Region · Enamel"]);
  await page.screenshot({ path: `${evidence}/alternate-glb-regions-1440x900.png`, animations: "disabled" });
  const glbCanvas = viewport.locator("canvas").first();
  await glbCanvas.click({ position: { x: 0.32 * (await glbCanvas.boundingBox()).width, y: 0.55 * (await glbCanvas.boundingBox()).height } });
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="part-row"]')[0]?.getAttribute("data-selected") === "true");
  assert.equal(await page.getByTestId("alternate-part-preview-note").count(), 1);
  assert.equal(await page.getByTestId("part-appearance").count(), 0);
  const glbProperties = page.getByTestId("part-properties");
  await glbProperties.getByTestId("part-isolate").click();
  await page.waitForFunction(() => document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-model-mesh-count") === "1");
  await glbProperties.getByTestId("part-isolate").click();
  await page.waitForFunction(() => Number(document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-model-mesh-count")) === 2);

  await rowsForGlb.nth(1).getByTestId("part-select").click();
  assert.equal(await rowsForGlb.nth(1).getAttribute("data-selected"), "true");
  assert.equal(await rowsForGlb.nth(0).getAttribute("data-selected"), "false");
  await page.getByTestId("model-format-select").selectOption("obj");
  await page.waitForFunction(() => {
    const viewport = document.querySelector('[data-testid="editor-viewport"]');
    return viewport?.getAttribute("data-model-format") === "obj" && (viewport.getAttribute("data-parts") || "").includes("Left_Brass_Region");
  });
  assert.equal(await page.getByTestId("part-properties").count(), 0, "format switch clears stale region selection");
  await page.getByTestId("model-format-select").selectOption("stl");
  await page.waitForFunction(() => {
    const viewport = document.querySelector('[data-testid="editor-viewport"]');
    const parts = viewport?.getAttribute("data-parts") || "";
    return viewport?.getAttribute("data-model-format") === "stl" && !parts.includes("Left Brass Region");
  });
  assert.equal(await page.getByTestId("part-properties").count(), 0, "returning to primary STL clears stale alternate selection");
  assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({ formats: ["stl", "obj+mtl", "glb"], objMtlRegions: objNames, glbRegions: glbNames, viewportRegionSelection: true, partPropertyReadOnly: true, temporaryIsolationAndRestore: true, selectionClearedOnFormatSwitch: true, browserErrors: 0, databaseWrites: 0, evidence }, null, 2));
} finally { await browser.close(); }
