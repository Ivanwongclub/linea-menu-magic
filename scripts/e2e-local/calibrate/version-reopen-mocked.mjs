import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { deflateSync } from "node:zlib";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4186";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/06/wincyc-version-reopen";
const localEnv = await readFile(".env", "utf8").catch(() => "");
const supabaseUrl = localEnv.match(/^\s*VITE_SUPABASE_URL\s*=\s*["']?([^"'#\s]+)/m)?.[1];
if (!supabaseUrl) throw new Error("The mocked browser fixture needs the local VITE_SUPABASE_URL to derive Supabase's local storage key.");
const supabaseProjectRef = new URL(supabaseUrl).hostname.split(".")[0];
const authStorageKey = `sb-${supabaseProjectRef}-auth-token`;
const designId = "design-reopen-fixture";
const versionId = "version-reopen-fixture";
const modelPath = "history/model.obj";
const currentModelPath = "current/model.obj";
const modelBytes = Buffer.from("mtllib materials.mtl\nv -10 -10 0\nv 10 -10 0\nv 0 10 0\nusemtl Brass\nf 1 2 3\n");
const materialBytes = Buffer.from("newmtl Brass\nKd 0.7 0.4 0.2\nmap_Kd texture.png\n");
function pngChunk(type, data) {
  const name = Buffer.from(type);
  const body = Buffer.concat([name, data]);
  let crc = 0xffffffff;
  for (const byte of body) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  return Buffer.concat([length, body, checksum]);
}
const textureHeader = Buffer.alloc(13);
textureHeader.writeUInt32BE(1, 0); textureHeader.writeUInt32BE(1, 4); textureHeader[8] = 8; textureHeader[9] = 6;
const textureBytes = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  pngChunk("IHDR", textureHeader),
  pngChunk("IDAT", deflateSync(Buffer.from([0, 255, 255, 255, 255]))),
  pngChunk("IEND", Buffer.alloc(0)),
]);
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const digest = sha(modelBytes);
const now = Math.floor(Date.now() / 1000);
const user = { id: "mock-editor-user", aud: "authenticated", role: "authenticated", email: "mock@local.test", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, created_at: new Date().toISOString() };
const session = { access_token: "mock-access-token", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: "mock-refresh-token", user };
const product = {
  id: "product-reopen-fixture", slug: "version-reopen-fixture", name: "Version Reopen Fixture", item_code: "E2E-VERSION-REOPEN",
  model_storage_path: currentModelPath, default_finish_id: null, model_scale_status: "confirmed", model_scale_factor: 1,
  model_scale_reference_variant_id: "size-reopen-fixture", model_branding_groups: [], model_branding_reference: null,
  material: { is_metal: false }, product_size_variants: [{ id: "size-reopen-fixture", size_label: "20 mm", size_ligne: null, size_primary_mm: 20, is_default: true, sort_order: 0 }], product_colours: [],
};
const snapshot = {
  snapshot_version: 2, saved_at: new Date().toISOString(),
  product: { id: product.id, slug: product.slug, name: product.name, item_code: product.item_code, is_metal: false },
  finish: null, size_variant: { id: "size-reopen-fixture", size_label: "20 mm", size_ligne: null, size_primary_mm: 20 }, colour: null,
  model: { storage_path: modelPath, sha256: digest, scale_factor: 1, scale_status: "confirmed", scale_reference_variant_id: "size-reopen-fixture", scale_reference_size_primary_mm: 20, branding_group_indices: [], dependencies: [
    { storage_path: "history/materials.mtl", sha256: sha(materialBytes) },
    { storage_path: "history/texture.png", sha256: sha(textureBytes) },
  ] },
};
const versionRecipe = { recipe_version: 3, source_version_id: versionId, size_variant_id: "size-reopen-fixture", finish_id: null, colour_id: null, view: { ruler: false, original_lettering: false }, layers: [], hidden_groups: [], zones: [] };
const design = { id: designId, name: "Historical model reopen", product_id: product.id, draft_recipe: versionRecipe };
const requests = [];
let corruptHistoricalModel = false;

