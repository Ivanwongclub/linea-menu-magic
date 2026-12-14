import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR;
if (!evidence) throw new Error("Set G1_EVIDENCE_DIR to a unique evidence directory");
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
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-MATT-BLACK"]').click();
  await page.getByTestId("load-curated-reference").click();
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("product");
  const model = page.getByLabel("Product model", { exact: true });
  await page.waitForFunction(() => [...document.querySelector('[aria-label="Product model"]').options]
    .some(option => option.textContent.includes("MO06")), null, { timeout: 45000 });
  const reference = await page.locator('[data-testid="calibration-reference-pane"] img').evaluate(image => ({ src: image.currentSrc, width: image.naturalWidth, height: image.naturalHeight }));
  assert.ok(reference.width > 0 && reference.height > 0, "owner-selected Watermark reference must load");
  const results = [];
  for (const code of ["MO06", "MO09"]) {
    const option = model.locator("option").filter({ hasText: new RegExp(`^${code} · ${code} · scale confirmed$`) });
    const productId = await option.getAttribute("value");
    assert.ok(productId, `${code} must be listed as a confirmed-scale public model`);
    await model.selectOption(productId);
    await page.getByTestId("product-scale-status").filter({ hasText: "Confirmed scale" }).waitFor();
    await page.getByTestId("calibration-product-loaded").waitFor({ timeout: 60000 });
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      return root?.dataset.calibrationState && root?.querySelector("canvas")?.dataset.calibrationFrame === root.dataset.calibrationState;
    }, null, { timeout: 60000 });
    const state = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state"));
    assert.equal(state.shape, "product");
    assert.equal(state.recipe.baseColour, "#222325");
    assert.equal(state.recipe.metalness, 0, "Matt Black remains dielectric");
    assert.equal(state.recipe.roughness, 0.68, "owner roughness is unchanged");
    assert.equal(state.recipe.conductorF0, undefined, "Matt Black has no conductor F0");
    const statuses = await page.locator('[role="status"]').allTextContents();
    assert.ok(!statuses.some(text => /could not load|requires confirmed physical scale|no renderable meshes/i.test(text)), statuses.join(" "));
    const frame = page.locator('[data-testid="coupon-B"]');
    const screenshot = path.join(evidence, `matt-black-${code}-confirmed-product-1440x900.png`);
    await frame.screenshot({ path: screenshot });
    const workspace = path.join(evidence, `matt-black-${code}-workspace-1440x900.png`);
    await page.screenshot({ path: workspace, fullPage: true, animations: "disabled" });
    results.push({ code, productId, selected: (await model.locator("option:checked").textContent()).trim(), dimensions: state.sizeMm ?? null, screenshot, workspace });
  }
  assert.deepEqual(errors, [], `browser/shader errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({
    status: "PASS", finish: "WINC-MATT-BLACK", recipe: "unchanged WINC owner-start dielectric", reference,
    preview: { geometry: "actual scale-confirmed public product", lighting: "Neutral finish-match studio", environment: 1, exposure: 0.92, synchronizedDefaultCamera: true },
    products: results, browserAndShaderErrors: errors.length,
    profilePersisted: false,
    limitation: "geometry/scale/render-path qualification only; does not establish visual equivalence of actual products to the Watermark finish image or complete finish acceptance",
  }, null, 2));
} finally {
  await browser.close();
}
