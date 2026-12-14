import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR;
if (!evidence) throw new Error("Set G1_EVIDENCE_DIR to the evidence output directory");
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString(),
  })));
  await page.route("**/*", route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();

  const waitForFrame = async () => page.waitForFunction(() => {
    const view = document.querySelector('[data-testid="coupon-B"]');
    const canvas = view?.querySelector("canvas");
    return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState;
  });
  const capture = async (name) => {
    await waitForFrame();
    const view = page.locator('[data-testid="coupon-B"]');
    await view.screenshot({ path: path.join(evidence, `${name}.png`) });
    if (name.startsWith("nickel-brush-")) await view.locator("canvas").evaluate((source, key) => {
      const scratch = document.createElement("canvas");
      scratch.width = source.width;
      scratch.height = source.height;
      const context = scratch.getContext("2d", { willReadFrequently: true });
      context.drawImage(source, 0, 0);
      window.brushFrames ??= {};
      window.brushFrames[key] = context.getImageData(0, 0, source.width, source.height);
    }, name);
  };
  const compareBrush = (first, second) => page.evaluate(([firstKey, secondKey]) => {
    const a = window.brushFrames[firstKey];
    const b = window.brushFrames[secondKey];
    if (a.width !== b.width || a.height !== b.height) throw new Error("Brush A/B images must share dimensions");
    let changedPixels = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      const delta = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
      if (delta > 3) changedPixels += 1;
    }
    return { width: a.width, height: a.height, changedPixels };
  }, [first, second]);
  const choose = code => page.locator(`[data-testid="calibration-finish"][data-code="${code}"]`).click();
  const geometry = page.getByLabel("Preview geometry", { exact: true });

  const representative = [
    ["CYC-0013", "gold"], ["CYC-0002", "nickel"], ["CYC-0012", "brass"], ["CYC-0031", "copper"],
    ["CYC-0004", "gun-metal"], ["CYC-0106", "enamel"], ["CYC-0109", "pearl"], ["CYC-0108", "rubber"],
  ];
  const renderErrors = [];
  for (const shape of ["disc", "sphere"]) {
    await geometry.selectOption(shape);
    for (const [code, key] of representative) {
      await choose(code);
      await capture(`${key}-${shape}`);
      const background = await page.locator('[data-testid="coupon-B"] canvas').evaluate(canvas => canvas.dataset.calibrationFrame);
      if (!background) renderErrors.push(`${key}-${shape}: frame was not reported`);
    }
  }

  await choose("CYC-0002");
  await page.getByLabel("Lighting", { exact: true }).selectOption("direction");
  for (const angle of [0, 45, 90, 135, 180, 225, 270, 315]) {
    const lightAngle = page.locator(".fl-number").filter({ hasText: "Inspection light azimuth (°)" }).locator('input[type="number"]');
    await lightAngle.fill(String(angle));
    await lightAngle.blur();
    await capture(`nickel-direction-${angle}`);
  }

  await page.getByLabel("Lighting", { exact: true }).selectOption("studio");
  await choose("CYC-0109");
  for (const yaw of [0, 120, 240]) {
    const orbitYaw = page.locator(".fl-number").filter({ hasText: "Orbit yaw" }).locator('input[type="number"]');
    await orbitYaw.fill(String(yaw));
    await orbitYaw.blur();
    await capture(`pearl-sphere-yaw-${yaw}`);
  }

  await choose("CYC-0002");
  await page.getByLabel("Lighting", { exact: true }).selectOption("direction");
  const nickelAzimuth = page.locator(".fl-number").filter({ hasText: "Inspection light azimuth (°)" }).locator('input[type="number"]');
  const nickelElevation = page.locator(".fl-number").filter({ hasText: "Inspection light elevation (°)" }).locator('input[type="number"]');
  const nickelIntensity = page.locator(".fl-number").filter({ hasText: "Inspection light intensity (350 = 1)" }).locator('input[type="number"]');
  await nickelAzimuth.fill("90");
  await nickelAzimuth.blur();
  await nickelElevation.fill("40");
  await nickelElevation.blur();
  await nickelIntensity.fill("80");
  await nickelIntensity.blur();
  await geometry.selectOption("disc");
  await page.getByRole("button", { name: "Macro 8×" }).click();
  await page.getByLabel("Brush mode", { exact: true }).selectOption("off");
  await capture("nickel-brush-off-macro");
  await page.getByLabel("Brush mode", { exact: true }).selectOption("linear");
  await capture("nickel-brush-linear-macro");
  const nickelBrushResponse = await compareBrush("nickel-brush-off-macro", "nickel-brush-linear-macro");
  assert.ok(nickelBrushResponse.changedPixels > 100, `Nickel brushing did not affect the macro image: ${JSON.stringify(nickelBrushResponse)}`);
  await capture("nickel-disc-macro-8x");
  await page.getByRole("button", { name: "Exit Macro" }).click();

  for (const [code, key] of [["CYC-0012", "brass"], ["CYC-0108", "rubber"]]) {
    await geometry.selectOption("sphere");
    await choose(code);
    await page.getByRole("button", { name: "Macro 8×" }).click();
    await capture(`${key}-sphere-macro-8x`);
    await page.getByRole("button", { name: "Exit Macro" }).click();
  }

  assert.deepEqual(errors, []);
  assert.deepEqual(renderErrors, []);
  console.log(JSON.stringify({ materials: representative.map(([code, key]) => ({ code, key })), geometries: ["disc", "sphere"], nickelInspectionAngles: 8, nickelBrushMacroComparison: nickelBrushResponse, pearlCameraYawAngles: [0, 120, 240], macroChecks: ["nickel-disc", "brass-sphere", "rubber-sphere"], pageErrors: errors, renderErrors, evidence }, null, 2));
} finally {
  await browser.close();
}
