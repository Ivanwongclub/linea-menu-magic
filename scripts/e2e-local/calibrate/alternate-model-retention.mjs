import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const env = await readFile(".env", "utf8").catch(() => "");
const supabaseUrl = env.match(/^\s*VITE_SUPABASE_URL\s*=\s*["']?([^"'#\s]+)/m)?.[1];
if (!supabaseUrl) throw new Error("The mocked CMS fixture needs VITE_SUPABASE_URL to derive Supabase's local auth storage key.");
const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
const user = {
  id: "alternate-retention-editor", aud: "authenticated", role: "authenticated",
  email: "alternate-retention@local.test", app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {}, created_at: new Date().toISOString(),
};
const now = Math.floor(Date.now() / 1000);
const session = {
  access_token: "mock-access-token", token_type: "bearer", expires_in: 3600,
  expires_at: now + 3600, refresh_token: "mock-refresh-token", user,
};
const productId = "product-alternate-retention-fixture";
const primaryPath = "models/alternate-retention/primary.stl";
const originalAlternatePath = "models/alternate-retention/original.obj";
const historicalDesignId = "design-alternate-retention-fixture";
const historicalVersionId = "version-alternate-retention-fixture";
const originalAlternateBytes = Buffer.from("o Retained alternate\nv 0 0 0\nv 15 0 0\nv 0 10 0\nv 0 0 1\nf 1 3 2\nf 1 2 4\nf 2 3 4\nf 3 1 4\n");
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const product = {
  id: productId, name: "Alternate Retention Fixture", slug: "alternate-retention-fixture",
  item_code: "E2E-ALT-RETENTION", description: "", description_zh_hant: "", description_zh_hans: "",
  is_public: false, model_storage_path: primaryPath, model_raw_bounds: null,
  model_scale_status: "confirmed", model_scale_factor: 1, model_scale_method: "known_dimension",
  model_scale_reference_variant_id: "size-alternate-retention", model_scale_confirmed_at: new Date().toISOString(), model_scale_confirmed_by: user.id,
  material_id: null, attachment_id: null, primary_category_id: null, compliance_standard_ids: [],
  name_zh_hant: "", name_zh_hans: "", face_style: "", hole_count: null, logo_customisable: false,
  moq_qty: null, moq_unit: "pcs", lead_time_min_days: null, lead_time_max_days: null,
  sample_time_days: null, origin: "", tensile_strength: "", wash_resistance: "",
  nickel_release_compliant: null, product_category_map: [], product_compliance_map: [],
  default_finish_id: null, model_branding_groups: [], model_branding_reference: null,
  material: { is_metal: false }, product_size_variants: [], product_colours: [],
};
const versionRecipe = {
  recipe_version: 3, source_version_id: historicalVersionId, size_variant_id: "size-alternate-retention",
  finish_id: null, colour_id: null, view: { ruler: false, original_lettering: false },
  layers: [], hidden_groups: [], zones: [],
};
const historicalSnapshot = {
  snapshot_version: 2, saved_at: new Date().toISOString(),
  product: { id: productId, slug: product.slug, name: product.name, item_code: product.item_code, is_metal: false },
  finish: null, size_variant: { id: "size-alternate-retention", size_label: "15 mm", size_ligne: null, size_primary_mm: 15 }, colour: null,
  model: {
    storage_path: originalAlternatePath, sha256: sha(originalAlternateBytes), scale_factor: 1,
    scale_status: "confirmed", scale_reference_variant_id: "size-alternate-retention",
    scale_reference_size_primary_mm: 15, branding_group_indices: [], dependencies: [],
  },
};
const historicalDesign = {
  id: historicalDesignId, name: "Retained alternate history", product_id: productId,
  current_version_id: historicalVersionId, draft_recipe: versionRecipe,
};
let formats = [{
  product_id: productId, format: "obj", storage_path: originalAlternatePath,
  primary_storage_path: primaryPath, raw_primary: 15, scale_factor: 1,
}];
const objectPaths = new Set([primaryPath, originalAlternatePath]);
const storageDeletes = [];
const calls = [];
let rejectNextFormatUpdate = false;
const headers = {
  "access-control-allow-origin": "*", "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
  "access-control-allow-credentials": "true",
};
const variant = { id: "size-alternate-retention", size_label: "15 mm", size_primary_mm: 15, is_default: true, sort_order: 0 };
product.product_size_variants = [{ ...variant, size_ligne: null }];

function responseRows(rows, request) {
  if (request.headers().accept?.includes("application/vnd.pgrst.object+json")) {
    return { status: rows.length === 1 ? 200 : 406, json: rows[0] ?? { message: "Not found" }, headers };
  }
  return { json: rows, headers: { ...headers, "content-range": `0-${Math.max(rows.length - 1, 0)}/${rows.length}` } };
}

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const browserErrors = [];
  page.on("pageerror", error => browserErrors.push(error.message));
  page.on("console", message => { if (message.type() === "error") browserErrors.push(message.text()); });
  await page.addInitScript(({ authSession, authKey }) => localStorage.setItem(authKey, JSON.stringify(authSession)), {
    authSession: session, authKey: `sb-${projectRef}-auth-token`,
  });
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === new URL(base).origin || ["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) return route.continue();
    const method = request.method();
    calls.push({ method, path: url.pathname });
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (url.pathname === "/auth/v1/user") return route.fulfill({ json: user, headers });
    if (url.pathname.startsWith("/auth/v1/")) return route.fulfill({ json: { ...session, user }, headers });
    if (url.pathname.startsWith("/rest/v1/")) {
      if (url.pathname.endsWith("/rpc/user_is_catalogue_editor")) return route.fulfill({ json: true, headers });
      if (url.pathname.endsWith("/products")) {
        if (method === "GET") return route.fulfill(responseRows([product], request));
        return route.fulfill({ status: 204, headers });
      }
      if (url.pathname.endsWith("/designs")) {
        if (method === "GET") return route.fulfill(responseRows([historicalDesign], request));
        if (method === "PATCH") {
          const patch = request.postDataJSON();
          if (patch.draft_recipe) historicalDesign.draft_recipe = patch.draft_recipe;
          return route.fulfill({ json: [{ id: historicalDesignId }], headers });
        }
      }
      if (url.pathname.endsWith("/design_versions")) {
        if (method === "GET") return route.fulfill(responseRows([{ recipe: versionRecipe, snapshot: historicalSnapshot }], request));
      }
      if (url.pathname.endsWith("/product_size_variants")) return route.fulfill({ json: [variant], headers });
      if (url.pathname.endsWith("/product_model_formats")) {
        if (method === "GET") return route.fulfill({ json: formats, headers });
        if (method === "PATCH") {
          const body = request.postDataJSON();
          if (rejectNextFormatUpdate) {
            rejectNextFormatUpdate = false;
            return route.fulfill({ json: [], headers });
          }
          const oldPath = new URLSearchParams(url.search).get("storage_path")?.replace(/^eq\./, "");
          const row = formats.find(item => item.storage_path === oldPath);
          if (!row) return route.fulfill({ json: [], headers });
          Object.assign(row, body);
          return route.fulfill(responseRows([{ storage_path: row.storage_path }], request));
        }
        if (method === "DELETE") {
          const path = new URLSearchParams(url.search).get("storage_path")?.replace(/^eq\./, "");
          const removed = formats.find(item => item.storage_path === path);
          formats = formats.filter(item => item.storage_path !== path);
          return route.fulfill(responseRows(removed ? [{ storage_path: removed.storage_path }] : [], request));
        }
      }
      return route.fulfill({ json: [], headers });
    }
    if (url.pathname.startsWith("/storage/v1/object/")) {
      const methodPath = url.pathname.replace(/^\/storage\/v1\/object\/(?:public\/|authenticated\/)?product-models\//, "");
      if (method === "POST" || method === "PUT") {
        objectPaths.add(methodPath);
        return route.fulfill({ status: 200, json: { Key: `product-models/${methodPath}` }, headers });
      }
      if (method === "DELETE") {
        const payload = request.postDataJSON();
        const prefixes = Array.isArray(payload.prefixes) ? payload.prefixes : [methodPath];
        storageDeletes.push(...prefixes);
        prefixes.forEach(path => objectPaths.delete(path));
        return route.fulfill({ status: 200, json: { message: "deleted" }, headers });
      }
      if (method === "GET" && methodPath === originalAlternatePath && objectPaths.has(originalAlternatePath)) {
        return route.fulfill({ status: 200, body: originalAlternateBytes, headers, contentType: "text/plain" });
      }
      return route.fulfill({ status: method === "GET" ? 404 : 200, body: "", headers });
    }
    if (url.pathname.endsWith(`/product-models/${originalAlternatePath}`) || url.pathname.endsWith(`/product-models/public/${originalAlternatePath}`)) {
      if (!objectPaths.has(originalAlternatePath)) return route.fulfill({ status: 404, body: "missing retained object", headers });
      return route.fulfill({ status: 200, body: originalAlternateBytes, headers, contentType: "text/plain" });
    }
    return route.abort();
  });

  await page.goto(`${base}/admin/products/${productId}`, { waitUntil: "domcontentloaded" });
  const rejectCookies = page.getByRole("button", { name: /reject all/i });
  if (await rejectCookies.isVisible().catch(() => false)) await rejectCookies.click();
  try {
    await page.getByTestId("catalogue-model-formats").waitFor({ timeout: 30000 });
  } catch (error) {
    throw new Error(`CMS model format panel did not load. Body=${JSON.stringify((await page.locator("body").innerText()).slice(0, 1800))}; requests=${JSON.stringify(calls)}; browserErrors=${JSON.stringify(browserErrors)}; cause=${error instanceof Error ? error.message : String(error)}`);
  }
  const row = page.getByTestId("catalogue-format-obj");
  try { await row.waitFor({ timeout: 10000 }); }
  catch (error) { throw new Error(`Alternate format row did not load. Body=${JSON.stringify((await page.locator("body").innerText()).slice(-1200))}; requests=${JSON.stringify(calls)}; browserErrors=${JSON.stringify(browserErrors)}; formats=${JSON.stringify(formats)}; cause=${error instanceof Error ? error.message : String(error)}`); }
  assert.ok(await row.isVisible(), "the existing alternate row is available to the CMS");

  const replacementFile = {
    name: "replacement.obj", mimeType: "text/plain",
    buffer: Buffer.from("o Replacement\nv 0 0 0\nv 15 0 0\nv 0 10 0\nv 0 0 1\nf 1 3 2\nf 1 2 4\nf 2 3 4\nf 3 1 4\n"),
  };
  rejectNextFormatUpdate = true;
  const failedCandidateDelete = page.waitForResponse(response => response.request().method() === "DELETE" && new URL(response.url()).pathname.startsWith("/storage/v1/object/"), { timeout: 20000 });
  await page.getByTestId("alternate-model-input").setInputFiles(replacementFile);
  const failedCandidateDeleteResponse = await failedCandidateDelete;
  assert.equal(failedCandidateDeleteResponse.status(), 200, "cleanup succeeds for the uncommitted candidate object");
  assert.equal(storageDeletes.length, 1, "failed update performs one candidate cleanup");
  assert.notEqual(storageDeletes[0], originalAlternatePath, "cleanup never deletes the historic alternate path");
  assert.ok(storageDeletes[0].includes(productId), `cleanup path is scoped to this product: ${storageDeletes[0]}`);
  assert.ok(objectPaths.has(originalAlternatePath), "failed row update preserves the prior alternate object");
  assert.equal(formats[0].storage_path, originalAlternatePath, "a failed conditional update does not replace the existing format binding");
  assert.equal(storageDeletes.length, 1, "only the uncommitted candidate was removed after the failed update");

  await page.getByTestId("alternate-model-input").setInputFiles(replacementFile);
  try {
    await page.waitForFunction(() => document.querySelector('[data-testid="catalogue-format-obj"]')?.textContent?.includes("Scale unconfirmed"), null, { timeout: 20000 });
  } catch (error) {
    throw new Error(`Replacement did not update the alternate row. Row=${JSON.stringify(await row.innerText().catch(() => "missing"))}; Body=${JSON.stringify((await page.locator("body").innerText()).slice(-1000))}; calls=${JSON.stringify(calls)}; formats=${JSON.stringify(formats)}; storedObjects=${JSON.stringify([...objectPaths])}; browserErrors=${JSON.stringify(browserErrors)}; cause=${error instanceof Error ? error.message : String(error)}`);
  }
  assert.ok(objectPaths.has(originalAlternatePath), "replacing an alternate leaves the old object available");
  assert.equal(storageDeletes.length, 1, "successful replacement does not delete the old object or the newly linked object");

  const replacementRow = page.getByTestId("catalogue-format-obj");
  await replacementRow.getByRole("button", { name: "Remove" }).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="catalogue-format-obj"]'));
  assert.ok(objectPaths.has(originalAlternatePath), "removing an alternate binding leaves its prior object available");
  assert.equal(storageDeletes.length, 1, "successful unlink never deletes the retained historic object");
  assert.ok(calls.some(call => call.method === "PATCH" && call.path.endsWith("/product_model_formats")));
  assert.ok(calls.some(call => call.method === "DELETE" && call.path.endsWith("/product_model_formats")));

  await page.goto(`${base}/designer-studio/editor/${historicalDesignId}`, { waitUntil: "domcontentloaded" });
  await page.getByTestId("editor-viewport").locator("canvas").first().waitFor({ timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-model-mesh-total") === "1", null, { timeout: 30000 });
  assert.ok(calls.some(call => call.path.endsWith(`/product-models/${originalAlternatePath}`)), "the historical alternate object is requested after its format row is removed");
  assert.equal(await page.getByRole("heading", { name: "Saved version unavailable" }).count(), 0, "the retained alternate passes the saved snapshot fingerprint check");
  assert.deepEqual(browserErrors, [], `browser errors: ${browserErrors.join(" | ")}`);
  console.log(JSON.stringify({
    replacementRetainedPriorObject: objectPaths.has(originalAlternatePath),
    unlinkRetainedPriorObject: true, historicalAlternateReopened: true, snapshotHashVerified: true,
    storageDeleteCalls: storageDeletes.length, storageDeletePaths: storageDeletes,
    backend: "fully mocked REST and Storage", externalDatabaseOrStorageWrites: false, browserErrors: 0,
  }, null, 2));
} finally {
  await browser.close();
}
