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
    return url.origin === new URL(base).origin || url.hostname === "cdn1.masalledebain.com" ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ROSE-GOLD"]').click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return !!image?.complete && image.naturalWidth === 1805 && image.naturalHeight === 1805;
  });
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baselineA = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state"));
  const baselineB = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state"));
  assert.deepEqual(baselineB.recipe, baselineA.recipe);
  const initialPose = baselineB.pose;

  const frameData = async () => page.locator('[data-testid="coupon-B"] canvas').evaluate(source => {
    const sample = document.createElement("canvas"); sample.width = source.width; sample.height = source.height;
    const context = sample.getContext("2d", { willReadFrequently: true }); context.drawImage(source, 0, 0);
    const { data } = context.getImageData(0, 0, source.width, source.height);
    const values = [];
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (Math.abs(r - 36) + Math.abs(g - 36) + Math.abs(b - 38) < 12) continue;
      values.push([r, g, b]);
    }
    const sums = values.reduce((acc, rgb) => acc.map((sum, channel) => sum + rgb[channel]), [0, 0, 0]);
    return { width: source.width, height: source.height, meanRgb: sums.map(value => Number((value / values.length).toFixed(2))), count: values.length };
  });
  const waitForFrame = () => page.waitForFunction(() => {
    const root = document.querySelector('[data-testid="coupon-B"]');
    return !!root?.querySelector("canvas") && root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState;
  });

  await waitForFrame();
  const oblique = await frameData();
  const obliquePath = path.join(evidence, "rose-gold-owner-start-oblique-1440x900.png");
  await page.screenshot({ path: obliquePath, fullPage: true, animations: "disabled" });

  await page.getByRole("button", { name: "Front view", exact: true }).click();
  await waitForFrame();
  const front = await frameData();
  const frontPath = path.join(evidence, "rose-gold-owner-start-front-1440x900.png");
  await page.screenshot({ path: frontPath, fullPage: true, animations: "disabled" });
  const frontPose = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).pose;

  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const brushGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Surface brushing" }) });
  await brushGroup.locator("summary").click();
  await page.getByLabel("Brush mode", { exact: true }).selectOption("radial");
  await waitForFrame();
  const radialState = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state"));
  assert.equal(radialState.recipe.brushMode, "radial");
  assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baselineA.recipe);
  const radialFrontPath = path.join(evidence, "rose-gold-radial-lab-candidate-front-1440x900.png");
  await page.screenshot({ path: radialFrontPath, fullPage: true, animations: "disabled" });
  const radialViewB = await frameData();

  await page.getByRole("button", { name: "Macro 8×", exact: true }).click();
  await page.getByRole("button", { name: "Exit Macro", exact: true }).waitFor();
  await waitForFrame();
  const macroPath = path.join(evidence, "rose-gold-radial-lab-candidate-front-macro8x-1440x900.png");
  await page.screenshot({ path: macroPath, fullPage: true, animations: "disabled" });
  await page.getByRole("button", { name: "Exit Macro", exact: true }).click();
  await page.waitForFunction(expected => JSON.stringify(JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).pose) === JSON.stringify(expected), frontPose);

  await page.getByRole("button", { name: "Reset recipe", exact: true }).click();
  await page.waitForFunction(expected => JSON.stringify(JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).recipe) === JSON.stringify(expected), baselineB.recipe);
  await page.getByRole("button", { name: "Reset camera", exact: true }).click();
  await page.waitForFunction(expected => JSON.stringify(JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).pose) === JSON.stringify(expected), initialPose);
  assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baselineA.recipe);
  assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe, baselineB.recipe);
  assert.deepEqual(errors, [], `browser/shader errors: ${errors.join(" | ")}`);

  console.log(JSON.stringify({
    status: "PASS",
    finish: "WINC-ROSE-GOLD",
    reference: "owner-selected Ma Salle de Bain online digital appearance target (1805×1805)",
    ownerStartPreserved: true,
    temporaryViewBChange: "Radial brushing mode only; reset to owner starting recipe before exit",
    userProfileModified: false,
    geometry: "30 mm radial calibration disc",
    lighting: "Neutral finish-match studio",
    exposure: 0.92,
    cameraOnlyComparison: { oblique, front, frontPose },
    resetCameraRestoredInitialPose: true,
    radialViewB: { brushMode: radialState.recipe.brushMode, anisotropy: radialState.recipe.anisotropy, meanRgb: radialViewB.meanRgb, screenshot: radialFrontPath, macroScreenshot: macroPath },
    macroExitRestoredFrontPose: true,
    screenshotPaths: [obliquePath, frontPath, radialFrontPath, macroPath],
    browserAndShaderErrors: errors.length,
    profileSaved: false,
  }, null, 2));
} finally {
  await browser.close();
}
