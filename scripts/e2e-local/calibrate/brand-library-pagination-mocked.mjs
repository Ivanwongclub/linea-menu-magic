import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/11/winc-brand-library-pagination";
const env = await readFile(".env", "utf8").catch(() => "");
const supabaseUrl = env.match(/^\s*VITE_SUPABASE_URL\s*=\s*["']?([^"'#\s]+)/m)?.[1];
if (!supabaseUrl) throw new Error("VITE_SUPABASE_URL is required to mock the configured backend.");
const apiOrigin = new URL(supabaseUrl).origin;
const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
const authKey = `sb-${projectRef}-auth-token`;
const brandId = "brand-pagination-fixture";
const productTotal = 45;
const products = Array.from({ length: productTotal }, (_, index) => {
  const number = String(index + 1).padStart(2, "0");
  return {
    id: `brand-pagination-product-${number}`,
    item_code: `PAGE-${number}`,
    name: `Brand Pagination Product ${number}`,
    name_en: `Brand Pagination Product ${number}`,
    slug: `brand-pagination-product-${number}`,
    status: "active",
    is_public: false,
    is_customizable: true,
    thumbnail_url: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='2' height='2'/%3E",
    model_storage_path: null,
    model_scale_status: null,
    sort_order: index,
    created_at: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
    updated_at: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
    product_category_map: [],
    product_material_map: [],
    product_tag_map: [],
    product_industry_map: [],
    product_certification_map: [],
  };
});
const now = Math.floor(Date.now() / 1000);
const user = {
  id: "brand-pagination-user",
  aud: "authenticated",
  role: "authenticated",
  email: "pagination@local.test",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {},
  created_at: new Date().toISOString(),
};
const session = {
  access_token: "brand-pagination-mock-access",
  token_type: "bearer",
  expires_in: 3600,
  expires_at: now + 3600,
  refresh_token: "brand-pagination-mock-refresh",
  user,
};

await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const errors = [];
  const productRanges = [];
  const unexpectedWrites = [];
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await context.addInitScript(({ authSession, storageKey }) => localStorage.setItem(storageKey, JSON.stringify(authSession)), { authSession: session, storageKey: authKey });
  await context.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const cors = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "GET,HEAD,OPTIONS",
      "access-control-allow-credentials": "true",
      "access-control-expose-headers": "content-range, range, content-type",
    };
    if (url.origin === new URL(base).origin || ["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) return route.continue();
    if (url.origin !== apiOrigin) return route.abort();
    if (url.pathname.startsWith("/auth/v1/")) {
      if (url.pathname.endsWith("/user")) return route.fulfill({ json: user, headers: cors });
      return route.fulfill({ json: { ...session, user }, headers: cors });
    }
    if (!url.pathname.startsWith("/rest/v1/")) return route.abort();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (request.method() !== "GET" && request.method() !== "HEAD") unexpectedWrites.push({ method: request.method(), path: url.pathname });

    const table = url.pathname.split("/").at(-1);
    if (table === "brand_memberships") {
      return route.fulfill({ json: [{ role: "owner", brands: { id: brandId, slug: "pagination-fixture", name: "Pagination Fixture Brand", is_active: true } }], headers: cors });
    }
    if (table === "products") {
      const from = Number(url.searchParams.get("offset") ?? 0);
      const limit = Number(url.searchParams.get("limit") ?? 1000);
      const requestedTo = from + limit - 1;
      const to = Math.min(requestedTo, productTotal - 1);
      productRanges.push({ from, to, requestedTo, query: url.searchParams.get("select") });
      const rows = from > to ? [] : products.slice(from, to + 1);
      const end = rows.length ? to : from - 1;
      return route.fulfill({
        status: 206,
        json: rows,
        headers: { ...cors, "content-range": `${from}-${end}/${productTotal}` },
      });
    }
    if (table === "user_library_items") return route.fulfill({ json: [], headers: cors });
    if (url.pathname.includes("/rpc/")) return route.fulfill({ json: false, headers: cors });
    return route.fulfill({ json: [], headers: cors });
  });

  await page.goto(`${base}/designer-studio/workspace?tab=library`, { waitUntil: "domcontentloaded" });
  const consent = page.getByRole("button", { name: "Reject All" });
  if (await consent.isVisible().catch(() => false)) await consent.click();
  await page.getByText("Brand Pagination Product 01", { exact: true }).waitFor({ timeout: 30000 });
  const pageStatus = () => page.getByText(/^Page \d+ of \d+$/).first();
  assert.equal(await pageStatus().innerText(), "Page 1 of 3");

  const readVisibleProductCodes = async () => (await page.locator("p").allTextContents())
    .map(text => text.trim())
    .filter(text => /^Brand Pagination Product \d+$/.test(text));
  const pages = [await readVisibleProductCodes()];
  assert.equal(pages[0].length, 20, `first brand catalogue page should render 20 products; got ${pages[0].length}, requests ${JSON.stringify(productRanges)}`);
  for (let pageNumber = 2; pageNumber <= 3; pageNumber += 1) {
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByText(`Page ${pageNumber} of 3`, { exact: true }).waitFor();
    const firstName = `Brand Pagination Product ${String((pageNumber - 1) * 20 + 1).padStart(2, "0")}`;
    await page.getByText(firstName, { exact: true }).waitFor();
    pages.push(await readVisibleProductCodes());
  }
  assert.deepEqual(pages.map(items => items.length), [20, 20, 5]);
  assert.equal(new Set(pages.flat()).size, productTotal, "pages must not repeat products");
  assert.equal(await page.getByRole("button", { name: "Next" }).isDisabled(), true, "Next must be disabled at the end");
  assert.ok(productRanges.some(({ from, to }) => from === 0 && to === 19), "initial page should request range 0-19");
  assert.ok(productRanges.some(({ from, to }) => from === 20 && to === 39), "second page should request range 20-39");
  assert.ok(productRanges.some(({ from, requestedTo, to }) => from === 40 && requestedTo === 59 && to === 44), "last page should request offsets 40-59 and receive the remaining 5 records");
  assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);
  assert.deepEqual(unexpectedWrites, [], `unexpected backend writes: ${JSON.stringify(unexpectedWrites)}`);
  await page.screenshot({ path: `${evidence}/brand-library-page-3-1440x1000.png`, animations: "disabled", fullPage: true });
  console.log(JSON.stringify({
    scope: "mocked authenticated brand library UI; synthetic 45-row RLS result",
    pageCounts: pages.map(items => items.length),
    uniqueProducts: new Set(pages.flat()).size,
    requestedProductRanges: productRanges.map(({ from, to }) => `${from}-${to}`),
    finalNextDisabled: true,
    browserErrors: errors.length,
    backendWrites: unexpectedWrites.length,
    evidence,
  }, null, 2));
  await context.close();
} finally {
  await browser.close();
}
