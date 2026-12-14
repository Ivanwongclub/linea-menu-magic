import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.WINC_EVIDENCE_DIR;
if (!evidence) throw new Error("Set WINC_EVIDENCE_DIR to the evidence output directory");
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text());
  });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString(),
  })));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin || url.hostname === "www.atomicpvd.com.au" ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-SHINY-LIGHT-GOLD"]').click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0;
  });
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const tone = page.getByRole("spinbutton", { name: "Tone", exact: true });
  await tone.fill("-0.35"); await tone.blur();
  await page.waitForFunction(() => {
    const root = document.querySelector('[data-testid="coupon-B"]');
    try { return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState && JSON.parse(root.dataset.calibrationState).recipe.tone === -0.35; }
    catch { return false; }
  });
  const microGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Microtexture" }) });
  await microGroup.locator("summary").click();
  const micro = page.getByRole("spinbutton", { name: "Micro-roughness variation", exact: true });
  const results = [];
  for (const value of [0.06, 0.08, 0.1]) {
    await micro.fill(String(value)); await micro.blur();
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try {
        const recipe = JSON.parse(root.dataset.calibrationState).recipe;
        return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState && recipe.microRoughness === expected;
      } catch { return false; }
    }, value);
    const normal = path.join(evidence, `gold-tone-minus-035-micro-${value}-normal-1440x900.png`);
    await page.screenshot({ path: normal, fullPage: true });
    let macro = null;
    if (value === 0.08) {
      await page.getByRole("button", { name: "Macro 8×" }).click();
      await page.waitForFunction(() => document.querySelector('[data-testid="coupon-B"] canvas')?.dataset.calibrationFrame === document.querySelector('[data-testid="coupon-B"]')?.dataset.calibrationState);
      macro = path.join(evidence, `gold-tone-minus-035-micro-${value}-macro8x-1440x900.png`);
      await page.screenshot({ path: macro, fullPage: true });
      await page.getByRole("button", { name: "Exit Macro" }).click();
      await page.waitForFunction(() => document.querySelector('[data-testid="coupon-B"] canvas')?.dataset.calibrationFrame === document.querySelector('[data-testid="coupon-B"]')?.dataset.calibrationState);
    }
    assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline);
    results.push({ microRoughness: value, normal, macro, baselinePreserved: true });
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ results, browserErrors: errors.length, baselinePreserved: true }, null, 2));
} finally {
  await browser.close();
}
