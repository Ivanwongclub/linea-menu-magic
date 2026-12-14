import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.WINC_EVIDENCE_DIR;
if (!evidence) throw new Error("Set WINC_EVIDENCE_DIR to a unique evidence directory");
await mkdir(evidence, { recursive: true });

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text());
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  const rejectCookies = page.getByRole("button", { name: /reject all/i });
  if (await rejectCookies.isVisible().catch(() => false)) await rejectCookies.click();
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-BRASS"]').click();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.getByRole("button", { name: "Advanced", exact: true }).click();

  const recipeFor = async side => JSON.parse(await page.locator(`[data-testid="coupon-${side}"]`).getAttribute("data-calibration-state")).recipe;
  const ownerStart = await recipeFor("B");
  assert.equal(ownerStart.patinaBoundaryRoughness, 0, "new control starts disabled without changing the owner recipe");
  assert.equal(ownerStart.patinaFieldModel, "organic");
  assert.equal(ownerStart.patinaMode, "softCoverage");
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = await recipeFor("A");
  assert.deepEqual(baseline, ownerStart, "A must be the unchanged owner starting recipe");

  const oxidation = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });
  await oxidation.locator("summary").click();
  const boundaryInput = oxidation.getByRole("spinbutton", { name: "Oxidation edge breakup", exact: true });
  await boundaryInput.waitFor();
  await boundaryInput.fill("0");
  await boundaryInput.blur();
  await page.waitForFunction(() => ["A", "B"].every(side => {
    const view = document.querySelector(`[data-testid="coupon-${side}"]`);
    return view?.querySelector("canvas")?.dataset.calibrationFrame === view?.dataset.calibrationState;
  }));
  await page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="coupon-B"] canvas');
    const copy = document.createElement("canvas");
    copy.width = canvas.width; copy.height = canvas.height;
    const context = copy.getContext("2d", { willReadFrequently: true });
    context.drawImage(canvas, 0, 0);
    window.__wincBoundaryBreakupBaseline = context.getImageData(0, 0, copy.width, copy.height).data;
  });
  const values = [0, 0.25, 0.5, 0.75, 1];
  const results = [];
  for (const value of values) {
    await boundaryInput.fill(String(value));
    await boundaryInput.blur();
    await page.waitForFunction(() => ["A", "B"].every(side => {
      const view = document.querySelector(`[data-testid="coupon-${side}"]`);
      return view?.querySelector("canvas")?.dataset.calibrationFrame === view?.dataset.calibrationState;
    }));
    const candidate = await recipeFor("B");
    assert.equal(candidate.patinaBoundaryRoughness, value);
    assert.deepEqual(await recipeFor("A"), baseline, "editing the Lab candidate must preserve View A");
    for (const key of Object.keys(candidate)) {
      if (key !== "patinaBoundaryRoughness") assert.deepEqual(candidate[key], baseline[key], `${key} must remain fixed at edge breakup ${value}`);
    }
    const screenshot = path.join(evidence, `antique-brass-disc-boundary-breakup-${String(value).replace(".", "p")}-1440x900.png`);
    await page.screenshot({ path: screenshot, animations: "disabled" });
    const changedPixels = await page.evaluate(() => {
      const canvas = document.querySelector('[data-testid="coupon-B"] canvas');
      const copy = document.createElement("canvas");
      copy.width = canvas.width; copy.height = canvas.height;
      const context = copy.getContext("2d", { willReadFrequently: true });
      context.drawImage(canvas, 0, 0);
      const baseline = window.__wincBoundaryBreakupBaseline;
      const current = context.getImageData(0, 0, copy.width, copy.height).data;
      let changed = 0;
      for (let i = 0; i < current.length; i += 4) {
        if (Math.abs(baseline[i] - current[i]) + Math.abs(baseline[i + 1] - current[i + 1]) + Math.abs(baseline[i + 2] - current[i + 2]) > 3) changed += 1;
      }
      return changed;
    });
    results.push({ value, changedPixels, screenshot });
  }

  await boundaryInput.fill("0.5");
  await boundaryInput.blur();
  await page.waitForFunction(() => ["A", "B"].every(side => {
    const view = document.querySelector(`[data-testid="coupon-${side}"]`);
    return view?.querySelector("canvas")?.dataset.calibrationFrame === view?.dataset.calibrationState;
  }));
  const sphereGeometry = page.getByLabel("Preview geometry", { exact: true });
  await sphereGeometry.selectOption("sphere");
  await page.waitForFunction(() => ["A", "B"].every(side => {
    const view = document.querySelector(`[data-testid="coupon-${side}"]`);
    return view?.querySelector("canvas")?.dataset.calibrationFrame === view?.dataset.calibrationState;
  }));
  const sphereScreenshot = path.join(evidence, "antique-brass-sphere-boundary-breakup-0p5-1440x900.png");
  await page.screenshot({ path: sphereScreenshot, animations: "disabled" });
  const sphereCandidate = await recipeFor("B");
  assert.equal(sphereCandidate.patinaBoundaryRoughness, 0.5);
  assert.deepEqual(await recipeFor("A"), baseline);
  assert.deepEqual(errors, [], `browser/shader errors: ${errors.join(" | ")}`);

  console.log(JSON.stringify({
    status: "PASS",
    finish: "WINC-ANTIQUE-BRASS",
    geometry: { disc: "30 mm circular disc", sphere: "product-local preview sphere" },
    conditions: { lighting: "Neutral finish-match studio", exposure: 0.92, camera: "unchanged default", renderer: "G1 shared compiler" },
    baseline: "View A retains the parsed owner-start recipe; isolated browser profile only",
    changedParameter: "patinaBoundaryRoughness",
    results,
    sphereScreenshot,
    errors,
  }, null, 2));
  await context.close();
} finally {
  await browser.close();
}
