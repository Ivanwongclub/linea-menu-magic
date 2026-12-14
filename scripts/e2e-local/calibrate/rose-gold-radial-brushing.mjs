import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_RADIAL_EVIDENCE_DIR;
if (evidence) await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text()); });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString(),
  })));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin || url.hostname === "cdn1.masalledebain.com" ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.locator('[data-testid="coupon-B"] canvas').waitFor();
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ROSE-GOLD"]').click();
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  await page.locator("summary").filter({ hasText: "Surface brushing" }).click();
  await page.locator("summary").filter({ hasText: "Microtexture" }).click();
  const view = page.locator('[data-testid="coupon-B"]');
  const canvas = view.locator("canvas");
  const waitFrame = () => page.waitForFunction(() => {
    const element = document.querySelector('[data-testid="coupon-B"]');
    return !!element?.querySelector("canvas") && element.querySelector("canvas")?.dataset.calibrationFrame === element.dataset.calibrationState;
  });
  const getState = async () => JSON.parse(await view.getAttribute("data-calibration-state"));
  const capture = async name => {
    await waitFrame();
    const pixels = await canvas.evaluate(element => {
      const sample = document.createElement("canvas");
      sample.width = element.width;
      sample.height = element.height;
      const context = sample.getContext("2d", { willReadFrequently: true });
      context.drawImage(element, 0, 0);
      return { width: sample.width, height: sample.height, rgba: Array.from(context.getImageData(0, 0, sample.width, sample.height).data) };
    });
    assert.ok(pixels.rgba.some(value => value > 0), "preview contains rendered pixels");
    if (evidence) await canvas.screenshot({ path: path.join(evidence, name) });
    return pixels;
  };

  const radialRecipe = (await getState()).recipe;
  assert.equal(radialRecipe.brushMode, "radial");
  assert.match(await page.locator("header").innerText(), /center-out radial lines/i);
  assert.match(await page.getByTestId("radial-brush-period").innerText(), /whole radial periods.*effective .*mm spacing at the 14\.5 mm disc edge/);
  assert.match(await page.getByTestId("radial-grain-scale").innerText(), /768 angular texture cells in 6 whole tiles.*0\.1186 mm effective edge scale/);
  await page.getByTestId("load-curated-reference").click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0;
  });
  assert.equal(await page.locator('[data-testid="calibration-reference-pane"] img').getAttribute("alt"), "Brushed rose gold · Ma Salle de Bain · third-party digital appearance reference");
  if (evidence) await page.screenshot({ path: path.join(evidence, "WINC-ROSE-GOLD-radial-brushing-workspace-1440x900.png") });
  const radial = await capture("WINC-ROSE-GOLD-radial-lines-disc-canvas.png");
  const initialPose = (await getState()).pose;

  const mode = page.getByLabel("Brush mode", { exact: true });
  await mode.selectOption("circular");
  await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="coupon-B"]')?.dataset.calibrationState ?? "{}").recipe?.brushMode === "circular");
  const concentric = await capture("WINC-ROSE-GOLD-concentric-circular-disc-canvas.png");
  let changedPixels = 0;
  let maxChannelDelta = 0;
  for (let i = 0; i < radial.rgba.length; i += 4) {
    let delta = 0;
    for (let channel = 0; channel < 3; channel++) delta = Math.max(delta, Math.abs(radial.rgba[i + channel] - concentric.rgba[i + channel]));
    if (delta > 2) changedPixels++;
    maxChannelDelta = Math.max(maxChannelDelta, delta);
  }
  assert.ok(changedPixels > 500, `radial and concentric modes must produce a visible GPU difference (changed ${changedPixels})`);
  assert.ok(maxChannelDelta > 5, `expected a meaningful maximum frame change, got ${maxChannelDelta}`);

  await mode.selectOption("radial");
  await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="coupon-B"]')?.dataset.calibrationState ?? "{}").recipe?.brushMode === "radial");
  await capture("WINC-ROSE-GOLD-radial-lines-disc-canvas.png");
  await page.getByRole("button", { name: "Macro 8×", exact: true }).click();
  await page.getByRole("button", { name: "Exit Macro", exact: true }).waitFor();
  const macroPose = (await getState()).pose;
  assert.equal(macroPose.zoom, initialPose.zoom * 8, "Macro 8× changes only the camera zoom");
  await capture("WINC-ROSE-GOLD-radial-lines-macro-8x-canvas.png");
  await page.getByRole("button", { name: "Exit Macro", exact: true }).click();
  await page.waitForFunction(expected => {
    const state = JSON.parse(document.querySelector('[data-testid="coupon-B"]')?.dataset.calibrationState ?? "{}");
    return JSON.stringify(state.pose) === JSON.stringify(expected);
  }, initialPose);
  assert.deepEqual((await getState()).pose, initialPose, "exiting macro restores the exact camera pose");

  await page.getByLabel("Preview geometry", { exact: true }).selectOption("sphere");
  await page.waitForFunction(() => {
    const element = document.querySelector('[data-testid="coupon-B"]');
    const state = JSON.parse(element?.dataset.calibrationState ?? "{}");
    return state.shape === "sphere" && state.recipe?.brushMode === "radial" && element?.querySelector("canvas")?.dataset.calibrationFrame === element?.dataset.calibrationState;
  });
  assert.match(await page.locator("main").innerText(), /Concentric and radial brushing are unavailable/i);
  assert.equal((await getState()).recipe.brushMode, "radial", "unsupported curved projection preserves the authored recipe");
  if (evidence) await page.screenshot({ path: path.join(evidence, "WINC-ROSE-GOLD-radial-brush-curved-fallback-1440x900.png") });
  assert.deepEqual(errors, []);
  const referenceDimensions = await page.locator('[data-testid="calibration-reference-pane"] img').evaluate(image => ({ width: image.naturalWidth, height: image.naturalHeight }));
  console.log(JSON.stringify({
    recipe: "WINC-ROSE-GOLD", geometry: "30 mm circular disc", radialCycles: 1139,
    requestedPitchMm: radialRecipe.groovePitch, radialEffectivePitchAtEdgeMm: (2 * Math.PI * 14.5 / 1139),
    radialVsConcentricPixelsChangedAbove2: changedPixels, maxChannelDelta: maxChannelDelta,
    onlineReference: referenceDimensions, macroZoom: 8, macroCameraRestoredExactly: true, curvedFallbackDisclosed: true, browserShaderErrors: errors, evidence: evidence ?? null,
  }, null, 2));
} finally {
  await browser.close();
}
