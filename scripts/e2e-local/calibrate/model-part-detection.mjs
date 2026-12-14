import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { Buffer } from "node:buffer";
import path from "node:path";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/06/wincyc-model-part-detection";
const slug = "part-detection-fixture";
const product = {
  id: "part-detection-product", slug, name: "Part Detection Fixture", item_code: "E2E-PARTS",
  model_storage_path: "base.obj", model_scale_status: "confirmed", model_scale_factor: 1,
  material: { is_metal: false }, default_finish_id: null, model_branding_groups: [], model_branding_reference: null,
  product_size_variants: [{ id: "part-detection-size", size_primary_mm: 20, is_default: true, sort_order: 0 }], product_colours: [],
};
const baseObj = "v -8 -8 0\nv 8 -8 0\nv 0 8 0\nf 1 2 3\n";
const obj = "v -8 -8 0\nv 8 -8 0\nv 8 8 0\nv -8 8 0\nusemtl Brass\nf 1 2 3\nusemtl Enamel\nf 1 3 4\n";
const mtl = "newmtl Brass\nKd 0.8 0.4 0.1\nnewmtl Enamel\nKd 0.9 0.9 0.9\n";

async function makeGlb() {
  const scene = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.006, 0.016), new THREE.MeshStandardMaterial({ name: "Alloy", color: "#aab0b8" }));
  body.name = "Body";
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.004, 12, 8), new THREE.MeshStandardMaterial({ name: "Enamel", color: "#f2eee6" }));
  cap.name = "Cap";
  cap.position.y = 0.006;
  scene.add(body, cap);
  const previousReader = globalThis.FileReader;
  const previousProgress = globalThis.ProgressEvent;
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) { blob.arrayBuffer().then(value => { this.result = value; this.onload?.({ target: this }); this.onloadend?.({ target: this }); }).catch(error => this.onerror?.(error)); }
    readAsDataURL(blob) { blob.arrayBuffer().then(value => { this.result = `data:${blob.type};base64,${Buffer.from(value).toString("base64")}`; this.onload?.({ target: this }); this.onloadend?.({ target: this }); }).catch(error => this.onerror?.(error)); }
  };
  globalThis.ProgressEvent ??= class { constructor(type, init = {}) { this.type = type; Object.assign(this, init); } };
  try {
    return Buffer.from(await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: true }));
  } finally {
    if (previousReader === undefined) delete globalThis.FileReader; else globalThis.FileReader = previousReader;
    if (previousProgress === undefined) delete globalThis.ProgressEvent; else globalThis.ProgressEvent = previousProgress;
    body.geometry.dispose(); body.material.dispose(); cap.geometry.dispose(); cap.material.dispose();
  }
}

function glbPrimitiveCount(bytes) {
  const jsonLength = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)).replace(/\0+$/, "").trim());
  return (json.meshes ?? []).reduce((sum, mesh) => sum + (mesh.primitives?.length ?? 0), 0);
}

