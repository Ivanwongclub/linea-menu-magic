import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.WINC_EVIDENCE_DIR;
if (!evidence) throw new Error("Set WINC_EVIDENCE_DIR to the evidence output directory");
await mkdir(evidence, { recursive: true });

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 960, height: 640 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text());
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "commit" });
  await page.locator("h1").filter({ hasText: "Material & Finish Lab" }).waitFor({ state: "visible", timeout: 60_000 });
  const rejectCookies = page.getByRole("button", { name: /reject all/i });
  if (await rejectCookies.isVisible().catch(() => false)) await rejectCookies.click();
  await page.waitForTimeout(250);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="calibration-finish"]').length === 10, { timeout: 15_000 });
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  await page.getByRole("button", { name: "Advanced", exact: true }).click();

  const oxidation = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });
  await oxidation.locator("summary").click();
  const spread = oxidation.getByRole("spinbutton", { name: "Patina spread", exact: true });
  await spread.fill("0.5");
  await spread.blur();
  const morphology = oxidation.getByRole("spinbutton", { name: "Oxidation morphology", exact: true });
  await morphology.fill("0.5");
  await morphology.blur();
  const bandCentre = oxidation.getByRole("spinbutton", { name: "Morphology band centre (estimated mm)", exact: true });
  const bandSlider = oxidation.getByRole("slider", { name: "Morphology band centre (estimated mm) slider", exact: true });
  await bandCentre.waitFor();
  const startingCentreMm = Number(await bandCentre.inputValue());
  await page.getByRole("button", { name: "Save A baseline" }).click();

  const recipeFor = async side => JSON.parse(await page.locator(`[data-testid="coupon-${side}"]`).getAttribute("data-calibration-state")).recipe;
  const baseline = await recipeFor("A");
  const sliderState = await bandSlider.evaluate(element => ({
    min: Number(element.min), max: Number(element.max), step: Number(element.step), value: Number(element.value),
  }));
  const targetRequestMm = 4.4;
  const targetControlMm = sliderState.min + Math.round((targetRequestMm - sliderState.min) / sliderState.step) * sliderState.step;
  await bandSlider.scrollIntoViewIfNeeded();
  const sliderBox = await bandSlider.boundingBox();
  assert.ok(sliderBox, "morphology wavelength slider must be visible");
  const thumbInset = 8;
  const sliderTravel = sliderBox.width - thumbInset * 2;
  const sliderX = value => sliderBox.x + thumbInset + ((value - sliderState.min) / (sliderState.max - sliderState.min)) * sliderTravel;
  const sliderY = sliderBox.y + sliderBox.height / 2;
  await page.mouse.move(sliderX(sliderState.value), sliderY);
  await page.mouse.down();
  await page.mouse.move(sliderX(targetControlMm), sliderY, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(() => ["A", "B"].every(side => {
    const view = document.querySelector(`[data-testid="coupon-${side}"]`);
    return view?.querySelector("canvas")?.dataset.calibrationFrame === view?.dataset.calibrationState;
  }), { timeout: 20_000 });

  const displayedTargetMm = Number(await bandCentre.inputValue());
  assert.ok(Math.abs(displayedTargetMm - targetRequestMm) <= sliderState.step, `slider target should stay synchronized; received ${displayedTargetMm}`);
  const candidate = await recipeFor("B");
  const expectedFrequency = Math.sqrt(0.64 * 1.92) / displayedTargetMm;
  assert.ok(Math.abs(candidate.patinaMorphologyScale - expectedFrequency) < 1e-10);
  assert.deepEqual(await recipeFor("A"), baseline, "A baseline must remain unchanged");
  for (const key of Object.keys(candidate)) {
    if (key !== "patinaMorphologyScale") assert.deepEqual(candidate[key], baseline[key], `${key} must not change`);
  }

  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await undo.click();
  await page.waitForFunction(() => ["A", "B"].every(side => {
    const view = document.querySelector(`[data-testid="coupon-${side}"]`);
    return view?.querySelector("canvas")?.dataset.calibrationFrame === view?.dataset.calibrationState;
  }), { timeout: 20_000 });
  assert.deepEqual(await recipeFor("B"), baseline, "one Undo should restore the pre-drag recipe");
  const redo = page.getByRole("button", { name: "Redo", exact: true });
  assert.equal(await redo.isEnabled(), true, "Redo must be available after Undo");
  await redo.evaluate(button => button.click());
  await page.waitForFunction(() => ["A", "B"].every(side => {
    const view = document.querySelector(`[data-testid="coupon-${side}"]`);
    return view?.querySelector("canvas")?.dataset.calibrationFrame === view?.dataset.calibrationState;
  }), { timeout: 20_000 });
  assert.deepEqual(await recipeFor("B"), candidate, "one Redo should restore the slider candidate");

  const bandText = await oxidation.getByTestId("patina-morphology-wavelength").innerText();
  assert.match(bandText, /centre 4\.40 mm/);
  assert.match(bandText, /not a patch diameter/);
  const changedPixels = await page.evaluate(() => {
    const read = canvas => {
      const copy = document.createElement("canvas");
      copy.width = canvas.width;
      copy.height = canvas.height;
      const context = copy.getContext("2d", { willReadFrequently: true });
      context.drawImage(canvas, 0, 0);
      return context.getImageData(0, 0, copy.width, copy.height).data;
    };
    const a = read(document.querySelector('[data-testid="coupon-A"] canvas'));
    const b = read(document.querySelector('[data-testid="coupon-B"] canvas'));
    let changed = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) changed += 1;
    }
    return changed;
  });
  assert.ok(changedPixels > 1_000, `the morphology scale must affect the renderer; changed ${changedPixels} pixels`);
  assert.match(await page.locator(".fl-reference-disclaimer").innerText(), /not a WINC physical sample/i);
  const screenshot = path.join(evidence, "antique-copper-target-band-center-4p4mm-ab-960x640.png");
  await page.screenshot({ path: screenshot });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({
    finish: "WINC-ANTIQUE-COPPER",
    startingCentreMm,
    targetCentreMm: Number(await bandCentre.inputValue()),
    storedMorphologyFrequency: candidate.patinaMorphologyScale,
    estimatedBand: bandText,
    changedPixels,
    aBaselinePreserved: true,
    onlyMorphologyFrequencyChanged: true,
    browserAndShaderErrors: errors,
    screenshot,
    profileScope: "isolated Playwright context; user browser profile unaffected",
  }, null, 2));
  await context.close();
} finally {
  await browser.close();
}
