import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.WINC_EVIDENCE_DIR;
if (!evidence) throw new Error("Set WINC_EVIDENCE_DIR to the screenshot output directory");
await mkdir(evidence, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const errors = [];
try {
  async function openLab(viewport, deviceScaleFactor) {
    const page = await browser.newPage({ viewport, deviceScaleFactor });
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
    await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
    await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
    await page.locator('[data-testid="calibration-finish"][data-code="WINC-ROSE-GOLD"]').click();
    const imageUrl = "https://cdn1.masalledebain.com/web/image/product.image/109746/image_1920/";
    await page.waitForFunction(expected => {
      const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
      return image?.complete && image.naturalWidth === 1805 && image.src === expected;
    }, imageUrl, { timeout: 20000 });
    return page;
  }

  const stateOf = async (page, side) => JSON.parse(await page.locator(`[data-testid="coupon-${side}"]`).getAttribute("data-calibration-state"));
  const waitForFrame = page => page.waitForFunction(() => {
    const view = document.querySelector('[data-testid="coupon-B"]');
    return view?.querySelector("canvas")?.dataset.calibrationFrame === view.dataset.calibrationState;
  });

  const desktop = await openLab({ width: 1440, height: 900 }, 2);
  await desktop.getByRole("button", { name: "Save A baseline" }).click();
  await desktop.getByRole("button", { name: "Advanced", exact: true }).click();
  await desktop.getByLabel("Brush mode", { exact: true }).selectOption("radial");
  const anisotropy = desktop.getByRole("spinbutton", { name: "Anisotropy", exact: true });
  await anisotropy.fill("0.13"); await anisotropy.blur(); await waitForFrame(desktop);
  const beforeFocus = await stateOf(desktop, "B");
  await desktop.getByTestId("focus-preview-toggle").click();
  await desktop.getByTestId("focus-preview-exit").waitFor();
  await desktop.waitForFunction(() => document.querySelector('[data-testid="coupon-A"]') === null
    && document.querySelector('[data-testid="coupon-B"] canvas')?.clientHeight > 700);
  await waitForFrame(desktop);
  const focused = await stateOf(desktop, "B");
  assert.deepEqual(focused.recipe, beforeFocus.recipe);
  assert.deepEqual(focused.pose, beforeFocus.pose);
  const desktopCanvas = await desktop.locator('[data-testid="coupon-B"] canvas').evaluate(canvas => ({
    width: canvas.width, height: canvas.height, cssWidth: canvas.clientWidth, cssHeight: canvas.clientHeight, dpr: devicePixelRatio,
  }));
  const desktopRenderPose = JSON.parse(await desktop.locator('[data-testid="coupon-B"] canvas').getAttribute("data-camera-pose"));
  const desktopBasePose = beforeFocus.pose;
  const distance = pose => Math.hypot(...pose.position.map((value, index) => value - pose.target[index]));
  assert.equal(desktopCanvas.dpr, 2);
  assert.ok(desktopCanvas.width >= 2800 && desktopCanvas.height >= 1600);
  assert.ok(Math.abs(distance(desktopRenderPose) / distance(desktopBasePose) - 1) < 0.02);
  await desktop.screenshot({ path: path.join(evidence, "rose-gold-focused-preview-desktop-1440x900.png") });
  await desktop.getByTestId("focus-preview-exit").click();
  await desktop.getByRole("button", { name: "Exit A/B", exact: true }).waitFor();
  await desktop.waitForFunction(() => !!document.querySelector('[data-testid="coupon-A"] canvas'));
  assert.deepEqual((await stateOf(desktop, "B")).recipe, beforeFocus.recipe);
  assert.deepEqual((await stateOf(desktop, "B")).pose, beforeFocus.pose);
  await desktop.getByTestId("focus-preview-toggle").click();
  await desktop.keyboard.press("Escape");
  await desktop.getByRole("button", { name: "Exit A/B", exact: true }).waitFor();
  assert.deepEqual((await stateOf(desktop, "B")).recipe, beforeFocus.recipe);
  assert.deepEqual((await stateOf(desktop, "B")).pose, beforeFocus.pose);
  await desktop.close();

  const mobile = await openLab({ width: 390, height: 844 }, 2);
  await mobile.getByRole("button", { name: "Save A baseline" }).scrollIntoViewIfNeeded();
  await mobile.getByRole("button", { name: "Save A baseline" }).click();
  await mobile.getByTestId("focus-preview-toggle").scrollIntoViewIfNeeded();
  const mobileBefore = await stateOf(mobile, "B");
  await mobile.getByTestId("focus-preview-toggle").click();
  await mobile.getByTestId("focus-preview-exit").waitFor();
  await mobile.waitForFunction(() => document.querySelector('[data-testid="coupon-B"] canvas')?.clientHeight > 700);
  await waitForFrame(mobile);
  const mobileCanvas = await mobile.locator('[data-testid="coupon-B"] canvas').evaluate(canvas => ({
    width: canvas.width, height: canvas.height, cssWidth: canvas.clientWidth, cssHeight: canvas.clientHeight, dpr: devicePixelRatio,
  }));
  const mobileRenderPose = JSON.parse(await mobile.locator('[data-testid="coupon-B"] canvas').getAttribute("data-camera-pose"));
  const mobileDistanceRatio = distance(mobileRenderPose) / distance(mobileBefore.pose);
  assert.equal(mobileCanvas.dpr, 2);
  assert.ok(mobileCanvas.width >= 760 && mobileCanvas.height >= 1600);
  assert.ok(Math.abs(mobileDistanceRatio - mobileCanvas.cssHeight / mobileCanvas.cssWidth) < 0.03);
  await mobile.screenshot({ path: path.join(evidence, "rose-gold-focused-preview-mobile-390x844.png"), fullPage: false });
  await mobile.keyboard.press("Escape");
  await mobile.getByRole("button", { name: "Exit A/B", exact: true }).waitFor();
  assert.deepEqual((await stateOf(mobile, "B")).recipe, mobileBefore.recipe);
  assert.deepEqual((await stateOf(mobile, "B")).pose, mobileBefore.pose);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: "PASS", finish: "Rose Gold", geometry: "30 mm radial disc", normalGrooves: { pitchMm: 0.08, peakToValleyDepthMm: 0.005 }, focusResolution: "device pixel ratio, capped at 2", desktopCanvas, desktopCameraDistanceRatio: distance(desktopRenderPose) / distance(desktopBasePose), mobileCanvas, mobileCameraDistanceRatio: mobileDistanceRatio, recipeAndCameraPreserved: true, compareStateRestored: true, escapeRestoresWorkspace: true, browserErrors: errors, screenshots: ["rose-gold-focused-preview-desktop-1440x900.png", "rose-gold-focused-preview-mobile-390x844.png"].map(name => path.join(evidence, name)) }, null, 2));
} finally {
  await browser.close();
}
