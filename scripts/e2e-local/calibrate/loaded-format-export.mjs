import assert from "node:assert/strict";
import { copyFile, mkdir, readFile } from "node:fs/promises";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { chromium } from "playwright";
import sharp from "sharp";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/06/wincyc-loaded-format-export";
const slug = "format-export-fixture";
const product = {
  id: "format-fixture", slug, name: "Format Export Fixture", item_code: "E2E-FORMAT",
  model_storage_path: "source.obj", model_scale_status: "confirmed", model_scale_factor: 1,
  material: { is_metal: false }, default_finish_id: null, model_branding_groups: [], model_branding_reference: null,
  product_size_variants: [{ id: "fixture-size", size_primary_mm: 20, is_default: true, sort_order: 0 }], product_colours: [],
};
const obj = `v -8 -8 -8\nv 8 -8 -8\nv 8 8 -8\nv -8 8 -8\nv -8 -8 8\nv 8 -8 8\nv 8 8 8\nv -8 8 8\no Body\nf 4 3 2 1\nf 5 6 7 8\nf 1 2 6 5\nf 2 3 7 6\nf 3 4 8 7\nf 4 1 5 8\n`;
const file = (name, mimeType, buffer) => ({ name, mimeType, buffer });

async function makeStl() {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(16, 16, 16), new THREE.MeshStandardMaterial());
  try {
    const data = new STLExporter().parse(mesh, { binary: true });
    return Buffer.from(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  } finally { mesh.geometry.dispose(); mesh.material.dispose(); }
}

async function makeGlb() {
  const scene = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.016, 0.016), new THREE.MeshStandardMaterial({ color: "#AAB0B8", metalness: 0.4, roughness: 0.5 }));
  mesh.name = "Body";
  scene.add(mesh);
  const oldReader = globalThis.FileReader;
  const oldProgress = globalThis.ProgressEvent;
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) { blob.arrayBuffer().then(value => { this.result = value; this.onload?.({ target: this }); this.onloadend?.({ target: this }); }).catch(error => this.onerror?.(error)); }
    readAsDataURL(blob) { blob.arrayBuffer().then(value => { this.result = `data:${blob.type};base64,${Buffer.from(value).toString("base64")}`; this.onload?.({ target: this }); this.onloadend?.({ target: this }); }).catch(error => this.onerror?.(error)); }
  };
  globalThis.ProgressEvent ??= class { constructor(type, init = {}) { this.type = type; Object.assign(this, init); } };
  try {
    const output = await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: true });
    return Buffer.from(output);
  } finally {
    if (oldReader === undefined) delete globalThis.FileReader; else globalThis.FileReader = oldReader;
    if (oldProgress === undefined) delete globalThis.ProgressEvent; else globalThis.ProgressEvent = oldProgress;
    mesh.geometry.dispose(); mesh.material.dispose();
  }
}

