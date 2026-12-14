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
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin || url.hostname === "croft.co.uk" ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-PEARL-NICKEL"]').click();
  await page.getByTestId("load-curated-reference").click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth === 1033;
  });
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("sphere");
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const coating = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Coating" }) });
  await coating.locator("summary").click();
  const clearcoat = page.getByRole("spinbutton", { name: "Clearcoat", exact: true });
  const coatRoughness = page.getByRole("spinbutton", { name: "Clearcoat roughness", exact: true });
  await clearcoat.fill("0.15"); await clearcoat.blur();
  await coatRoughness.fill("0.80"); await coatRoughness.blur();
  await page.waitForFunction(() => {
    const root = document.querySelector('[data-testid="coupon-B"]');
    try {
      const recipe = JSON.parse(root.dataset.calibrationState).recipe;
      return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState
        && recipe.clearcoat === 0.15 && recipe.coatRoughness === 0.8;
    } catch { return false; }
  });
  const pixelDelta = await page.evaluate(() => {
    const a = document.querySelector('[data-testid="coupon-A"] canvas');
    const b = document.querySelector('[data-testid="coupon-B"] canvas');
    if (!a || !b || a.width !== b.width || a.height !== b.height) throw new Error("A/B canvas dimensions differ");
    const sample = document.createElement("canvas"); sample.width = a.width; sample.height = a.height;
    const context = sample.getContext("2d", { willReadFrequently: true });
    context.drawImage(a, 0, 0); const pixelsA = context.getImageData(0, 0, a.width, a.height).data;
    context.clearRect(0, 0, a.width, a.height); context.drawImage(b, 0, 0); const pixelsB = context.getImageData(0, 0, b.width, b.height).data;
    let changedPixels = 0, maxChannelDelta = 0, totalDelta = 0;
    for (let i = 0; i < pixelsA.length; i += 4) {
      let pixelChanged = false;
      for (let c = 0; c < 3; c++) {
        const delta = Math.abs(pixelsA[i + c] - pixelsB[i + c]);
        maxChannelDelta = Math.max(maxChannelDelta, delta); totalDelta += delta;
        if (delta > 2) pixelChanged = true;
      }
      if (pixelChanged) changedPixels++;
    }
    return { changedPixels, maxChannelDelta, meanAbsoluteChannelDelta: Number((totalDelta / (pixelsA.length / 4 * 3)).toFixed(4)) };
  });
  const screenshot = path.join(evidence, "pearl-nickel-clearcoat-0p15-roughness-0p80-ab-sphere-1440x900.png");
  await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });
  assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline, "View A owner recipe must be unchanged");
  assert.deepEqual(errors, [], `browser/shader errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({
    status: "PASS", finish: "WINC-PEARL-NICKEL", reference: "owner-selected Croft 6410 online digital appearance target",
    conditions: { geometry: "material sphere", lighting: "Neutral finish-match studio", exposure: 0.92, camera: "same synchronized A/B camera", conductorF0: baseline.conductorF0, reflectanceTint: baseline.baseColour, pearlAmount: baseline.pearlAmount ?? 0, ownerRoughness: baseline.roughness },
    viewA: "unchanged owner-start baseline", viewBChanges: { clearcoat: 0.15, clearcoatRoughness: 0.8 }, pixelDelta, screenshot,
    browserAndShaderErrors: errors.length, profileSaved: false,
  }, null, 2));
} finally {
  await browser.close();
}