await mkdir(evidence, { recursive: true });
const glb = await makeGlb();
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await page.route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,HEAD,OPTIONS" };
    if (url.pathname.startsWith("/rest/v1/")) {
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      assert.equal(request.method(), "GET", `fixture must remain read-only: ${url.pathname}`);
      if (url.pathname.endsWith("/products")) return route.fulfill({ json: [product], headers });
      return route.fulfill({ json: [], headers });
    }
    if (url.pathname === "/storage/v1/object/public/product-models/base.obj") return route.fulfill({ body: baseObj, headers, contentType: "text/plain" });
    if (url.origin === new URL(base).origin || ["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) return route.continue();
    return route.abort();
  });

  await page.goto(`${base}/designer-studio/editor/new?product=${slug}&freezeCamera=1`, { waitUntil: "domcontentloaded" });
  const consent = page.getByRole("button", { name: "Reject All" });
  if (await consent.isVisible().catch(() => false)) await consent.click();
  const viewport = page.getByTestId("editor-viewport");
  const canvas = viewport.locator("canvas").first();
  await canvas.waitFor({ timeout: 30000 });
  const partToggle = page.getByTestId("parts-toggle");
  if (await partToggle.getAttribute("aria-expanded") !== "true") await partToggle.click();
  const input = page.getByTestId("view-open-model-input");

  await input.setInputFiles([
    { name: "regions.obj", mimeType: "text/plain", buffer: Buffer.from(obj) },
    { name: "colours.mtl", mimeType: "text/plain", buffer: Buffer.from(mtl) },
  ]);
  const objRows = page.getByTestId("part-row");
  await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-parts") || "[]").length === 2);
  assert.equal(await objRows.count(), 2);
  assert.deepEqual((await objRows.allInnerTexts()).map(text => text.trim().split("\n")[0]), ["Brass", "Enamel"]);
  await objRows.nth(1).getByTestId("part-select").click();
  assert.equal(await objRows.nth(1).getAttribute("data-selected"), "true");
  assert.equal(await objRows.nth(0).getAttribute("data-selected"), "false");
  await page.screenshot({ path: `${evidence}/obj-mtl-regions-1440x900.png`, animations: "disabled" });

  await input.setInputFiles([{ name: "regions.glb", mimeType: "model/gltf-binary", buffer: glb }]);
  await page.getByText("Local file regions.glb").waitFor({ timeout: 20000 });
  await page.getByText("Body · Alloy", { exact: false }).waitFor({ timeout: 20000 });
  const glbRows = page.getByTestId("part-row");
  assert.equal(await glbRows.count(), 2);
  const glbNames = (await glbRows.allInnerTexts()).map(text => text.trim().split("\n")[0]);
  assert.deepEqual(glbNames, ["Body · Alloy", "Cap · Enamel"]);
  await glbRows.nth(0).getByTestId("part-select").click();
  assert.equal(await glbRows.nth(0).getAttribute("data-selected"), "true");
  assert.equal(await glbRows.nth(1).getAttribute("data-selected"), "false");
  await page.screenshot({ path: `${evidence}/glb-regions-1440x900.png`, animations: "disabled" });

  const realGlbFiles = (process.env.REAL_GLB_FILES ?? "").split(path.delimiter).filter(Boolean);
  const realGlbRepeats = Number.parseInt(process.env.REAL_GLB_REPEATS ?? "1", 10);
  assert.ok(Number.isInteger(realGlbRepeats) && realGlbRepeats >= 1 && realGlbRepeats <= 10, "REAL_GLB_REPEATS must be an integer from 1 to 10");
  const realGlbResults = [];
  for (const filePath of realGlbFiles) {
    const name = path.basename(filePath);
    const bytes = await readFile(filePath);
    const primitiveCount = glbPrimitiveCount(bytes);
    const backToCatalogue = page.getByText("Back to catalogue model");
    if (await backToCatalogue.count()) {
      await backToCatalogue.click();
      await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-parts") || "[]").length === 1);
    }
    const loadStartedAt = performance.now();
    await input.setInputFiles([{ name, mimeType: "model/gltf-binary", buffer: bytes }]);
    await page.getByText(`Local file ${name}`).waitFor({ timeout: 20000 });
    await page.waitForFunction(() => {
      const viewport = document.querySelector('[data-testid="editor-viewport"]');
      const parts = JSON.parse(viewport?.getAttribute("data-parts") || "[]");
      return parts.length > 1 && !["Brass", "Enamel", "Body · Alloy", "Cap · Enamel"].includes(parts[0].name);
    }, null, { timeout: 60000 });
    const loadToSelectableRegionsMs = Math.round(performance.now() - loadStartedAt);
    const report = JSON.parse(await viewport.getAttribute("data-parts"));
    assert.ok(report.length < primitiveCount, `${name} should expose glTF mesh/material regions rather than every exporter primitive`);
    const rows = page.getByTestId("part-row");
    assert.ok(await rows.count() >= 2, `${name} should provide independently selectable regions`);
    await page.screenshot({ path: `${evidence}/${path.parse(name).name.toLowerCase()}-unselected-1440x900.png`, animations: "disabled" });
    await rows.nth(0).getByTestId("part-select").click();
    assert.equal(await rows.nth(0).getAttribute("data-selected"), "true");
    await rows.nth(1).getByTestId("part-select").click();
    assert.equal(await rows.nth(1).getAttribute("data-selected"), "true");
    assert.equal(await rows.nth(0).getAttribute("data-selected"), "false");
    const isolatedIndex = await rows.nth(1).getAttribute("data-index");
    const visibleMeshCount = Number(await viewport.getAttribute("data-model-mesh-count"));
    assert.ok(visibleMeshCount > 1, `${name} has multiple visible editor regions before isolation`);
    await rows.nth(1).getByTestId("part-isolate").click();
    assert.equal(await rows.nth(1).getByTestId("part-isolate").getAttribute("aria-pressed"), "true");
    await page.waitForFunction(index => document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-isolated-part") === index, isolatedIndex);
    await page.waitForFunction(() => document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-model-mesh-count") === "1");
    await rows.nth(1).getByTestId("part-isolate").click();
    await page.waitForFunction(() => document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-isolated-part") == null);
    await page.waitForFunction(count => document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-model-mesh-count") === String(count), visibleMeshCount);
    await page.screenshot({ path: `${evidence}/${path.parse(name).name.toLowerCase()}-regions-1440x900.png`, animations: "disabled" });
    realGlbResults.push({ name, repeat: 1, bytes: bytes.byteLength, sourcePrimitives: primitiveCount, editorRegions: report.length, loadToSelectableRegionsMs, timingMethod: "Playwright setInputFiles start to multi-region data-parts ready", selectableRegions: true, isolationAndRestore: true });
    for (let repeat = 2; repeat <= realGlbRepeats; repeat += 1) {
      const backToCatalogue = page.getByText("Back to catalogue model");
      if (await backToCatalogue.count()) {
        await backToCatalogue.click();
        await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-parts") || "[]").length === 1);
      }
      const repeatStartedAt = performance.now();
      await input.setInputFiles([{ name, mimeType: "model/gltf-binary", buffer: bytes }]);
      await page.getByText(`Local file ${name}`).waitFor({ timeout: 20000 });
      await page.waitForFunction(() => {
        const parts = JSON.parse(document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-parts") || "[]");
        return parts.length > 1 && !["Brass", "Enamel", "Body · Alloy", "Cap · Enamel"].includes(parts[0].name);
      }, null, { timeout: 60000 });
      const repeatMs = Math.round(performance.now() - repeatStartedAt);
      const repeatReport = JSON.parse(await viewport.getAttribute("data-parts"));
      assert.equal(repeatReport.length, report.length, `${name} repeat ${repeat} exposes the same region count`);
      assert.ok(await page.getByTestId("part-row").count() >= 2, `${name} repeat ${repeat} remains selectable`);
      realGlbResults.push({ name, repeat, bytes: bytes.byteLength, sourcePrimitives: primitiveCount, editorRegions: repeatReport.length, loadToSelectableRegionsMs: repeatMs, timingMethod: "Playwright setInputFiles start to multi-region data-parts ready", selectableRegions: true, isolationAndRestore: false });
    }
  }

  assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({ objMtlParts: ["Brass", "Enamel"], glbParts: glbNames, independentSelection: true, realGlbRepeats, realGlbResults, browserErrors: errors.length, databaseWrites: 0, evidence }, null, 2));
} finally {
  await browser.close();
}