await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await page.addInitScript(({ authSession, storageKey }) => {
    localStorage.setItem(storageKey, JSON.stringify(authSession));
  }, { authSession: session, storageKey: authStorageKey });
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    requests.push({ method: request.method(), path: url.pathname, query: url.search });
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PATCH,OPTIONS", "access-control-allow-credentials": "true" };
    if (url.origin === new URL(base).origin || ["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) return route.continue();
    if (url.pathname === "/auth/v1/user") return route.fulfill({ json: user, headers });
    if (url.pathname.startsWith("/auth/v1/")) return route.fulfill({ json: { access_token: session.access_token, token_type: "bearer", expires_in: 3600, refresh_token: session.refresh_token, user }, headers });
    if (url.pathname.startsWith("/rest/v1/")) {
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (url.pathname.endsWith("/designs") && request.method() === "GET") return route.fulfill({ json: [design], headers });
      if (url.pathname.endsWith("/designs") && request.method() === "PATCH") {
        const patch = request.postDataJSON();
        design.draft_recipe = patch.draft_recipe;
        return route.fulfill({ json: [{ id: designId }], headers });
      }
      if (url.pathname.endsWith("/design_versions")) return route.fulfill({ json: { recipe: versionRecipe, snapshot }, headers });
      if (url.pathname.endsWith("/products")) return route.fulfill({ json: [product], headers });
      if (url.pathname.endsWith("/product_model_formats") || url.pathname.endsWith("/finishes") || url.pathname.endsWith("/product_finishes") || url.pathname.endsWith("/brand_memberships")) return route.fulfill({ json: [], headers });
      if (url.pathname.endsWith("/rpc/user_is_catalogue_editor")) return route.fulfill({ json: false, headers });
      return route.fulfill({ json: [], headers });
    }
    if (url.pathname.endsWith("/product-models/history/materials.mtl") || url.pathname.endsWith("/product-models/current/materials.mtl")) {
      return route.fulfill({ body: materialBytes, headers, contentType: "text/plain" });
    }
    if (url.pathname.endsWith("/product-models/history/texture.png") || url.pathname.endsWith("/product-models/current/texture.png")) {
      const bytes = corruptHistoricalModel && url.pathname.includes("/history/") ? Buffer.from("different texture bytes") : textureBytes;
      return route.fulfill({ body: bytes, headers, contentType: "image/png" });
    }
    if (url.pathname.endsWith(`/product-models/${modelPath}`) || url.pathname.endsWith(`/product-models/public/${modelPath}`) || url.pathname.endsWith(`/product-models/${currentModelPath}`)) {
      return route.fulfill({ body: modelBytes, headers, contentType: "text/plain" });
    }
    return route.abort();
  });

  const open = async () => {
    await page.goto(`${base}/designer-studio/editor/${designId}`, { waitUntil: "domcontentloaded" });
    const consent = page.getByRole("button", { name: "Reject All" });
    if (await consent.isVisible().catch(() => false)) await consent.click();
  };
  await open();
  await page.waitForFunction(() => !!document.querySelector('[data-testid="editor-viewport"] canvas') || !!document.querySelector('[data-testid="editor-viewport"]'), { timeout: 30000 });
  if (!await page.getByTestId("editor-viewport").count()) {
    throw new Error(`Historical version could not be restored: ${await page.locator("body").innerText()}`);
  }
  let viewport = page.getByTestId("editor-viewport");
  await viewport.locator("canvas").first().waitFor({ timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-model-mesh-total") === "1");
  assert.ok(requests.some(item => item.path.endsWith("/product-models/history/model.obj")), "the historic Storage object is requested");
  assert.ok(requests.some(item => item.path.endsWith("/product-models/history/materials.mtl")) && requests.some(item => item.path.endsWith("/product-models/history/texture.png")), "external MTL and texture resources are requested and verified");
  assert.ok(!requests.some(item => item.path.endsWith("/product-models/current/model.obj")), "reopen does not silently use the current product model");
  await page.screenshot({ path: `${evidence}/restored-version.png`, animations: "disabled" });

  await page.getByTestId("document-designs-link").click();
  await page.waitForURL("**/designer-studio/designs", { timeout: 20000 });
  await page.goBack({ waitUntil: "domcontentloaded" });
  await page.waitForURL(`**/designer-studio/editor/${designId}`, { timeout: 20000 });
  viewport = page.getByTestId("editor-viewport");
  await viewport.locator("canvas").first().waitFor({ timeout: 30000 });
  assert.ok(requests.filter(item => item.path.endsWith("/product-models/history/model.obj")).length >= 2, "navigating away and back revalidates and reloads historical model bytes");

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByTestId("editor-viewport").locator("canvas").first().waitFor({ timeout: 30000 });

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  const sidecarReadsBeforeMutation = requests.filter(item => item.path.endsWith("/product-models/history/texture.png")).length;
  corruptHistoricalModel = true;
  await page.reload({ waitUntil: "domcontentloaded" });
  const unavailableHeading = page.getByRole("heading", { name: "Saved version unavailable" });
  try {
    await unavailableHeading.waitFor({ timeout: 30000 });
  } catch (error) {
    const body = (await page.locator("body").innerText()).slice(0, 2000);
    const sidecarReadsAfterMutation = requests.filter(item => item.path.endsWith("/product-models/history/texture.png")).length;
    throw new Error(`Changed historical sidecar did not fail closed. Reads before=${sidecarReadsBeforeMutation}, after=${sidecarReadsAfterMutation}; sourceVersionId=${design.draft_recipe.source_version_id ?? "<missing>"}; page=${JSON.stringify(body)}; cause=${error instanceof Error ? error.message : String(error)}`);
  }
  assert.ok(requests.filter(item => item.path.endsWith("/product-models/history/texture.png")).length > sidecarReadsBeforeMutation, "the historical texture sidecar is fetched again after the cache is disabled");
  assert.equal(await page.getByTestId("editor-viewport").count(), 0, "unverified historical bytes do not render a fallback product model");
  await page.screenshot({ path: `${evidence}/unavailable-version.png`, animations: "disabled" });
  const liveModelRequest = page.waitForRequest(request => new URL(request.url()).pathname.endsWith("/product-models/current/model.obj"), { timeout: 20000 });
  await page.getByRole("button", { name: "Open with current product" }).click();
  await liveModelRequest;
  await page.getByTestId("editor-viewport").waitFor({ timeout: 30000 });
  await page.getByTestId("editor-viewport").locator("canvas").first().waitFor({ timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-model-mesh-total") === "1");
  assert.equal(design.draft_recipe.source_version_id, undefined, "explicit fallback removes the source version from the autosaved draft");
  assert.ok(requests.some(item => item.method === "PATCH" && item.path.endsWith("/designs")), "the explicit fallback persists through the draft update path");
  assert.ok(requests.some(item => item.path.endsWith("/product-models/current/model.obj")), "the live model is requested only after the explicit fallback");
  assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({ restoredHistoricalPath: modelPath, verifiedSidecars: ["materials.mtl", "texture.png"], reloadRevalidatedHash: true, mismatchFailsClosed: true, explicitFallbackClearsPointer: true, browserErrors: 0, backend: "fully mocked; no database or Storage writes", evidence }, null, 2));
} finally {
  await browser.close();
}