await mkdir(evidence, { recursive: true });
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
      assert.equal(request.method(), "GET", `export fixture remains read-only: ${url.pathname}`);
      if (url.pathname.endsWith("/products")) return route.fulfill({ json: [product], headers });
      return route.fulfill({ json: [], headers });
    }
    if (url.pathname === "/storage/v1/object/public/product-models/source.obj") return route.fulfill({ body: obj, headers, contentType: "text/plain" });
    if (url.origin === new URL(base).origin || ["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) return route.continue();
    return route.abort();
  });
  await page.goto(`${base}/designer-studio/editor/new?product=${slug}&freezeCamera=1`, { waitUntil: "domcontentloaded" });
  const consent = page.getByRole("button", { name: "Reject All" });
  if (await consent.isVisible().catch(() => false)) await consent.click();
  const canvas = page.getByTestId("editor-viewport").locator("canvas").first();
  await canvas.waitFor({ timeout: 30000 });
  await page.waitForFunction(() => {
    const element = document.querySelector('[data-testid="editor-viewport"] canvas');
    return element instanceof HTMLCanvasElement && element.width > 300 && element.height > 300;
  }, null, { timeout: 20000 });
  const input = page.getByTestId("view-open-model-input");
  const results = [];
  const previewResults = [];
  for (const fixture of [
    file("roundtrip.obj", "text/plain", Buffer.from(obj)),
    file("roundtrip.stl", "model/stl", await makeStl()),
    file("roundtrip.glb", "model/gltf-binary", await makeGlb()),
  ]) {
    await input.setInputFiles([fixture]);
    await page.getByText(new RegExp(`Local file ${fixture.name.replace(/[.*+?^${}()|[\\]\\]/g, "\\$&")}`)).waitFor({ timeout: 20000 });
    await canvas.waitFor({ timeout: 20000 });
    const open = page.getByTestId("design-export-open");
    const expectedFormat = fixture.name.split(".").pop().toUpperCase();

    await open.click();
    const panel = page.getByTestId("design-export-panel");
    await panel.waitFor();
    assert.equal(await panel.getByTestId("export-standard").innerText(), expectedFormat);
    if (fixture.name === "roundtrip.obj") {
      await page.waitForFunction(() => {
        const element = document.querySelector('[data-testid="editor-viewport"] canvas');
        return element instanceof HTMLCanvasElement && element.width > 700 && element.height > 500;
      }, null, { timeout: 20000 });
      await panel.getByTestId("export-png").click();
      await panel.getByTestId("preview-image-mode").selectOption("studio-render");
      const studioDownloadPromise = page.waitForEvent("download");
      await panel.getByTestId("preview-image-download").click();
      const studioDownload = await studioDownloadPromise;
      assert.match(studioDownload.suggestedFilename(), /-studio-preview\.png$/i);
      const studioPath = await studioDownload.path();
      assert.ok(studioPath, "studio preview download has a temporary file");
      await copyFile(studioPath, `${evidence}/fixed-studio-preview.png`);
      const studioBytes = await readFile(studioPath);
      const studioMetadata = await sharp(studioBytes).metadata();
      const studioStats = await sharp(studioBytes).stats();
      assert.equal(studioMetadata.format, "png");
      assert.equal(studioMetadata.width, 1200);
      assert.equal(studioMetadata.height, 1200);
      assert.ok(studioStats.channels.some(channel => channel.stdev > 3), "fixed studio render contains rendered model detail");
      await page.getByTestId("design-export-panel").getByRole("status").waitFor();
      await page.screenshot({ path: `${evidence}/fixed-studio-preview-workspace-1440x900.png`, animations: "disabled" });
      previewResults.push({ mode: "studio-render", format: "png", filename: studioDownload.suggestedFilename(), width: studioMetadata.width, height: studioMetadata.height, bytes: studioBytes.byteLength });

      await panel.getByTestId("preview-image-mode").selectOption("current-view");
      for (const [format, extension] of [["png", ".png"], ["jpeg", ".jpg"]]) {
        await panel.getByTestId("export-" + format).click();
        const canvasSize = await panel.locator("canvas").evaluate(element => ({ width: element.width, height: element.height }));
        const imageDownloadPromise = page.waitForEvent("download");
        await panel.getByTestId("preview-image-download").click();
        const imageDownload = await imageDownloadPromise;
        assert.match(imageDownload.suggestedFilename(), new RegExp(`-3d-preview\\${extension}$`, "i"));
        const imagePath = await imageDownload.path();
        assert.ok(imagePath, `${format} preview download has a temporary file`);
        await copyFile(imagePath, `${evidence}/downloaded-preview-${format}${extension}`);
        const imageBytes = await readFile(imagePath);
        const metadata = await sharp(imageBytes).metadata();
        const stats = await sharp(imageBytes).stats();
        assert.equal(metadata.format, format === "png" ? "png" : "jpeg");
        assert.equal(metadata.width, canvasSize.width);
        assert.equal(metadata.height, canvasSize.height);
        assert.ok(stats.channels.some(channel => channel.stdev > 3), `${format} contains rendered viewport detail`);
        await page.getByTestId("design-export-panel").getByRole("status").waitFor();
        await page.screenshot({ path: `${evidence}/viewport-image-${format}-1440x900.png`, animations: "disabled" });
        previewResults.push({ format, filename: imageDownload.suggestedFilename(), width: metadata.width, height: metadata.height, bytes: imageBytes.byteLength });
      }
    }
    await panel.getByTestId("export-standard").click();
    const downloadPromise = page.waitForEvent("download");
    await page.getByTestId("design-export-download").click();
    const download = await downloadPromise;
    const extension = expectedFormat === "OBJ" ? /\.obj\.zip$/i : new RegExp(`\\.${expectedFormat.toLowerCase()}$`, "i");
    assert.match(download.suggestedFilename(), extension, `${fixture.name} exports in its loaded format`);
    await page.screenshot({ path: `${evidence}/${expectedFormat.toLowerCase()}-export.png`, animations: "disabled" });
    await panel.getByRole("button", { name: /close/i }).click();
    results.push({ loaded: fixture.name, exported: download.suggestedFilename(), matchingFormat: true });
  }
  const realGlbFiles = (process.env.REAL_GLB_FILES ?? "").split(process.platform === "win32" ? ";" : ":").filter(Boolean);
  for (const filePath of realGlbFiles) {
    const name = filePath.split(/[\\/]/).pop();
    await input.setInputFiles([{ name, mimeType: "model/gltf-binary", buffer: await readFile(filePath) }]);
    await page.getByText(`Local file ${name}`).waitFor({ timeout: 30000 });
    await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-parts") || "[]").length > 1, null, { timeout: 60000 });
    await page.getByTestId("design-export-open").click();
    const realModelPanel = page.getByTestId("design-export-panel");
    await realModelPanel.waitFor();
    await realModelPanel.getByTestId("export-png").click();
    await realModelPanel.getByTestId("preview-image-mode").selectOption("studio-render");

    const realModelDownloadPromise = page.waitForEvent("download");
    await realModelPanel.getByTestId("preview-image-download").click();
    const realModelDownload = await realModelDownloadPromise;
    const realModelPath = await realModelDownload.path();
    assert.ok(realModelPath, `${name} preview download has a temporary file`);
    const realModelBytes = await readFile(realModelPath);
    const realModelMetadata = await sharp(realModelBytes).metadata();
    const realModelStats = await sharp(realModelBytes).stats();
    assert.equal(realModelMetadata.format, "png");
    assert.equal(realModelMetadata.width, 1200, `${name} fixed studio preview width`);
    assert.equal(realModelMetadata.height, 1200, `${name} fixed studio preview height`);
    assert.ok(realModelStats.channels.some(channel => channel.stdev > 3), `${name} PNG contains rendered model detail`);
    await copyFile(realModelPath, `${evidence}/${name.toLowerCase().replace(/\.glb$/, "")}-studio-preview.png`);
    await page.getByTestId("design-export-panel").getByRole("status").waitFor();
    await page.screenshot({ path: `${evidence}/${name.toLowerCase().replace(/\.glb$/, "")}-studio-preview-workspace-1440x900.png`, animations: "disabled" });
    previewResults.push({ model: name, mode: "studio-render", format: "png", width: realModelMetadata.width, height: realModelMetadata.height, bytes: realModelBytes.byteLength });
    await realModelPanel.getByRole("button", { name: /close/i }).click();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId("design-export-open").click();
  await page.waitForFunction(() => {
    const panel = document.querySelector('[data-testid="design-export-panel"]');
    const rect = panel?.getBoundingClientRect();
    return !!rect && rect.top >= 0 && rect.bottom <= innerHeight;
  }, null, { timeout: 10000 }); // Wait for the mobile Sheet's slide-in animation before measuring it.
  const mobilePanel = page.getByTestId("design-export-panel");
  await mobilePanel.waitFor();
  const mobilePanelBox = await mobilePanel.boundingBox();
  assert.ok(mobilePanelBox && mobilePanelBox.x >= 0 && mobilePanelBox.y >= 0 && mobilePanelBox.x + mobilePanelBox.width <= 390 && mobilePanelBox.y + mobilePanelBox.height <= 844, "mobile export panel stays within the viewport");
  await mobilePanel.getByTestId("export-png").click();
  await mobilePanel.getByTestId("preview-image-mode").selectOption("studio-render");

  const mobileStudioDownloadPromise = page.waitForEvent("download");
  await mobilePanel.getByTestId("preview-image-download").click();
  const mobileStudioDownload = await mobileStudioDownloadPromise;
  const mobileStudioPath = await mobileStudioDownload.path();
  assert.ok(mobileStudioPath, "mobile studio preview download has a temporary file");
  const mobileStudioBytes = await readFile(mobileStudioPath);
  const mobileStudioMetadata = await sharp(mobileStudioBytes).metadata();
  assert.equal(mobileStudioMetadata.width, 1200);
  assert.equal(mobileStudioMetadata.height, 1200);
  await copyFile(mobileStudioPath, `${evidence}/mo09-studio-preview-mobile.png`);
  await page.getByTestId("design-export-panel").getByRole("status").waitFor();
  await page.screenshot({ path: `${evidence}/mo09-studio-preview-mobile-workspace-390x844.png`, animations: "disabled" });
  previewResults.push({ model: "MO09.glb", mode: "studio-render", format: "png", viewport: "390x844", width: mobileStudioMetadata.width, height: mobileStudioMetadata.height, bytes: mobileStudioBytes.byteLength });
  await mobilePanel.getByTestId("preview-image-mode").selectOption("current-view");
  await mobilePanel.getByTestId("export-jpeg").click();
  const mobileImageDownloadPromise = page.waitForEvent("download");
  await mobilePanel.getByTestId("preview-image-download").click();
  const mobileImageDownload = await mobileImageDownloadPromise;
  const mobileImagePath = await mobileImageDownload.path();
  assert.ok(mobileImagePath, "mobile JPEG download has a temporary file");
  const mobileImageMetadata = await sharp(await readFile(mobileImagePath)).metadata();
  assert.equal(mobileImageMetadata.format, "jpeg");
  assert.ok(mobileImageMetadata.width > 0 && mobileImageMetadata.height > 0);
  await page.getByTestId("design-export-panel").getByRole("status").waitFor();
  await page.screenshot({ path: `${evidence}/viewport-image-mobile-390x844.png`, animations: "disabled" });
  previewResults.push({ format: "jpeg", viewport: "390x844", panelWithinViewport: true, outputWidth: mobileImageMetadata.width, outputHeight: mobileImageMetadata.height });
  assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({ results, previewResults, browserErrors: 0, databaseWrites: 0, evidence }, null, 2));
} finally { await browser.close(); }
