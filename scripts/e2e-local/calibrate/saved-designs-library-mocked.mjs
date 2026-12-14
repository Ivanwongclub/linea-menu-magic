import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4186";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/07/wincyc-saved-designs-mocked";
const width = Number(process.env.G1_VIEWPORT_WIDTH ?? 1440);
const height = Number(process.env.G1_VIEWPORT_HEIGHT ?? 900);
const localEnv = await readFile(".env", "utf8").catch(() => "");
const supabaseUrl = localEnv.match(/^\s*VITE_SUPABASE_URL\s*=\s*["']?([^"'#\s]+)/m)?.[1];
if (!supabaseUrl) throw new Error("The mocked browser fixture needs VITE_SUPABASE_URL to derive Supabase's local auth key.");
const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
const authStorageKey = `sb-${projectRef}-auth-token`;

const ids = { current: "saved-library-current-design", target: "saved-library-target-design" };
const modelPath = "saved-library/sample.obj";
const modelBytes = Buffer.from("o SampleButton\nv -10 -8 0\nv 10 -8 0\nv 0 10 0\nf 1 2 3\n");
const product = {
  id: "saved-library-product", slug: "saved-library-sample", name: "Saved Library Sample Button", item_code: "SKU-LIB-001",
  model_storage_path: modelPath, model_scale_status: "confirmed", model_scale_factor: 1, model_scale_reference_variant_id: "saved-library-size",
  model_branding_groups: [], model_branding_reference: null, material: { is_metal: false }, default_finish_id: null,
  product_size_variants: [{ id: "saved-library-size", size_label: "20 mm", size_primary_mm: 20, is_default: true, sort_order: 0 }], product_colours: [],
};
const recipe = { recipe_version: 3, size_variant_id: "saved-library-size", finish_id: null, colour_id: null, view: { ruler: false, original_lettering: false }, layers: [], zones: [], hidden_groups: [] };
const designRows = new Map([
  [ids.current, {
    id: ids.current, name: "Current working design", product_id: product.id, draft_recipe: recipe, current_version_id: null,
    status: "draft", updated_at: "2026-12-06T12:00:00.000Z", draft_updated_at: "2026-12-06T12:00:00.000Z",
    product: { slug: product.slug, name: product.name, item_code: product.item_code }, design_versions: [],
  }],
  [ids.target, {
    id: ids.target, name: "MO09 Brushed Sample", product_id: product.id, draft_recipe: recipe, current_version_id: null,
    status: "draft", updated_at: "2026-12-07T12:00:00.000Z", draft_updated_at: "2026-12-07T12:00:00.000Z",
    product: { slug: product.slug, name: product.name, item_code: product.item_code }, design_versions: [{ id: "saved-library-version-1" }],
  }],
]);
const now = Math.floor(Date.now() / 1000);
const user = { id: "mock-saved-library-user", aud: "authenticated", role: "authenticated", email: "mock@local.test", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, created_at: new Date().toISOString() };
const session = { access_token: "mock-saved-library-access", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: "mock-saved-library-refresh", user };

await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: width < 600, hasTouch: width < 600 });
  const errors = [];
  const externalWrites = [];
  context.on("page", page => {
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  });
  await context.addInitScript(({ authSession, storageKey, appOrigin }) => {
    if (location.origin !== appOrigin) return;
    localStorage.setItem(storageKey, JSON.stringify(authSession));
  }, { authSession: session, storageKey: authStorageKey, appOrigin: new URL(base).origin });
  await context.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,HEAD,OPTIONS,PATCH", "access-control-allow-credentials": "true" };
    if (url.origin === new URL(base).origin || ["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) return route.continue();
    if (url.pathname === "/auth/v1/user") return route.fulfill({ json: user, headers });
    if (url.pathname.startsWith("/auth/v1/")) return route.fulfill({ json: { access_token: session.access_token, token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: session.refresh_token, user }, headers });
    if (url.pathname.startsWith("/rest/v1/")) {
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (request.method() !== "GET" && !url.pathname.includes("/rpc/")) externalWrites.push({ method: request.method(), path: url.pathname });
      if (url.pathname.endsWith("/designs")) {
        if (request.method() === "PATCH") {
          const id = new URLSearchParams(url.search).get("id")?.replace(/^eq\./, "");
          const row = id ? designRows.get(id) : undefined;
          if (row) Object.assign(row, request.postDataJSON());
          return route.fulfill({ json: row ? [{ id }] : [], headers });
        }
        const id = new URLSearchParams(url.search).get("id")?.replace(/^eq\./, "");
        return route.fulfill({ json: id ? (designRows.has(id) ? [{ ...designRows.get(id) }] : []) : [...designRows.values()], headers });
      }
      if (url.pathname.endsWith("/products")) return route.fulfill({ json: [product], headers });
      if (url.pathname.endsWith("/design_versions") || url.pathname.endsWith("/finishes") || url.pathname.endsWith("/product_finishes") || url.pathname.endsWith("/brand_memberships") || url.pathname.endsWith("/product_model_formats")) return route.fulfill({ json: [], headers });
      if (url.pathname.includes("/rpc/")) return route.fulfill({ json: false, headers });
      return route.fulfill({ json: [], headers });
    }
    if (url.pathname.endsWith(`/product-models/${modelPath}`)) return route.fulfill({ body: modelBytes, headers, contentType: "text/plain" });
    return route.abort();
  });

  const page = await context.newPage();
  await page.goto(`${base}/designer-studio/editor/${ids.current}?freezeCamera=1`, { waitUntil: "domcontentloaded" });
  const consent = page.getByRole("button", { name: "Reject All" });
  if (await consent.isVisible().catch(() => false)) await consent.click();
  await page.getByTestId("editor-viewport").locator("canvas").first().waitFor({ timeout: 30000 });
  await page.getByTestId("output-toggle").click();
  const section = page.getByTestId("saved-designs-section");
  await section.waitFor({ timeout: 10000 });
  await page.waitForFunction(() => document.querySelector('[data-testid="saved-designs-section"] [data-testid="saved-design-row"]') !== null, null, { timeout: 10000 });
  const search = page.getByTestId("saved-designs-search");
  await search.fill("SKU-LIB-001");
  const targetRow = page.locator(`[data-testid="saved-design-row"][data-design-id="${ids.target}"]`);
  await targetRow.waitFor({ timeout: 10000 });
  assert.equal(await page.getByTestId("saved-design-row").count(), 2, "both fixture designs match the shared product code");
  await search.fill("MO09");
  await targetRow.waitFor({ timeout: 10000 });
  assert.equal(await page.getByTestId("saved-design-row").count(), 1, "name search narrows the list to the requested saved design");
  await page.screenshot({ path: `${evidence}/saved-designs-search-${width}x${height}.png`, animations: "disabled" });
  const originalUrl = page.url();
  const popupPromise = context.waitForEvent("page");
  await targetRow.getByTestId("saved-design-open").click();
  const reopened = await popupPromise;
  await reopened.waitForURL(new RegExp(`/designer-studio/editor/${ids.target}$`), { timeout: 20000 });
  await reopened.getByTestId("editor-viewport").locator("canvas").first().waitFor({ timeout: 30000 });
  assert.equal(page.url(), originalUrl, "opening a saved design leaves the current Editor tab unchanged");
  assert.equal(await reopened.getByTestId("editor-viewport").getAttribute("data-model-format"), "obj", "the selected saved design loads its own model");
  await reopened.screenshot({ path: `${evidence}/saved-design-opened-new-tab-${width}x${height}.png`, animations: "disabled" });
  await reopened.close();
  assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);
  assert.deepEqual(externalWrites, [], `unexpected mocked API writes: ${JSON.stringify(externalWrites)}`);
  console.log(JSON.stringify({ viewport: { width, height }, visibleFixtureRows: 2, productSearchMatches: 2, nameSearchMatches: 1, openedInNewTab: true, originalEditorPreserved: true, browserErrors: 0, externalBackendWrites: 0, evidence }, null, 2));
  await context.close();
} finally {
  await browser.close();
}
