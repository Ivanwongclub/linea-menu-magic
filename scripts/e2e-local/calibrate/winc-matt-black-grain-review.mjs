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
  page.on("console", message => {
    if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text());
  });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all",
    consent: { necessary: true, analytics: false, marketing: false, functional: false },
    savedAt: new Date().toISOString(),
  })));
  await page.route("**/*", route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.locator('[data-testid="coupon-B"] canvas').waitFor();
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-MATT-BLACK"]').click();
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");

  const grainGroup = page.locator(".fl-group").filter({ has: page.locator("summary", { hasText: "Microtexture" }) });
  await grainGroup.locator("summary").click();
  const grain = grainGroup.locator(".fl-number").filter({ hasText: "Grain strength" }).locator('input[type="number"]');
  const view = page.locator('[data-testid="coupon-B"]');
  const canvas = view.locator("canvas");
  const waitForFrame = () => page.waitForFunction(() => {
    const root = document.querySelector('[data-testid="coupon-B"]');
    const current = root?.querySelector("canvas");
    return current && current.dataset.calibrationFrame === root.dataset.calibrationState;
  });
  const setGrain = async value => {
    await grain.fill(String(value));
    await grain.blur();
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      if (!root || root.querySelector("canvas")?.dataset.calibrationFrame !== root.dataset.calibrationState) return false;
      return JSON.parse(root.dataset.calibrationState).recipe.grainStrength === expected;
    }, value);
    await waitForFrame();
  };
  const snapshot = async name => {
    await waitForFrame();
    await view.screenshot({ path: path.join(evidence, `${name}.png`) });
    return canvas.evaluate(source => {
      const scratch = document.createElement("canvas");
      scratch.width = source.width;
      scratch.height = source.height;
      const context = scratch.getContext("2d", { willReadFrequently: true });
      context.drawImage(source, 0, 0);
      const image = context.getImageData(0, 0, source.width, source.height);
      return { width: image.width, height: image.height, rgba: Array.from(image.data) };
    });
  };
  const compare = (withGrain, withoutGrain) => {
    assert.deepEqual([withGrain.width, withGrain.height], [withoutGrain.width, withoutGrain.height]);
    let changedPixels = 0;
    let maxChannelDelta = 0;
    for (let i = 0; i < withGrain.rgba.length; i += 4) {
      let delta = 0;
      for (let channel = 0; channel < 3; channel += 1) {
        delta = Math.max(delta, Math.abs(withGrain.rgba[i + channel] - withoutGrain.rgba[i + channel]));
      }
      if (delta > 0) changedPixels += 1;
      maxChannelDelta = Math.max(maxChannelDelta, delta);
    }
    return { changedPixels, maxChannelDelta };
  };

  const results = [];
  for (const geometry of ["disc", "sphere"]) {
    await page.getByLabel("Preview geometry", { exact: true }).selectOption(geometry);
    await setGrain(0.4);
    const withGrain = await snapshot(`winc-matt-black-${geometry}-grain-0p4`);
    await setGrain(0);
    const withoutGrain = await snapshot(`winc-matt-black-${geometry}-grain-0`);
    const response = compare(withGrain, withoutGrain);
    if (geometry === "disc") {
      assert.ok(response.changedPixels > 1000 && response.maxChannelDelta > 5,
        `disc grain must visibly affect the renderer: ${JSON.stringify(response)}`);
    } else {
      assert.ok(response.changedPixels < 100,
        `subpixel spherical grain should be filtered at normal distance: ${JSON.stringify(response)}`);
    }
    results.push({ geometry, magnification: "normal", ...response,
      note: geometry === "sphere" ? "product-local grain is derivative-filtered at normal viewing distance; inspect at 8x" : undefined });
  }

  await page.getByRole("button", { name: "Macro 8×" }).click();
  await page.getByRole("button", { name: "Exit Macro", exact: true }).waitFor();
  await setGrain(0.4);
  const macroWithGrain = await snapshot("winc-matt-black-sphere-macro-8x-grain-0p4");
  await setGrain(0);
  const macroWithoutGrain = await snapshot("winc-matt-black-sphere-macro-8x-grain-0");
  const macroResponse = compare(macroWithGrain, macroWithoutGrain);
  assert.ok(macroResponse.changedPixels > 1000 && macroResponse.maxChannelDelta > 5,
    `sphere macro grain must visibly affect the renderer: ${JSON.stringify(macroResponse)}`);
  results.push({ geometry: "sphere", magnification: "macro 8×", ...macroResponse });
  await page.getByRole("button", { name: "Exit Macro" }).click();
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({
    finish: "WINC Matt Black",
    recipeValues: { chartHex: "#222325", roughness: 0.68, digitalGrainStrength: 0.4, digitalMicroRoughness: 0.1 },
    lighting: "balanced neutral finish-match studio",
    fixedCameraAndExposure: true,
    results,
    browserErrors: errors,
    evidence,
  }, null, 2));
} finally {
  await browser.close();
}
