import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.Q01_BASE_URL ?? "http://127.0.0.1:4186";
const evidence = process.env.Q01_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/07/wincyc-product-preview-mocked";
const viewports = [
  { width: 320, height: 740 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];
const envText = await readFile(".env", "utf8").catch(() => "");
const supabaseUrl = envText.match(/^\s*VITE_SUPABASE_URL\s*=\s*["']?([^"'#\s]+)/m)?.[1];
if (!supabaseUrl) throw new Error("Set VITE_SUPABASE_URL in .env so the fixture can mock the configured Supabase origin.");
const appOrigin = new URL(base).origin;
const apiOrigin = new URL(supabaseUrl).origin;
const productId = "q01-preview-product";
const primaryPath = "q01-preview/sample.stl";
const alternatePath = "q01-preview/sample.obj";
const alternateStl = `solid sample\n facet normal 0 0 1\n  outer loop\n   vertex -1 -1 0\n   vertex 1 -1 0\n   vertex 0 1 0\n  endloop\n endfacet\nendsolid sample\n`;
const alternateObj = `o PreviewSample\nv -1 -1 0\nv 1 -1 0\nv 0 1 0\nf 1 2 3\n`;
const finish = {
  id: "q01-finish", cyc_code: "MOCK-NI-01", marketing_name: "Fixture Nickel", marketing_name_zh_hant: null,
  marketing_name_zh_hans: null, factory_name_en: "Mock nickel finish", hex_approx: "#AEB5BD", base_color_hex: "#AEB5BD",
  oxide_color_hex: null, swatch_url: null, is_public: true, is_standard: false, metalness: 0.9, roughness: 0.26, anisotropy: 0, sort_order: 0,
  process: null, base_family: null, surface: null, tone: null, effect: null, tint: null, coating: null, pattern: null,
};
const attachedFinish = { sort_order: 0, finishes: finish };
const product = {
  id: productId, slug: "q01-preview", name: "Q01 Preview Button", name_en: "Q01 Preview Button",
  item_code: "Q01-001", status: "active", is_public: true, is_customizable: true,
  model_storage_path: primaryPath, model_url: null, model_scale_status: "confirmed", model_scale_factor: 1,
  model_scale_reference_variant_id: "q01-size", material_id: "q01-material", default_finish_id: null,
  material: { id: "q01-material", name: "Metal", slug: "metal", is_metal: true, is_sustainable: false },
  product_size_variants: [{ id: "q01-size", size_label: "20 mm", size_primary_mm: 20, size_secondary_mm: null, thickness_mm: 2, weight_g: 1, is_default: true, sort_order: 0 }],
  product_colours: [
    { id: "q01-navy", name: "Midnight Navy", hex: "#233A5E", sort_order: 0 },
    { id: "q01-teal", name: "Deep Teal", hex: "#1F7066", sort_order: 1 },
  ],
  product_category_map: [], product_material_map: [], attachment: null, product_finishes: [attachedFinish], product_compliance_map: [],
  product_industry_map: [], product_certification_map: [], product_tag_map: [], product_images: [], product_finishes: [],
};
const formatRows = [
  { product_id: productId, format: "stl", storage_path: primaryPath, primary_storage_path: primaryPath, raw_primary: 20, scale_factor: 1 },
  { product_id: productId, format: "obj", storage_path: alternatePath, primary_storage_path: primaryPath, raw_primary: 20, scale_factor: 1 },
];
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const outcomes = [];
const allModelRequests = [];
try {
  for (const viewport of viewports) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: viewport.width < 600, hasTouch: viewport.width < 600 });
    const pageErrors = [];
    await context.addInitScript(() => localStorage.removeItem("designer-studio:model-format:q01-preview-product"));
    const page = await context.newPage();
    const writes = [];
    const modelRequests = [];
    context.on("page", page => {
      page.on("pageerror", error => pageErrors.push(error.message));
      page.on("console", message => { if (message.type() === "error") pageErrors.push(message.text()); });
    });
    await context.route("**/*", async route => {
      const request = route.request();
      const url = new URL(request.url());
      const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,HEAD,OPTIONS", "access-control-allow-credentials": "true" };
      if (url.origin === appOrigin || ["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) return route.continue();
      if (url.origin === apiOrigin && url.pathname.startsWith("/rest/v1/")) {
        if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
        if (request.method() !== "GET" && request.method() !== "HEAD") {
          writes.push({ method: request.method(), path: url.pathname });
          return route.fulfill({ status: 405, json: { message: "Writes are disabled in this fixture." }, headers: cors });
        }
        const table = url.pathname.split("/").pop();
        if (table === "products") return route.fulfill({ json: [product], headers: cors });
        if (table === "product_model_formats") return route.fulfill({ json: formatRows, headers: cors });
        if (table === "product_finishes") return route.fulfill({ json: [attachedFinish], headers: cors });
        return route.fulfill({ json: [], headers: cors });
      }
      if (url.origin === apiOrigin && url.pathname.includes("/storage/v1/object/public/product-models/")) {
        const path = decodeURIComponent(url.pathname.split("/storage/v1/object/public/product-models/")[1] ?? "");
        modelRequests.push(path);
        allModelRequests.push(path);
        if (path === primaryPath) return route.fulfill({ body: alternateStl, contentType: "model/stl", headers: cors });
        if (path === alternatePath) return route.fulfill({ body: alternateObj, contentType: "text/plain", headers: cors });
        return route.fulfill({ status: 404, body: "Not found", headers: cors });
      }
      if (url.origin === apiOrigin && url.pathname.startsWith("/auth/v1/")) return route.fulfill({ status: 200, json: null, headers: cors });
      return route.abort();
    });

    for (const path of ["/products/q01-preview", "/designer-studio/products/q01-preview"]) {
      await page.goto(`${base}${path}`, { waitUntil: "domcontentloaded" });
      const rejectCookies = page.getByRole("button", { name: "Reject All" });
      if (await rejectCookies.isVisible().catch(() => false)) await rejectCookies.click();
      if (path.startsWith("/products/")) await page.getByTestId("gallery-3d").click();
      const stage = page.getByTestId("product-model-stage");
      const controls = page.getByTestId(viewport.width < 1024 ? "product-preview-controls-mobile" : "product-preview-controls-desktop");
      await stage.waitFor({ timeout: 15000 });
      await page.waitForFunction(() => document.querySelector('[data-testid="product-model-stage"] canvas')?.dataset.modelReady === "true", null, { timeout: 20000 });
      await controls.waitFor({ timeout: 10000 });
      const select = controls.getByTestId("colour-swatch").nth(1);
      await select.click();
      assert.equal(await select.getAttribute("aria-pressed"), "true", `${path} should mark the selected swatch`);
      await controls.getByRole("button", { name: /custom/i }).click();
      const picker = controls.getByTestId("inline-custom-colour");
      await picker.waitFor({ timeout: 5000 });
      const hexInput = picker.getByRole("textbox").first();
      await hexInput.fill("#D4245A");
      await page.waitForFunction(() => {
        const swatch = document.querySelector('[data-testid="selected-model-colour"] span[style]');
        return swatch && getComputedStyle(swatch).backgroundColor === "rgb(212, 36, 90)";
      });
      assert.equal(await picker.locator("output").innerText().then(text => text.toUpperCase()), "#D4245A", "custom HEX edits should update the preview colour before Apply");
      await page.screenshot({ path: `${evidence}/${path.includes("designer-studio") ? "trim" : "product"}-${viewport.width}x${viewport.height}-custom-colour.png`, animations: "disabled" });
      await picker.getByRole("button", { name: /cancel/i }).last().click();
      const finishSelect = controls.getByTestId("product-preview-finish");
      await finishSelect.selectOption("q01-finish");
      assert.equal(await finishSelect.inputValue(), "q01-finish", `${path} should select an attached finish option`);
      const alternateModelResponse = page.waitForResponse(response => response.url().includes(alternatePath), { timeout: 20000 });
      await controls.getByTestId("model-format-select").selectOption("obj");
      await alternateModelResponse;
      await page.waitForFunction(() => document.querySelector('[data-testid="product-model-stage"] canvas')?.dataset.modelReady === "true", null, { timeout: 20000 });
      assert.ok(modelRequests.includes(alternatePath), `${path} should fetch/render the selected OBJ format`);
      const canvasBox = await stage.locator("canvas").boundingBox();
      const controlBox = await controls.boundingBox();
      if (viewport.width < 600) {
        assert.ok(canvasBox && controlBox, "mobile canvas and controls must both be in layout");
        await controls.scrollIntoViewIfNeeded();
        const viewportBox = { x: 0, y: 0, width: viewport.width, height: viewport.height };
        const stageAfterScroll = await stage.boundingBox();
        const controlAfterScroll = await controls.boundingBox();
        assert.ok(stageAfterScroll && controlAfterScroll);
        assert.ok(stageAfterScroll.y < viewportBox.height && stageAfterScroll.y + stageAfterScroll.height > 0, "sticky preview remains visible while controls are used");
        assert.ok(controlAfterScroll.y < viewportBox.height && controlAfterScroll.y + Math.min(controlAfterScroll.height, 180) > 0, "colour/finish controls remain reachable in the mobile viewport");
        assert.equal(await page.locator("[data-radix-dialog-overlay]").count(), 0, "mobile custom colour editor must not dim the page");
      }
      await page.screenshot({ path: `${evidence}/${path.includes("designer-studio") ? "trim" : "product"}-${viewport.width}x${viewport.height}-alternate-format.png`, animations: "disabled" });
      outcomes.push({ route: path, viewport, swatchesInteractive: true, customHexLive: true, finish: "fixture-nickel", selectedFormat: "obj", alternateModelFetched: true });
    }
    assert.deepEqual(pageErrors, [], `${viewport.width}x${viewport.height} browser errors: ${pageErrors.join(" | ")}`);
    assert.deepEqual(writes, [], `unexpected backend writes: ${JSON.stringify(writes)}`);
    await context.close();
  }
  console.log(JSON.stringify({ outcomes, browserErrors: 0, backendWrites: 0, requestedModelPaths: [...new Set(allModelRequests)], evidence }, null, 2));
} finally {
  await browser.close();
}
