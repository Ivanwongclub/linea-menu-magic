import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-reference-review";
const imageUrl = "https://www.berensonhardware.com/ecomm_images/items/medium/9941-1wc-p.jpg";
const sourceUrl = "https://www.berensonhardware.com/itemdetail/9941-1WC-P";
await mkdir(evidence, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text()); });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString(),
  })));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin || url.origin === "https://www.berensonhardware.com" ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  await page.getByLabel("Direct reference image URL", { exact: true }).fill(imageUrl);
  await page.getByLabel("Reference source page URL", { exact: true }).fill(sourceUrl);
  await page.getByLabel("Reference label", { exact: true }).fill("Berenson Weathered Copper 9941-1WC-P · supplementary");
  await page.getByRole("button", { name: "Compare online image", exact: true }).click();
  await page.waitForFunction(expected => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0 && image.src === expected;
  }, imageUrl);
  const dimensions = await page.locator('[data-testid="calibration-reference-pane"] img').evaluate(image => ({ width: image.naturalWidth, height: image.naturalHeight }));
  assert.deepEqual(dimensions, { width: 400, height: 400 });
  assert.match(await page.getByTestId("active-reference-context").innerText(), /entered or uploaded separately from the curated targets/i);
  assert.match(await page.locator(".fl-reference-disclaimer").innerText(), /Supplementary digital comparator.*not the selected target or a WINC physical sample/i);
  const state = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state"));
  assert.equal(state.recipe.patinaMode, "softCoverage");
  assert.deepEqual(state.recipe.conductorF0, [0.955, 0.638, 0.538]);
  await page.locator(".fl-stage").evaluate(stage => { stage.scrollTop = 0; });
  const screenshot = path.join(evidence, "WINC-ANTIQUE-COPPER-Berenson-supplemental-disc-1440x900.png");
  await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });
  assert.deepEqual(errors, [], `browser/shader errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({
    status: "PASS", finish: "WINC-ANTIQUE-COPPER", reference: "Berenson Weathered Copper 9941-1WC-P",
    imageUrl, sourceUrl, imageSize: dimensions, role: "supplementary digital comparator only; not a WINC sample or replacement acceptance target",
    fixed: { geometry: "30 mm circular disc", recipe: "owner Antique Copper recipe; no parameter changes", renderer: "shared Lab renderer" },
    screenshot, browserAndShaderErrors: errors.length,
  }, null, 2));
} finally {
  await browser.close();
}
