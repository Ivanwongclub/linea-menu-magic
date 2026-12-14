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
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ROSE-GOLD"]').click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0;
  });
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baselineState = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state"));
  const baseline = baselineState.recipe;
  const initialPose = baselineState.pose;
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const brushGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Surface brushing" }) });
  await brushGroup.locator("summary").click();
  const brushMode = page.getByLabel("Brush mode", { exact: true });
  await brushMode.selectOption("radial");
  const pitchInput = page.getByRole("spinbutton", { name: "Groove pitch (mm)", exact: true });
  const depthInput = page.getByRole("spinbutton", { name: "Groove depth, peak-to-valley (mm)", exact: true });
  const waitFrame = () => page.waitForFunction(() => {
    const root = document.querySelector('[data-testid="coupon-B"]');
    return !!root?.querySelector("canvas") && root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState;
  });
  await waitFrame();
  const readPixels = async () => page.locator('[data-testid="coupon-B"] canvas').evaluate(canvas => {
    const sample = document.createElement("canvas"); sample.width = canvas.width; sample.height = canvas.height;
    const context = sample.getContext("2d", { willReadFrequently: true }); context.drawImage(canvas, 0, 0);
    return { width: canvas.width, height: canvas.height, rgba: Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data) };
  });
  const radialBaselinePixels = await page.locator('[data-testid="coupon-B"] canvas').evaluate(canvas => {
    const sample = document.createElement("canvas"); sample.width = canvas.width; sample.height = canvas.height;
    const context = sample.getContext("2d", { willReadFrequently: true }); context.drawImage(canvas, 0, 0);
    return Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data);
  });
  const radialBaseline = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe;
  assert.equal(radialBaseline.brushMode, "radial", "the pitch/depth matrix must render radial lines");
  assert.equal(radialBaseline.groovePitch, 0.08);
  assert.ok(Math.abs(radialBaseline.grooveDepth - 0.005) < 1e-9);
  await page.getByRole("button", { name: "Macro 8×" }).click();
  await page.getByRole("button", { name: "Exit Macro", exact: true }).waitFor();
  await waitFrame();
  const macroBaselinePixels = await readPixels();
  await page.getByRole("button", { name: "Exit Macro", exact: true }).click();
  await page.waitForFunction(expected => JSON.stringify(JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).pose) === JSON.stringify(expected), initialPose);
  const results = [];
  for (const pitch of [0.05, 0.1, 0.2]) for (const depth of [0.002, 0.005, 0.008]) {
    await pitchInput.fill(String(pitch)); await pitchInput.blur();
    await depthInput.fill(String(depth)); await depthInput.blur();
    await page.waitForFunction(([expectedPitch, expectedDepth]) => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try {
        const recipe = JSON.parse(root.dataset.calibrationState).recipe;
        return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState
          && recipe.brushMode === "radial"
          && Math.abs(recipe.groovePitch - expectedPitch) < 1e-9 && Math.abs(recipe.grooveDepth - expectedDepth) < 1e-9;
      } catch { return false; }
    }, [pitch, depth]);
    const frame = await readPixels();
    let changed = 0, maxDelta = 0;
    for (let i = 0; i < frame.rgba.length; i += 4) {
      let delta = 0;
      for (let c = 0; c < 3; c++) delta = Math.max(delta, Math.abs(frame.rgba[i + c] - radialBaselinePixels[i + c]));
      if (delta > 2) changed++;
      maxDelta = Math.max(maxDelta, delta);
    }
    const screenshot = path.join(evidence, `rose-gold-pitch-${pitch}-depth-${depth}-normal.png`);
    await page.locator('[data-testid="coupon-B"] canvas').screenshot({ path: screenshot });
    const workspaceScreenshot = pitch === 0.2 && depth === 0.008
      ? path.join(evidence, "rose-gold-radial-groove-workspace-1440x900.png")
      : undefined;
    if (workspaceScreenshot) await page.screenshot({ path: workspaceScreenshot, fullPage: true, animations: "disabled" });
    await page.getByRole("button", { name: "Macro 8×" }).click();
    await page.getByRole("button", { name: "Exit Macro", exact: true }).waitFor();
    await waitFrame();
    const macroFrame = await readPixels();
    let macroChanged = 0, macroMaxDelta = 0;
    for (let i = 0; i < macroFrame.rgba.length; i += 4) {
      let delta = 0;
      for (let c = 0; c < 3; c++) delta = Math.max(delta, Math.abs(macroFrame.rgba[i + c] - macroBaselinePixels.rgba[i + c]));
      if (delta > 2) macroChanged++;
      macroMaxDelta = Math.max(macroMaxDelta, delta);
    }
    const macroScreenshot = path.join(evidence, `rose-gold-pitch-${pitch}-depth-${depth}-macro8x.png`);
    await page.locator('[data-testid="coupon-B"] canvas').screenshot({ path: macroScreenshot });
    await page.getByRole("button", { name: "Exit Macro", exact: true }).click();
    await page.waitForFunction(expected => JSON.stringify(JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).pose) === JSON.stringify(expected), initialPose);
    assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline);
    results.push({ pitchMm: pitch, peakToValleyDepthMm: depth, brushMode: "radial", normalChangedPixelsVsRadialBaseline: changed, normalMaxChannelDelta: maxDelta, macroChangedPixelsVsRadialBaseline: macroChanged, macroMaxChannelDelta: macroMaxDelta, screenshot, macroScreenshot, workspaceScreenshot });
  }
  await pitchInput.fill("0.08"); await pitchInput.blur();
  await depthInput.fill("0.005"); await depthInput.blur(); await waitFrame();
  assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ results, macroCameraRestoredExactly: true, baselinePreserved: true, browserErrors: errors.length }, null, 2));
} finally { await browser.close(); }
