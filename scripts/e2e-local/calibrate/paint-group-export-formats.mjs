import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { Buffer } from "node:buffer";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { unzipSync } from "fflate";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4186";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/06/wincyc-paint-group-export";
const viewportWidth = Number(process.env.G1_VIEWPORT_WIDTH ?? 1440);
const viewportHeight = Number(process.env.G1_VIEWPORT_HEIGHT ?? 900);
if (!Number.isInteger(viewportWidth) || viewportWidth < 320 || !Number.isInteger(viewportHeight) || viewportHeight < 600) {
  throw new Error("G1_VIEWPORT_WIDTH and G1_VIEWPORT_HEIGHT must be integers of at least 320 × 600.");
}
const viewportLabel = `${viewportWidth}x${viewportHeight}`;
const localEnv = await readFile(".env", "utf8").catch(() => "");
const supabaseUrl = localEnv.match(/^\s*VITE_SUPABASE_URL\s*=\s*["']?([^"'#\s]+)/m)?.[1];
if (!supabaseUrl) throw new Error("The mocked browser fixture needs VITE_SUPABASE_URL to derive Supabase's local auth key.");
const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
const authStorageKey = `sb-${projectRef}-auth-token`;
const primaryPaths = { obj: "paint-group/primary.obj", glb: "paint-group/primary.glb", stl: "paint-group/primary.stl" };
const productByFormat = Object.fromEntries(Object.entries(primaryPaths).map(([format, model_storage_path]) => {
  const id = `paint-group-format-product-${format}`;
  return [format, {
    id, slug: `paint-group-format-${format}`, name: `Paint Group ${format.toUpperCase()} Fixture`, item_code: `E2E-GROUP-${format.toUpperCase()}`,
    model_storage_path, model_scale_status: "confirmed", model_scale_factor: 1,
    model_scale_reference_variant_id: `group-size-${format}`, model_branding_groups: [], model_branding_reference: null,
    material: { is_metal: false }, default_finish_id: null,
    product_size_variants: [{ id: `group-size-${format}`, size_label: "20 mm", size_primary_mm: 20, is_default: true, sort_order: 0 }], product_colours: [],
  }];
}));
const primaryObj = Buffer.from("o PartSource\nv -10 -8 0\nv -1 -8 0\nv -5 2 0\nf 1 2 3\no PartTarget\nv 1 -8 0\nv 10 -8 0\nv 5 2 0\nf 4 5 6\n");
const layer = {
  id: "group-artwork", kind: "text", visible: true, opacity: 1,
  content: { type: "text", value: "G", font: { source: "bundled", key: "poppins-semibold" } },
  style: { text_size_mm: 3, letter_spacing_mm: 0 },
  placement: { layout: "straight", centre_mm: { x: 0, y: 0 }, rotation_deg: 0, radius_mm: 8, arc_position_deg: 0, direction: "cw", baseline_offset_mm: 0, conform: true },
  relief: { type: "emboss", depth_mm: 0.3, bevel_mm: 0.05 },
  appearance: { mode: "paint", finish_id: null, custom: { hex: "#B87333", pantone: null } }, fill: null,
};
const recipe = {
  recipe_version: 3, size_variant_id: "group-size", finish_id: null, colour_id: null,
  view: { ruler: false, original_lettering: false }, layers: [layer], zones: [], hidden_groups: [],
  part_colours: { "1": "#B87333" },
  paint_groups: [{ id: "face-group", name: "Face group", members: [{ kind: "part", id: "1" }, { kind: "layer", id: layer.id }] }],
};
const designByFormat = Object.fromEntries(Object.entries(productByFormat).map(([format, product]) => [format, {
  id: `paint-group-format-design-${format}`, name: `Paint Group ${format.toUpperCase()} Export`, product_id: product.id, draft_recipe: recipe, current_version_id: null,
}]));
const designs = Object.values(designByFormat);
const products = Object.values(productByFormat);
const now = Math.floor(Date.now() / 1000);
const user = { id: "mock-group-export-user", aud: "authenticated", role: "authenticated", email: "mock@local.test", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, created_at: new Date().toISOString() };
const session = { access_token: "mock-group-export-access", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: "mock-group-export-refresh", user };

async function makePrimaryModels() {
  const scene = new THREE.Group();
  for (const [name, x] of [["PartSource", -5.5], ["PartTarget", 5.5]]) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(9, 10, 2), new THREE.MeshStandardMaterial({ color: name === "PartTarget" ? "#B87333" : "#6688AA" }));
    mesh.name = name;
    mesh.position.x = x;
    scene.add(mesh);
  }
  scene.updateMatrixWorld(true);
  const stlOutput = new STLExporter().parse(scene, { binary: true });
  const oldReader = globalThis.FileReader;
  const oldProgress = globalThis.ProgressEvent;
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) { blob.arrayBuffer().then(value => { this.result = value; this.onload?.({ target: this }); this.onloadend?.({ target: this }); }).catch(error => this.onerror?.(error)); }
    readAsDataURL(blob) { blob.arrayBuffer().then(value => { this.result = `data:${blob.type};base64,${Buffer.from(value).toString("base64")}`; this.onload?.({ target: this }); this.onloadend?.({ target: this }); }).catch(error => this.onerror?.(error)); }
  };
  globalThis.ProgressEvent ??= class { constructor(type, init = {}) { this.type = type; Object.assign(this, init); } };
  try {
    const glb = Buffer.from(await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: true }));
    const stl = Buffer.from(new Uint8Array(stlOutput.buffer, stlOutput.byteOffset, stlOutput.byteLength));
    return { glb, stl };
  } finally {
    if (oldReader === undefined) delete globalThis.FileReader; else globalThis.FileReader = oldReader;
    if (oldProgress === undefined) delete globalThis.ProgressEvent; else globalThis.ProgressEvent = oldProgress;
    scene.traverse(object => {
      if (!object.isMesh) return;
      object.geometry.dispose();
      (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => material.dispose());
    });
  }
}

