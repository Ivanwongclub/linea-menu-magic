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
    return url.origin === new URL(base).origin || url.href === "https://metaloffcuts.co.uk/wp-content/uploads/2025/03/Antique-Copper-1.png"
      ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0;
  });
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const oxideGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });
  await oxideGroup.locator("summary").click();
  const input = page.getByRole("spinbutton", { name: "Retain conductor reflection under oxide", exact: true });
  await input.waitFor();
  const variants = [], frames = [];
  for (const value of [0, 0.5, 1]) {
    await input.fill(String(value));
    await input.blur();
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try {
        const recipe = JSON.parse(root.dataset.calibrationState).recipe;
        return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState
          && recipe.patinaReflectanceRetention === expected;
      } catch { return false; }
    }, value);
    const canvas = page.locator('[data-testid="coupon-B"] canvas');
    const frame = await canvas.evaluate(node => {
      const sample = document.createElement("canvas"); sample.width = node.width; sample.height = node.height;
      const context = sample.getContext("2d", { willReadFrequently: true }); context.drawImage(node, 0, 0);
      return { rgba: Array.from(context.getImageData(0, 0, node.width, node.height).data), width: node.width, height: node.height };
    });
    frames.push(frame);
    const screenshot = path.join(evidence, `antique-copper-reflectance-retention-${value}.png`);
    await page.screenshot({ path: screenshot, fullPage: true });
    assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline);
    variants.push({ value, screenshot, baselinePreserved: true });
  }
  let changedPixels = 0, maxDelta = 0;
  for (let i = 0; i < frames[0].rgba.length; i += 4) {
    let delta = 0;
    for (let c = 0; c < 3; c++) delta = Math.max(delta, Math.abs(frames[0].rgba[i + c] - frames.at(-1).rgba[i + c]));
    if (delta > 1) changedPixels++;
    maxDelta = Math.max(maxDelta, delta);
  }
  assert.ok(changedPixels > 1000 && maxDelta > 5, `expected measurable material response, got ${changedPixels} pixels / ${maxDelta} max delta`);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ variants, changedPixels, maxDelta, browserErrors: errors.length, viewABaselinePreserved: true }, null, 2));
} finally {
  await browser.close();
}
