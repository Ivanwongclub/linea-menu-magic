import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR;
if (!evidence) throw new Error("Set G1_EVIDENCE_DIR to a unique output directory");
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text());
  });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString(),
  })));
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-BRASS"]').click();
  await page.getByTestId("load-curated-reference").click();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("product");

  const model = page.getByLabel("Product model", { exact: true });
  await page.waitForFunction(() => [...document.querySelector('[aria-label="Product model"]').options]
    .some(option => option.textContent.includes("MO06")));
  const results = [];
  for (const code of ["MO06", "MO09"]) {
    const optionValue = await model.locator("option")
      .filter({ hasText: new RegExp(`^${code} · ${code} · scale confirmed$`) })
      .getAttribute("value");
    assert.ok(optionValue, `No confirmed ${code} model option`);
    await model.selectOption(optionValue);
    await page.waitForFunction(() => !!document.querySelector('[data-testid="coupon-B"] canvas'), null, { timeout: 60000 });
    await page.waitForTimeout(1000);
    const state = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state"));
    assert.equal(state.shape, "product");
    const statuses = await page.locator('[role="status"]').allTextContents();
    assert.ok(!statuses.some(text => /could not load|requires confirmed physical scale|no renderable meshes/i.test(text)), statuses.join(" "));
    const screenshot = path.join(evidence, `antique-brass-${code}-owner-recipe-product-1440x900.png`);
    await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });
    results.push({ code, selected: await model.locator("option:checked").textContent(), screenshot });
  }
  assert.deepEqual(errors, [], `browser/shader errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({
    status: "PASS", finish: "WINC-ANTIQUE-BRASS", recipe: "unchanged owner starting recipe; no profile saved",
    products: results, browserAndShaderErrors: errors.length,
    mapping: "product geometry uses the shared volume mapping path",
    limitation: "geometry-load smoke check only; not a visual material acceptance",
  }, null, 2));
} finally {
  await browser.close();
}
