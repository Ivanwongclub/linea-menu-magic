import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";

const PAGE_SIZE = 500;
const PRODUCT_COUNT = 1105;
const EVIDENCE_DIR = "/Users/a1234/.codex/visualizations/2026/12/11/winc-admin-products-pagination";

export default async function ({ page, base, editor, h }) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await h.login(editor);

  const ranges = [];
  await page.route("**/rest/v1/products?*", async (route) => {
    const requestUrl = new URL(route.request().url());
    const offset = Number(requestUrl.searchParams.get("offset") ?? 0);
    const limit = Number(requestUrl.searchParams.get("limit") ?? PAGE_SIZE);
    const range = route.request().headers().range;
    const from = range ? Number(range.split("-")[0]) : offset;
    const to = range ? Number(range.split("-")[1]) : from + limit - 1;
    assert.equal(to - from + 1, PAGE_SIZE, `Admin Products query uses bounded pagination: ${requestUrl.href}`);
    ranges.push(`${from}-${to}`);
    const rows = Array.from({ length: Math.max(0, Math.min(to + 1, PRODUCT_COUNT) - from) }, (_, index) => {
      const ordinal = from + index;
      return {
        id: `00000000-0000-4000-8000-${String(ordinal + 1).padStart(12, "0")}`,
        item_code: `FIX-${String(ordinal + 1).padStart(4, "0")}`,
        name: `Fixture product ${String(ordinal + 1).padStart(4, "0")}`,
        slug: `fixture-product-${ordinal + 1}`,
        status: "draft",
        is_public: false,
        brand_id: null,
        material_id: null,
        updated_at: "2026-12-01T00:00:00.000Z",
        model_storage_path: null,
        model_scale_status: null,
        brands: null,
        material: null,
        product_category_map: [],
      };
    });
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows) });
  });

  await page.goto(`${base}/admin/products`, { waitUntil: "networkidle" });
  await page.getByTestId("admin-products-page-status").getByText("Page 1 of 23").waitFor();
  const bodyRows = page.locator("tbody tr");
  assert.equal(await bodyRows.count(), 50, "first UI page contains 50 rows");
  assert.equal(await page.getByText("1105 products").count(), 1, "all rows beyond the API cap are loaded");
  assert.deepEqual(ranges, ["0-499", "500-999", "1000-1499"], "all 1105 records were fetched in deterministic bounded ranges");
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  await page.screenshot({ path: `${EVIDENCE_DIR}/admin-products-page-1-1440x900.png` });

  await page.locator("thead [role=checkbox]").click();
  assert.equal(await page.getByText("50 selected").count(), 1, "select-all affects only the current page");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByTestId("admin-products-page-status").getByText("Page 2 of 23").waitFor();
  assert.equal(await bodyRows.count(), 50);
  assert.equal(await page.getByText("50 selected").count(), 1, "selection survives page navigation");

  for (let pageNumber = 3; pageNumber <= 23; pageNumber += 1) {
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByTestId("admin-products-page-status").getByText(`Page ${pageNumber} of 23`).waitFor();
  }
  assert.equal(await bodyRows.count(), 5, "the last page contains the five remaining products");
  assert.equal(await page.getByRole("button", { name: "Next", exact: true }).isDisabled(), true, "Next is disabled on the final page");
  await page.screenshot({ path: `${EVIDENCE_DIR}/admin-products-page-23-1440x900.png` });

  await page.getByPlaceholder("Name or item code").fill("Fixture product 1105");
  await page.getByText("Page 1 of 1").waitFor();
  assert.equal(await bodyRows.count(), 1, "filters search the complete fetched catalogue and reset pagination");
  assert.ok((await bodyRows.first().innerText()).includes("FIX-1105"));

  return { apiRanges: ranges, totalLoaded: PRODUCT_COUNT, pageSize: 50, uiPages: 23, lastPageRows: 5, filteredRows: await bodyRows.count() };
}
