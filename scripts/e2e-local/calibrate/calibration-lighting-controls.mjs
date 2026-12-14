import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.WINC_EVIDENCE_DIR;
const brightNickelImage = "https://images.squarespace-cdn.com/content/v1/646257fa7d445237e0d45f93/95979b14-3f16-463d-85a9-7d540a09ade8/Bright%2BNickel_Fiona%2BMcDonald.jpg";
if (evidence) await mkdir(evidence, { recursive: true });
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
    if (url.origin === new URL(base).origin || (route.request().resourceType() === "image" && url.href === brightNickelImage)) return route.continue();
    return route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("sphere");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-BRIGHT-NICKEL"]').click();
  await page.waitForFunction(expectedUrl => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0 && image.src === expectedUrl;
  }, brightNickelImage);
  await page.getByLabel("Lighting", { exact: true }).selectOption("direction");
  await page.addStyleTag({ content: ".fl-views{flex:none!important;height:480px!important}.fl-view{min-height:0!important}.fl-canvas{height:420px!important;min-height:0!important;flex:none!important}" });
  await page.waitForFunction(() => document.querySelector('[data-testid="coupon-B"] canvas')?.height === 420);
  await page.getByRole("button", { name: "Compare A/B", exact: true }).click();
  await page.waitForFunction(() => ["coupon-A", "coupon-B"].every(id => {
    const view = document.querySelector(`[data-testid="${id}"]`);
    return view?.querySelector("canvas")?.dataset.calibrationFrame === view.dataset.calibrationState;
  }));
  const baselineRecipe = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe;

  async function capture(key) {
    await page.waitForFunction(() => {
      const view = document.querySelector('[data-testid="coupon-B"]');
      const canvas = view?.querySelector("canvas");
      return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState;
    });
    await page.locator('[data-testid="coupon-B"] canvas').evaluate((source, name) => {
      const scratch = document.createElement("canvas");
      scratch.width = source.width;
      scratch.height = source.height;
      const context = scratch.getContext("2d", { willReadFrequently: true });
      context.drawImage(source, 0, 0);
      window.lightingFrames ??= {};
      window.lightingFrames[name] = context.getImageData(0, 0, source.width, source.height);
    }, key);
    if (evidence && ["default", "environment-0.5", "environment-1.5"].includes(key)) {
      await page.screenshot({ path: path.join(evidence, `bright-nickel-environment-${key === "default" ? "1.0" : key.slice("environment-".length)}-1440x900.png`), fullPage: true });
    }
  }
  async function compare(a, b) {
    return page.evaluate(([firstName, secondName]) => {
      const first = window.lightingFrames[firstName];
      const second = window.lightingFrames[secondName];
      if (first.width !== second.width || first.height !== second.height) throw new Error(`Canvas resize changed frame dimensions: ${first.width}×${first.height} → ${second.width}×${second.height}`);
      let changed = 0;
      let total = 0;
      for (let i = 0; i < first.data.length; i += 4) {
        const delta = Math.abs(first.data[i] - second.data[i]) + Math.abs(first.data[i + 1] - second.data[i + 1]) + Math.abs(first.data[i + 2] - second.data[i + 2]);
        total += delta;
        if (delta > 3) changed += 1;
      }
      return { width: first.width, height: first.height, changed, mean: total / (first.width * first.height * 3) };
    }, [a, b]);
  }
  async function setNumber(label, value) {
    const input = page.locator(".fl-number").filter({ hasText: label }).locator('input[type="number"]');
    await input.fill(String(value));
    await input.blur();
  }

  await capture("default");
  await setNumber("Environment reflection strength", 0.5);
  await capture("environment-0.5");
  const environmentLowChange = await compare("default", "environment-0.5");
  assert.ok(environmentLowChange.changed > 100, `Environment reflection strength 0.5 did not affect the preview: ${JSON.stringify(environmentLowChange)}`);
  await setNumber("Environment reflection strength", 1.5);
  await capture("environment-1.5");
  const environmentHighChange = await compare("default", "environment-1.5");
  assert.ok(environmentHighChange.changed > 100, `Environment reflection strength 1.5 did not affect the preview: ${JSON.stringify(environmentHighChange)}`);
  for (const id of ["coupon-A", "coupon-B"]) {
    const state = JSON.parse(await page.locator(`[data-testid="${id}"]`).getAttribute("data-calibration-state"));
    assert.equal(state.environmentStrength, 1.5, `${id} did not receive the shared environment setting`);
  }
  assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe, baselineRecipe, "preview lighting must not modify the material recipe");
  await page.getByTestId("reset-inspection-conditions").click();
  assert.equal(JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).environmentStrength, 1);
  await page.getByLabel("Lighting", { exact: true }).selectOption("direction");
  await page.waitForFunction(() => document.querySelector('[data-testid="coupon-B"] canvas')?.dataset.calibrationFrame === document.querySelector('[data-testid="coupon-B"]')?.dataset.calibrationState);
  await setNumber("Inspection light azimuth (°)", 0);
  await capture("azimuth-0");
  const azimuthChange = await compare("default", "azimuth-0");
  assert.ok(azimuthChange.changed > 100, `Azimuth did not affect preview: ${JSON.stringify(azimuthChange)}`);

  await setNumber("Inspection light azimuth (°)", 45);
  await setNumber("Inspection light elevation (°)", 15);
  await capture("elevation-15");
  const elevationChange = await compare("default", "elevation-15");
  assert.ok(elevationChange.changed > 100, `Elevation did not affect preview: ${JSON.stringify(elevationChange)}`);

  await setNumber("Inspection light elevation (°)", 56);
  await setNumber("Exposure", 1.5);
  await capture("exposure-1_5");
  const exposureChange = await compare("default", "exposure-1_5");
  assert.ok(exposureChange.changed > 100, `Exposure did not affect preview: ${JSON.stringify(exposureChange)}`);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ referenceLoaded: brightNickelImage, environmentLowChange, environmentHighChange, sharedAcrossAB: true, recipeUnchanged: true, resetStrength: 1, azimuthChange, elevationChange, exposureChange, browserErrors: errors }, null, 2));
} finally {
  await browser.close();
}
