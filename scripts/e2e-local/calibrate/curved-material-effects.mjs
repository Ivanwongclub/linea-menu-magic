import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.CURVED_EFFECTS_EVIDENCE_DIR;
if (evidence) await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });

const imageData = async locator => locator.evaluate(canvas => {
  const sample = document.createElement("canvas");
  sample.width = canvas.width;
  sample.height = canvas.height;
  const context = sample.getContext("2d", { willReadFrequently: true });
  context.drawImage(canvas, 0, 0);
  return Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data);
});
const assertDifference = (before, after, context, errors = []) => {
  let changed = 0;
  let maxDelta = 0;
  for (let i = 0; i < before.length; i += 4) {
    const delta = Math.max(Math.abs(before[i] - after[i]), Math.abs(before[i + 1] - after[i + 1]), Math.abs(before[i + 2] - after[i + 2]));
    if (delta > 0) changed += 1;
    maxDelta = Math.max(maxDelta, delta);
  }
  assert.ok(changed > 1000 && maxDelta > 5, `${context}: only ${changed} pixels changed (max ${maxDelta}); control should visibly change the render; browser/shader errors: ${JSON.stringify(errors)}`);
  return { changedPixels: changed, maxChannelDelta: maxDelta };
};

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  const waitForFrame = () => page.waitForFunction(() => {
    const root = document.querySelector('[data-testid="coupon-B"]');
    return root?.querySelector("canvas")?.dataset.calibrationFrame === root.dataset.calibrationState;
  });
  const setParameter = async (input, key, value) => {
    await input.fill(String(value));
    await input.blur();
    await page.waitForFunction(({ key: currentKey, value: currentValue }) => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      if (!root || root.querySelector("canvas")?.dataset.calibrationFrame !== root.dataset.calibrationState) return false;
      try { return JSON.parse(root.dataset.calibrationState).recipe[currentKey] === currentValue; }
      catch { return false; }
    }, { key, value });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text());
  });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString(),
  })));
  await page.route("**/*", route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.addStyleTag({ content: ".fl-display-grid{flex:none!important;height:480px!important;min-height:480px!important}.fl-display-grid>.fl-views,.fl-views{flex:none!important;height:480px!important;min-height:480px!important}.fl-view{min-height:0!important}.fl-canvas{height:420px!important;min-height:0!important;flex:none!important}" });
  await page.locator('[data-testid="coupon-B"] canvas').waitFor();
  assert.equal(await page.getByTestId("calibration-finish").count(), 10);
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("sphere");
  const preview = page.locator('[data-testid="coupon-B"] canvas');
  const oxideGroup = page.locator(".fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });
  await oxideGroup.locator("summary").click();
  const oxide = oxideGroup.locator(".fl-number").filter({ hasText: "Oxidation coverage" }).locator('input[type="number"]');
  const sphereOn = await imageData(preview);
  if (evidence) await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, "sphere-oxidation-on.png") });
  await setParameter(oxide, "oxideCoverage", 0);
  const sphereOff = await imageData(preview);
  const sphereOxideDiff = assertDifference(sphereOn, sphereOff, "sphere oxide coverage 0.44 vs 0");
  if (evidence) await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, "sphere-oxidation-off.png") });

  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await setParameter(oxide, "oxideCoverage", 0.44);
  const discOxideOn = await imageData(preview);
  if (evidence) await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, "disc-bevel-oxidation-on.png") });
  await setParameter(oxide, "oxideCoverage", 0);
  const discOxideOff = await imageData(preview);
  const discOxideDiff = assertDifference(discOxideOn, discOxideOff, "disc and bevel oxide coverage 0.44 vs 0");
  await setParameter(oxide, "oxideCoverage", 0.44);
  await page.getByLabel("Brush mode", { exact: true }).selectOption("linear");
  const grainGroup = page.locator(".fl-group").filter({ has: page.locator("summary", { hasText: "Microtexture" }) });
  await grainGroup.locator("summary").click();
  const grain = grainGroup.locator(".fl-number").filter({ hasText: "Grain strength" }).locator('input[type="number"]');
  await setParameter(grain, "grainStrength", 0.2);
  await setParameter(oxide, "oxideCoverage", 0.44);
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("cylinder");
  await waitForFrame();
  await page.getByRole("button", { name: "Macro 8×" }).click();
  await page.getByRole("button", { name: "Exit Macro", exact: true }).waitFor({ timeout: 3000 });
  await waitForFrame();
  assert.equal(JSON.parse(await preview.getAttribute("data-camera-pose")).zoom, 8, "macro mode must set the shared camera to 8×");
  const cylinderOn = await imageData(preview);
  if (evidence) await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, "cylinder-macro-grain-and-oxidation-on.png") });
  await setParameter(grain, "grainStrength", 0);
  const cylinderOff = await imageData(preview);
  if (evidence) await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, "cylinder-macro-grain-off.png") });
  const cylinderGrainDiff = assertDifference(cylinderOn, cylinderOff, "cylinder grain strength 0.2 vs 0", errors);
  await setParameter(oxide, "oxideCoverage", 0);
  const cylinderOxideOff = await imageData(preview);
  const cylinderOxideDiff = assertDifference(cylinderOff, cylinderOxideOff, "cylinder oxide coverage 0.44 vs 0");
  if (evidence) await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, "cylinder-oxidation-off.png") });
  await page.getByRole("button", { name: "Exit Macro" }).click();
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ recipe: "WINC Antique Copper", sphereOxide: sphereOxideDiff, discAndBevelOxide: discOxideDiff, cylinderGrain: cylinderGrainDiff, cylinderOxide: cylinderOxideDiff, browserErrors: errors, evidence: evidence ?? null }, null, 2));
} finally {
  await browser.close();
}
