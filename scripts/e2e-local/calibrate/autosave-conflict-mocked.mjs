import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/07/wincyc-autosave-conflict";
const env = await readFile(".env", "utf8").catch(() => "");
const projectUrl = env.match(/^\s*VITE_SUPABASE_URL\s*=\s*["']?([^"'#\s]+)/m)?.[1];
assert.ok(projectUrl, "VITE_SUPABASE_URL is required to set up the local mocked auth session");
const storageKey = `sb-${new URL(projectUrl).hostname.split(".")[0]}-auth-token`;
const designId = "autosave-conflict-fixture";
const oldRevision = "2026-12-07T00:00:00.000Z";
const concurrentRevision = "2026-12-07T00:00:05.000Z";
const recipe = { recipe_version: 3, view: { ruler: false, original_lettering: false }, layers: [], zones: [], hidden_groups: [], size_variant_id: "size-1" };
const design = { id: designId, name: "Concurrent draft fixture", product_id: "product-1", draft_recipe: recipe, draft_updated_at: oldRevision };
const product = {
  id: "product-1", slug: "autosave-conflict-fixture", name: "Autosave Conflict Fixture", item_code: "E2E-CONFLICT",
  model_storage_path: "conflict/model.obj", model_scale_status: "confirmed", model_scale_factor: 1,
  model_scale_reference_variant_id: "size-1", model_branding_groups: [], model_branding_reference: null,
  material: { is_metal: false }, default_finish_id: null,
  product_size_variants: [{ id: "size-1", size_label: "20 mm", size_primary_mm: 20, is_default: true, sort_order: 0 }], product_colours: [],
};
const now = Math.floor(Date.now() / 1000);
const user = { id: "autosave-user", aud: "authenticated", role: "authenticated", email: "autosave@local.test", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, created_at: new Date().toISOString() };
const session = { access_token: "autosave-token", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: "autosave-refresh", user };
const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,PATCH,OPTIONS", "access-control-allow-credentials": "true" };
const writes = [];
const reads = [];
let firstConflictCreated = false;
let forceNextConflict = false;

await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await context.addInitScript(({ authSession, key, origin }) => { if (location.origin === origin) localStorage.setItem(key, JSON.stringify(authSession)); }, { authSession: session, key: storageKey, origin: new URL(base).origin });
  await context.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === new URL(base).origin || ["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) return route.continue();
    if (url.pathname === "/auth/v1/user") return route.fulfill({ json: user, headers });
    if (url.pathname.startsWith("/auth/v1/")) return route.fulfill({ json: { ...session, user }, headers });
    if (url.pathname.startsWith("/rest/v1/")) {
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (url.pathname.endsWith("/designs") && request.method() === "GET") {
        reads.push(url.search);
        const row = structuredClone(design);
        return route.fulfill({ json: url.searchParams.get("select") === "draft_updated_at" ? { draft_updated_at: row.draft_updated_at } : [row], headers });
      }
      if (url.pathname.endsWith("/designs") && request.method() === "PATCH") {
        const body = request.postDataJSON();
        const query = url.searchParams.get("draft_updated_at");
        writes.push({ query, body });
        if (!firstConflictCreated) {
          firstConflictCreated = true;
          design.draft_recipe = { ...recipe, base_colour_hex: "#234567" };
          design.draft_updated_at = concurrentRevision;
          return route.fulfill({ json: [], headers });
        }
        if (forceNextConflict) {
          forceNextConflict = false;
          design.draft_recipe = { ...body.draft_recipe, base_colour_hex: "#123456" };
          design.draft_updated_at = "2026-12-07T00:00:10.000Z";
          return route.fulfill({ json: [], headers });
        }
        if (query === `eq.${design.draft_updated_at}`) {
          design.draft_recipe = body.draft_recipe;
          design.draft_updated_at = body.draft_updated_at;
          return route.fulfill({ json: [{ id: designId, draft_updated_at: design.draft_updated_at }], headers });
        }
        return route.fulfill({ json: [], headers });
      }
      if (url.pathname.endsWith("/products")) return route.fulfill({ json: [product], headers });
      if (["/finishes", "/product_finishes", "/product_model_formats", "/brand_memberships", "/design_versions"].some(path => url.pathname.endsWith(path))) return route.fulfill({ json: [], headers });
      if (url.pathname.includes("/rpc/")) return route.fulfill({ json: false, headers });
      return route.fulfill({ json: [], headers });
    }
    if (url.pathname.endsWith("/product-models/conflict/model.obj")) {
      return route.fulfill({ body: "o Fixture\nv -10 -10 0\nv 10 -10 0\nv 0 10 0\nf 1 2 3\n", headers, contentType: "text/plain" });
    }
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await page.goto(`${base}/designer-studio/editor/${designId}`, { waitUntil: "domcontentloaded" });
  const consent = page.getByRole("button", { name: "Reject All" });
  if (await consent.isVisible().catch(() => false)) await consent.click();
  await page.getByTestId("editor-viewport").locator("canvas").first().waitFor({ timeout: 30000 });
  const hexInput = page.getByTestId("model-colour-hex").first();
  await hexInput.waitFor({ timeout: 10000 });
  await hexInput.fill("#A13F72");
  await hexInput.press("Enter");
  await page.getByTestId("autosave-conflict").waitFor({ timeout: 10000 });
  assert.equal(await hexInput.inputValue(), "#A13F72", "the local edit remains visible after a stale write");
  await page.screenshot({ path: `${evidence}/conflict-retains-local-edits-1440x900.png`, animations: "disabled" });
  const writesAtConflict = writes.length;
  await page.waitForTimeout(2400);
  assert.equal(writes.length, writesAtConflict, "automatic writes stop after the conflict is shown");
  await page.getByTestId("autosave-overwrite").click();
  assert.match(await page.getByTestId("autosave-conflict").innerText(), /replaces the newer saved version/i);
  await page.getByTestId("autosave-confirm-overwrite").click();
  await page.waitForFunction(() => document.querySelector('[data-testid="autosave-status"]')?.getAttribute("data-status") === "saved", null, { timeout: 10000 });
  await page.getByTestId("autosave-conflict").waitFor({ state: "detached", timeout: 10000 });
  assert.equal(writes.length, writesAtConflict + 1, "explicit confirmation performs one compare-and-swap write");
  assert.equal(writes.at(-1).query, `eq.${concurrentRevision}`, "overwrite is conditioned on the latest server token");
  assert.equal(design.draft_recipe.base_colour_hex, "#A13F72", "the retained local edit replaces the server draft only after confirmation");
  forceNextConflict = true;
  const currentHex = page.getByTestId("model-colour-hex").first();
  await currentHex.fill("#ABCDEF");
  await currentHex.press("Enter");
  await page.getByTestId("autosave-conflict").waitFor({ timeout: 10000 });
  assert.equal(await currentHex.inputValue(), "#ABCDEF", "local edits remain intact while the user decides");
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded" }),
    page.getByTestId("autosave-load-latest").click(),
  ]);
  await page.getByTestId("editor-viewport").locator("canvas").first().waitFor({ timeout: 30000 });
  assert.equal(await page.getByTestId("model-colour-hex").first().inputValue(), "#123456", "Load latest discards local edits and rehydrates the current server draft");
  assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({ conflictDetected: true, localEditRetained: true, automaticWritesPaused: true, explicitOverwriteConfirmed: true, overwriteUsedLatestRevision: true, loadLatestDiscardsLocalAndReloadsServer: true, writesAfterConflict: writes.length - writesAtConflict, browserErrors: errors.length, evidence }, null, 2));
  await context.close();
} finally {
  await browser.close();
}
