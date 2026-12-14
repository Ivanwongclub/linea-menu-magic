import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.Q01_BASE_URL ?? "http://127.0.0.1:4186";
const evidence = process.env.Q01_EDITOR_OVERLAY_EVIDENCE ?? "/Users/a1234/.codex/visualizations/2026/12/07/wincyc-editor-appearance-picker-mocked";
const viewports = [{ width: 390, height: 844 }, { width: 1440, height: 900 }];
const env = await readFile(".env", "utf8").catch(() => "");
const supabaseUrl = env.match(/^\s*VITE_SUPABASE_URL\s*=\s*["']?([^"'#\s]+)/m)?.[1];
if (!supabaseUrl) throw new Error("VITE_SUPABASE_URL is required to mock the configured backend.");
const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
const authKey = `sb-${projectRef}-auth-token`;
const apiOrigin = new URL(supabaseUrl).origin;
const productId = "q01-overlay-product";
const designId = "q01-overlay-design";
const modelPath = "q01-overlay/model.obj";
const objectBytes = Buffer.from("mtllib materials.mtl\no BrassPart\nv -10 -10 0\nv 10 -10 0\nv 0 10 0\nusemtl Brass\nf 1 2 3\n");
const materialBytes = Buffer.from("newmtl Brass\nKd 0.68 0.42 0.18\nKs 0.3 0.3 0.3\nNs 40\n");
const product = {
  id: productId, slug: "q01-overlay", name: "Overlay Audit Fixture", item_code: "Q01-OVERLAY",
  model_storage_path: modelPath, model_scale_status: "confirmed", model_scale_factor: 1, model_scale_reference_variant_id: "q01-size",
  model_branding_groups: [], model_branding_reference: null, default_finish_id: null,
  material: { is_metal: false },
  product_size_variants: [{ id: "q01-size", size_label: "20 mm", size_primary_mm: 20, size_ligne: null, is_default: true, sort_order: 0 }],
  product_colours: [],
};
const recipe = { recipe_version: 3, size_variant_id: "q01-size", finish_id: null, colour_id: null, view: { ruler: false, original_lettering: false }, layers: [], zones: [], hidden_groups: [] };
const design = { id: designId, name: "Overlay audit fixture", product_id: productId, draft_recipe: recipe, current_version_id: null, status: "draft" };
const now = Math.floor(Date.now() / 1000);
const user = { id: "q01-overlay-user", aud: "authenticated", role: "authenticated", email: "mock@local.test", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, created_at: new Date().toISOString() };
const session = { access_token: "q01-overlay-token", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: "q01-overlay-refresh", user };
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const reports = [];
try {
  for (const viewport of viewports) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: viewport.width < 600, hasTouch: viewport.width < 600 });
    const errors = [];
    const mockedWrites = [];
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    await page.addInitScript(({ authSession, storageKey }) => localStorage.setItem(storageKey, JSON.stringify(authSession)), { authSession: session, storageKey: authKey });
    await context.route("**/*", async route => {
      const request = route.request();
      const url = new URL(request.url());
      const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,HEAD,POST,PATCH,OPTIONS", "access-control-allow-credentials": "true" };
      if (url.origin === new URL(base).origin || ["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) return route.continue();
      if (url.origin === apiOrigin && url.pathname.startsWith("/auth/v1/")) {
        if (url.pathname.endsWith("/user")) return route.fulfill({ json: user, headers: cors });
        return route.fulfill({ json: { ...session, user }, headers: cors });
      }
      if (url.origin === apiOrigin && url.pathname.startsWith("/rest/v1/")) {
        if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
        const table = url.pathname.split("/").pop();
        if (request.method() !== "GET" && request.method() !== "HEAD") mockedWrites.push({ method: request.method(), path: url.pathname });
        if (table === "designs" && request.method() === "GET") return route.fulfill({ json: [design], headers: cors });
        if (table === "designs" && request.method() === "PATCH") {
          const patch = request.postDataJSON();
          Object.assign(design, patch);
          return route.fulfill({ json: [{ id: designId }], headers: cors });
        }
        if (table === "products") return route.fulfill({ json: [product], headers: cors });
        if (["finishes", "product_finishes", "product_model_formats", "brand_memberships"].includes(table)) return route.fulfill({ json: [], headers: cors });
        if (url.pathname.includes("/rpc/")) return route.fulfill({ json: false, headers: cors });
        return route.fulfill({ json: [], headers: cors });
      }
      if (url.origin === apiOrigin && url.pathname.includes("/storage/v1/object/public/product-models/")) {
        const path = decodeURIComponent(url.pathname.split("/storage/v1/object/public/product-models/")[1] ?? "");
        if (path === modelPath) return route.fulfill({ body: objectBytes, contentType: "text/plain", headers: cors });
        if (path.endsWith("materials.mtl")) return route.fulfill({ body: materialBytes, contentType: "text/plain", headers: cors });
        return route.fulfill({ status: 404, body: "Not found", headers: cors });
      }
      return route.abort();
    });

    await page.goto(`${base}/designer-studio/editor/${designId}`, { waitUntil: "domcontentloaded" });
    const rejectCookies = page.getByRole("button", { name: "Reject All" });
    if (await rejectCookies.isVisible().catch(() => false)) await rejectCookies.click();
    const viewportEl = page.getByTestId("editor-viewport");
    await viewportEl.locator("canvas").first().waitFor({ timeout: 30000 });
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="editor-viewport"]');
      return el?.getAttribute("data-model-mesh-total") === "1";
    }, null, { timeout: 30000 });
    await page.getByTestId("parts-toggle").click();
    await page.getByTestId("part-row").getByTestId("part-select").click();
    const properties = page.getByTestId("part-properties");
    await properties.waitFor({ timeout: 15000 });
    const appearance = properties.locator('[data-testid="appearance-control"]');
    await appearance.getByTestId("appearance-mode").click();
    await page.getByRole("option", { name: "Plated" }).click();
    const openPicker = appearance.getByTestId("appearance-choose");
    await openPicker.click();
    const picker = page.getByTestId("appearance-picker");
    await picker.waitFor({ timeout: 10000 });
    await page.waitForTimeout(250);
    const overlayInfo = await page.evaluate(() => {
      const picker = document.querySelector("[data-testid=appearance-picker]");
      const ancestors = [];
      for (let node = picker; node && ancestors.length < 6; node = node.parentElement) ancestors.push({ tag: node.tagName.toLowerCase(), role: node.getAttribute("role"), ariaModal: node.getAttribute("aria-modal"), state: node.getAttribute("data-state") });
      const overlays = [...document.querySelectorAll('[data-radix-dialog-overlay]')];
      const pickerContent = document.querySelector('[data-testid="appearance-picker"]')?.closest('[data-radix-dialog-content]');
      return {
        overlays: overlays.length,
        overlayBackgrounds: overlays.map(node => getComputedStyle(node).backgroundColor),
        overlayFilters: overlays.map(node => getComputedStyle(node).backdropFilter),
        pickerAncestors: ancestors,
      };
    });
    assert.equal(overlayInfo.overlays, 0, "the appearance sheet must not mount a full-screen dimming overlay");
    assert.equal(await page.getByTestId("appearance-picker").count(), 1);
    const canvasBox = await viewportEl.locator("canvas").first().boundingBox();
    assert.ok(canvasBox && canvasBox.width > 0 && canvasBox.height > 0);
    if (viewport.width < 600) {
      assert.ok(canvasBox.y < viewport.height && canvasBox.y + canvasBox.height > 0, "the 3D canvas remains in the viewport while the sheet is open");
    }
    const imagePath = `${evidence}/appearance-picker-${viewport.width}x${viewport.height}.png`;
    await page.screenshot({ path: imagePath, animations: "disabled" });
    await page.keyboard.press("Escape");
    await picker.waitFor({ state: "detached", timeout: 10000 });
    if (viewport.width < 600) await page.locator('[data-testid="sheet-tab"][data-tab="layers"]').click();
    await page.getByTestId("add-paint-group").click();
    const paintGroupPanel = page.getByTestId("paint-group-dialog");
    await paintGroupPanel.waitFor({ timeout: 10000 });
    await page.waitForTimeout(550);
    const paintGroupOverlay = await page.evaluate(() => ({
      overlays: document.querySelectorAll("[data-radix-dialog-overlay]").length,
      backdropFilter: getComputedStyle(document.querySelector("[data-testid='paint-group-dialog']")).backdropFilter,
      ariaModal: document.querySelector("[data-testid='paint-group-dialog']")?.getAttribute("aria-modal"),
      canvasPointerEvents: getComputedStyle(document.querySelector("[data-testid='editor-viewport'] canvas")).pointerEvents,
    }));
    assert.equal(paintGroupOverlay.overlays, 0, "Paint Group editor must not mount a full-screen backdrop");
    assert.equal(paintGroupOverlay.backdropFilter, "none", "Paint Group editor must not blur the live preview");
    assert.equal(paintGroupOverlay.ariaModal, "false", "Paint Group editor remains modeless");
    assert.equal(paintGroupOverlay.canvasPointerEvents, "auto", "the live canvas remains interactive outside the panel");
    const paintGroupBox = await paintGroupPanel.boundingBox();
    assert.ok(paintGroupBox);
    const visibleCanvas = viewport.width < 600
      ? Math.max(0, Math.min(canvasBox.y + canvasBox.height, paintGroupBox.y) - canvasBox.y)
      : Math.max(0, paintGroupBox.x - canvasBox.x);
    if (viewport.width < 600) assert.ok(visibleCanvas >= 200, `keep at least 200px of the model visible above the panel; visible=${visibleCanvas}`);
    else assert.ok(visibleCanvas >= canvasBox.width - 100, `desktop panel should overlap no more than 100px of canvas; visible=${visibleCanvas} canvas=${canvasBox.width}`);
    const paintGroupImagePath = `${evidence}/paint-group-panel-${viewport.width}x${viewport.height}.png`;
    const paintGroupName = page.getByTestId("paint-group-name");
    await paintGroupName.fill(`Cancelled ${viewport.width}`);
    const paintGroupMember = page.locator('[data-testid="paint-group-member"][data-kind="part"][data-member-id="0"]');
    await paintGroupMember.check();
    await page.screenshot({ path: paintGroupImagePath, animations: "disabled" });
    await page.getByTestId("cancel-paint-group").click();
    await paintGroupPanel.waitFor({ state: "detached", timeout: 10000 });
    assert.equal(await page.getByTestId("paint-group-row").count(), 0, "Cancel must leave the recipe unchanged");
    await page.getByTestId("add-paint-group").click();
    await page.getByTestId("paint-group-name").fill(`Saved ${viewport.width}`);
    await page.getByTestId("paint-group-member").first().check();
    await page.getByTestId("save-paint-group").click();
    await page.getByTestId("paint-group-row").waitFor({ timeout: 10000 });
    const savedName = await page.getByTestId("paint-group-row").innerText();
    assert.match(savedName, new RegExp(`Saved ${viewport.width}`), "Save must persist the group in the in-memory design fixture");
    if (viewport.width < 600) await page.locator('[data-testid="sheet-tab"][data-tab="layers"]').click();
    await page.getByTestId("paint-group-row").getByTestId("edit-paint-group").evaluate(button => button.click());
    await paintGroupPanel.waitFor({ timeout: 5000 });
    await page.getByTestId("paint-group-name").fill(`Edited ${viewport.width}`);
    await page.keyboard.press("Escape");
    await paintGroupPanel.waitFor({ state: "detached", timeout: 10000 });
    assert.match(await page.getByTestId("paint-group-row").innerText(), new RegExp(`Saved ${viewport.width}`), "Escape cancels editing without changing the saved group");
    assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);
    reports.push({ viewport, overlayInfo, canvasBox, paintGroupOverlay: { ...paintGroupOverlay, bounds: paintGroupBox, visibleCanvas }, appearancePickerScreenshot: imagePath, paintGroupScreenshot: paintGroupImagePath, browserErrors: errors.length, mockedDraftWrites: mockedWrites.length });
    await context.close();
  }
  console.log(JSON.stringify({ reports, externalBackendWrites: 0, backend: "all Auth/REST/Storage traffic mocked; appearance draft PATCHes retained in memory only", evidence }, null, 2));
} finally {
  await browser.close();
}
