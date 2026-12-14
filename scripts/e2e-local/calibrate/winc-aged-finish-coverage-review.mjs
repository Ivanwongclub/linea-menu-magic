import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.WINC_EVIDENCE_DIR;
if (!evidence) throw new Error("Set WINC_EVIDENCE_DIR to the evidence output directory");
await mkdir(evidence, { recursive: true });

const finishes = [
  ["WINC-GUNMETAL", 0.05],
  ["WINC-ANTIQUE-BRASS", 0.65],
  ["WINC-ANTIQUE-COPPER", 0.44],
  ["WINC-ANTIQUE-SILVER", 0.60],
  ["WINC-BRUSHED-NICKEL", 0.05],
];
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
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  const oxideGroup = page.locator(".fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });

  const view = page.locator('[data-testid="coupon-B"]');
  const canvas = view.locator("canvas");
  const waitForFrame = () => page.waitForFunction(() => {
    const root = document.querySelector('[data-testid="coupon-B"]');
    const current = root?.querySelector("canvas");
    return current && current.dataset.calibrationFrame === root.dataset.calibrationState;
  });
  const capture = async name => {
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
  const difference = (a, b) => {
    assert.deepEqual([a.width, a.height], [b.width, b.height]);
    let changedPixels = 0;
    let maxChannelDelta = 0;
    for (let i = 0; i < a.rgba.length; i += 4) {
      let delta = 0;
      for (let channel = 0; channel < 3; channel += 1) delta = Math.max(delta, Math.abs(a.rgba[i + channel] - b.rgba[i + channel]));
      if (delta > 1) changedPixels += 1;
      maxChannelDelta = Math.max(maxChannelDelta, delta);
    }
    return { changedPixels, maxChannelDelta };
  };
  const setOxidation = async value => {
    await oxideGroup.waitFor({ state: "visible" });
    await oxideGroup.evaluate(element => { element.open = true; });
    const input = oxideGroup.locator(".fl-number").filter({ hasText: "Oxidation coverage" }).locator('input[type="number"]');
    await input.fill(String(value));
    await input.blur();
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      if (!root || root.querySelector("canvas")?.dataset.calibrationFrame !== root.dataset.calibrationState) return false;
      return JSON.parse(root.dataset.calibrationState).recipe.oxideCoverage === expected;
    }, value);
  };
  const result = [];
  for (const [id, age] of finishes) {
    await page.locator(`[data-testid="calibration-finish"][data-code="${id}"]`).click();
    const state = JSON.parse(await view.getAttribute("data-calibration-state"));
    assert.equal(state.recipe.oxideCoverage, age, `${id} must start with its owner Age value`);
    for (const geometry of ["disc", "sphere", "cylinder"]) {
      await page.getByLabel("Preview geometry", { exact: true }).selectOption(geometry);
      await setOxidation(age);
      const on = await capture(`${id}-${geometry}-oxidation-${String(age).replace(".", "p")}`);
      await setOxidation(0);
      const off = await capture(`${id}-${geometry}-oxidation-0`);
      const response = difference(on, off);
      assert.ok(response.changedPixels > 1000 && response.maxChannelDelta > 5,
        `${id} Age ${age} oxidation should reach ${geometry}: ${JSON.stringify(response)}`);
      result.push({ id, age, geometry, ...response });
    }
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({
    finishes: finishes.length,
    geometries: ["disc", "sphere", "cylinder"],
    lighting: "balanced neutral finish-match studio",
    exposureAndCamera: "unchanged across each on/off pair",
    result,
    browserErrors: errors,
    evidence,
  }, null, 2));
} finally {
  await browser.close();
}