function glbNames(bytes) {
  const buffer = Buffer.from(bytes);
  assert.equal(buffer.readUInt32LE(0), 0x46546c67);
  const jsonLength = buffer.readUInt32LE(12);
  return JSON.parse(buffer.subarray(20, 20 + jsonLength).toString("utf8").replace(/\0+$/, "").trim()).nodes.map(node => node.name).filter(Boolean);
}

function glbVertexCount(bytes) {
  const buffer = Buffer.from(bytes);
  const jsonLength = buffer.readUInt32LE(12);
  const json = JSON.parse(buffer.subarray(20, 20 + jsonLength).toString("utf8").replace(/\0+$/, "").trim());
  return (json.meshes ?? []).flatMap(mesh => mesh.primitives ?? []).reduce((sum, primitive) => sum + (json.accessors[primitive.attributes.POSITION]?.count ?? 0), 0);
}

function geometryCount(format, bytes) {
  if (format === "obj") {
    const entries = unzipSync(bytes);
    return (new TextDecoder().decode(entries["design.obj"]).match(/^f /gm) ?? []).length;
  }
  if (format === "glb") return glbVertexCount(bytes);
  return bytes.readUInt32LE(80);
}

const primaryModels = await makePrimaryModels();
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: viewportWidth, height: viewportHeight }, deviceScaleFactor: 1, isMobile: viewportWidth < 600, hasTouch: viewportWidth < 600 });
  const errors = [];
  const writes = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await page.addInitScript(({ authSession, storageKey }) => localStorage.setItem(storageKey, JSON.stringify(authSession)), { authSession: session, storageKey: authStorageKey });
  await page.route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,HEAD,OPTIONS", "access-control-allow-credentials": "true" };
    if (url.origin === new URL(base).origin || ["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) return route.continue();
    if (url.pathname === "/auth/v1/user") return route.fulfill({ json: user, headers });
    if (url.pathname.startsWith("/auth/v1/")) return route.fulfill({ json: { access_token: session.access_token, token_type: "bearer", expires_in: 3600, refresh_token: session.refresh_token, user }, headers });
    if (url.pathname.startsWith("/rest/v1/")) {
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (request.method() !== "GET" && !url.pathname.includes("/rpc/")) writes.push({ method: request.method(), path: url.pathname });
      if (url.pathname.endsWith("/designs")) {
        const id = new URLSearchParams(url.search).get("id")?.replace(/^eq\./, "");
        return route.fulfill({ json: designs.filter(row => !id || row.id === id), headers });
      }
      if (url.pathname.endsWith("/products")) {
        const id = new URLSearchParams(url.search).get("id")?.replace(/^eq\./, "");
        return route.fulfill({ json: products.filter(row => !id || row.id === id), headers });
      }
      if (url.pathname.endsWith("/product_model_formats")) return route.fulfill({ json: [], headers });
      if (url.pathname.endsWith("/design_versions") || url.pathname.endsWith("/finishes") || url.pathname.endsWith("/product_finishes") || url.pathname.endsWith("/brand_memberships")) return route.fulfill({ json: [], headers });
      if (url.pathname.includes("/rpc/")) return route.fulfill({ json: false, headers });
      return route.fulfill({ json: [], headers });
    }
    if (url.pathname.endsWith(`/product-models/${primaryPaths.obj}`)) return route.fulfill({ body: primaryObj, headers, contentType: "text/plain" });
    if (url.pathname.endsWith(`/product-models/${primaryPaths.glb}`)) return route.fulfill({ body: primaryModels.glb, headers, contentType: "model/gltf-binary" });
    if (url.pathname.endsWith(`/product-models/${primaryPaths.stl}`)) return route.fulfill({ body: primaryModels.stl, headers, contentType: "model/stl" });
    return route.abort();
  });

  const consent = page.getByRole("button", { name: "Reject All" });
  const viewport = page.getByTestId("editor-viewport");
  const groupSelect = page.getByTestId("paint-group-select");
  const results = [];

  for (const format of (process.env.G1_FORMATS ?? "obj,glb,stl").split(",")) {
    await page.goto(`${base}/designer-studio/editor/${designByFormat[format].id}?freezeCamera=1`, { waitUntil: "domcontentloaded" });
    if (await consent.isVisible().catch(() => false)) await consent.click();
    await viewport.locator("canvas").first().waitFor({ timeout: 30000 });
    await page.waitForFunction(expected => document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-model-format") === expected, format, { timeout: 30000 });
    if (viewportWidth < 600) {
      const layersTab = page.getByTestId("sheet-tab").filter({ hasText: /Layers|图层/i });
      if (await layersTab.count()) await layersTab.click();
    }
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="paint-group-select"]').length === 1);
    if (await groupSelect.getAttribute("aria-pressed") !== "true") await groupSelect.click();
    const exportButton = page.getByTestId("design-export-open");
    if (await exportButton.getAttribute("aria-expanded") !== "true") await exportButton.click();
    const panel = page.getByTestId("design-export-panel");
    if (viewportWidth < 600) {
      const mobileSheet = page.getByTestId("design-export-mobile-sheet");
      await mobileSheet.waitFor({ timeout: 5000 });
      assert.equal(await page.locator("[data-radix-dialog-overlay]").count(), 0, "mobile export sheet does not dim the editor");
      const viewportBounds = await viewport.boundingBox();
      const sheetBounds = await mobileSheet.boundingBox();
      assert.ok(viewportBounds && sheetBounds);
      assert.ok(sheetBounds.y > viewportBounds.y + viewportBounds.height * 0.55, "the mobile sheet leaves most of the viewport unobscured");
      await page.keyboard.press("Escape");
      await mobileSheet.waitFor({ state: "detached", timeout: 5000 });
      assert.equal(await exportButton.getAttribute("aria-expanded"), "false", "Escape closes the mobile export sheet");
      await exportButton.click();
      await mobileSheet.waitFor({ timeout: 5000 });
    }
    const scopes = panel.locator('input[name="design-export-scope"]');
    assert.equal(await scopes.nth(1).isEnabled(), true, `${format.toUpperCase()} enables group selection export`);
    await scopes.nth(1).check();
    await page.screenshot({ path: `${evidence}/paint-group-export-panel-${format}-${viewportLabel}.png`, animations: "disabled" });
    const downloadPromise = page.waitForEvent("download");
    await panel.getByTestId("design-export-download").click();
    const download = await downloadPromise;
    const path = await download.path();
    assert.ok(path, `${format.toUpperCase()} group download is available`);
    const bytes = await readFile(path);
    if (format === "obj") {
      assert.match(download.suggestedFilename(), /\.obj\.zip$/i);
      const entries = unzipSync(bytes);
      const text = new TextDecoder().decode(entries["design.obj"]);
      const objects = [...text.matchAll(/^o (.+)$/gm)].map(match => match[1]);
      assert.ok(objects.includes("PartTarget"));
      assert.ok(!objects.includes("PartSource"));
      assert.ok(entries["design.mtl"]);
      results.push({ format, selectedObjects: objects.length, mtlSidecar: true });
    } else if (format === "glb") {
      assert.match(download.suggestedFilename(), /\.glb$/i);
      const names = glbNames(bytes);
      assert.ok(names.includes("PartTarget"), `GLB includes target part: ${names.join(", ")}`);
      assert.ok(!names.includes("PartSource"), `GLB omits source part: ${names.join(", ")}`);
      results.push({ format, selectedNodes: names.length, targetPart: true, sourcePartExcluded: true });
    } else {
      assert.match(download.suggestedFilename(), /\.stl$/i);
      const selectedTriangles = bytes.readUInt32LE(80);
      assert.ok(selectedTriangles > 12, "selected STL includes the artwork in addition to the target box");
      await scopes.nth(0).check();
      const fullDownloadPromise = page.waitForEvent("download");
      await panel.getByTestId("design-export-download").click();
      const fullDownload = await fullDownloadPromise;
      const fullPath = await fullDownload.path();
      assert.ok(fullPath);
      const fullTriangles = (await readFile(fullPath)).readUInt32LE(80);
      assert.ok(fullTriangles > selectedTriangles, "full STL includes the unselected source part");
      results.push({ format, selectedTriangles, fullDesignTriangles: fullTriangles });
    }
    await panel.getByRole("button", { name: "Cancel" }).click();

    const parts = JSON.parse(await viewport.getAttribute("data-parts"));
    assert.ok(parts.length >= 1, `${format.toUpperCase()} exposes model parts for zone creation`);
    if (viewportWidth < 600) {
      const layersTab = page.getByTestId("sheet-tab").filter({ hasText: /Layers|图层/i });
      if (await layersTab.count()) await layersTab.click();
    }
    const zonesSection = page.getByTestId("zones-section");
    assert.equal(await zonesSection.count(), 1, `${format.toUpperCase()} renders the Zones section in the current workspace tab`);
    if (await zonesSection.getAttribute("data-open") !== "true") await page.getByTestId("zones-toggle").click();
    await page.getByTestId("add-zone").click();
    await page.getByTestId("add-zone-groups").click();
    await page.getByTestId("zone-draft-name").fill(`Export zone ${format}`);
    await page.locator(`[data-testid="zone-region-part"][data-index="${parts[0].index}"]`).click();
    await page.getByTestId("zone-draft-confirm").click();
    const zoneRow = page.getByTestId("zone-row").last();
    await zoneRow.waitFor({ timeout: 10000 });
    if (await zoneRow.getAttribute("data-selected") !== "true") await zoneRow.click();
    await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-zone-faces") ?? "[]").some(count => count > 0), null, { timeout: 10000 });
    await exportButton.click();
    const zonePanel = page.getByTestId("design-export-panel");
    if (viewportWidth < 600) {
      assert.equal(await page.locator("[data-radix-dialog-overlay]").count(), 0, "mobile zone export does not dim the editor");
      const viewportBounds = await viewport.boundingBox();
      const sheetBounds = await page.getByTestId("design-export-mobile-sheet").boundingBox();
      assert.ok(viewportBounds && sheetBounds);
      assert.ok(sheetBounds.y > viewportBounds.y + viewportBounds.height * 0.55, "the mobile zone sheet leaves most of the viewport unobscured");
    }
    const zoneScopes = zonePanel.locator('input[name="design-export-scope"]');
    assert.equal(await zoneScopes.nth(1).isEnabled(), true, `${format.toUpperCase()} enables a standalone face-based zone`);
    assert.match(await zonePanel.innerText(), /Only the zone's current faces are included/i);
    await zoneScopes.nth(1).check();
    await page.screenshot({ path: `${evidence}/selected-zone-export-panel-${format}-${viewportLabel}.png`, animations: "disabled" });
    const zoneDownloadPromise = page.waitForEvent("download", { timeout: 8000 });
    const zoneDownloadButton = zonePanel.getByTestId("design-export-download");
    assert.equal(await zoneDownloadButton.isEnabled(), true, `${format.toUpperCase()} zone export action is enabled`);
    await zoneDownloadButton.click();
    const zoneDownload = await zoneDownloadPromise;
    const zonePath = await zoneDownload.path();
    assert.ok(zonePath);
    const zoneBytes = await readFile(zonePath);
    const zoneGeometry = geometryCount(format, zoneBytes);
    assert.ok(zoneGeometry > 0, `${format.toUpperCase()} zone has geometry`);
    await zoneScopes.nth(0).check();
    const fullZoneDownloadPromise = page.waitForEvent("download");
    await zonePanel.getByTestId("design-export-download").click();
    const fullZoneDownload = await fullZoneDownloadPromise;
    const fullZonePath = await fullZoneDownload.path();
    assert.ok(fullZonePath);
    const fullZoneBytes = await readFile(fullZonePath);
    const wholeGeometry = geometryCount(format, fullZoneBytes);
    assert.ok(zoneGeometry < wholeGeometry, `${format.toUpperCase()} zone excludes geometry outside its face mask`);
    results.push({ format, zoneGeometryCount: zoneGeometry, wholeDesignGeometryCount: wholeGeometry, zoneOnly: true });
    await zonePanel.getByRole("button", { name: "Cancel" }).click();
    await page.screenshot({ path: `${evidence}/paint-group-${format}-${viewportLabel}.png`, animations: "disabled" });
    await page.screenshot({ path: `${evidence}/selected-zone-${format}-${viewportLabel}.png`, animations: "disabled" });

    if (format === "obj" && viewportWidth >= 600) {
      if (await zonesSection.getAttribute("data-open") !== "true") await page.getByTestId("zones-toggle").click();
      await page.getByTestId("add-zone").click();
      await page.getByTestId("zone-draft-name").fill("Plane zone export gate");
      await page.getByTestId("zone-draft-confirm").click();
      const planeZoneRow = page.getByTestId("zone-row").last();
      await planeZoneRow.waitFor({ timeout: 10000 });
      if (await planeZoneRow.getAttribute("data-selected") !== "true") await planeZoneRow.click();
      await exportButton.click();
      const planePanel = page.getByTestId("design-export-panel");
      assert.equal(await planePanel.locator('input[name="design-export-scope"]').nth(1).isEnabled(), false, "a plane-zone design disables face-zone geometry export");
    }
  }

  assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);
  assert.ok(writes.every(write => write.method === "PATCH" && write.path.endsWith("/designs")), `only the fixture design's mocked autosave is expected: ${JSON.stringify(writes)}`);
  console.log(JSON.stringify({ viewport: { width: viewportWidth, height: viewportHeight }, selectedScopeDownloads: results, browserErrors: 0, mockedDraftAutosaveRequests: writes.length, externalBackendWrites: 0, evidence }, null, 2));
} finally {
  await browser.close();
}
