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
    status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString(),
  })));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin || url.href === "https://metaloffcuts.co.uk/wp-content/uploads/2025/03/Antique-Copper-1.png"
      ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0;
  });
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const setNumber = async (label, value) => {
    const input = page.getByRole("spinbutton", { name: label, exact: true });
    await input.fill(String(value)); await input.blur();
  };
  const setColour = async (label, value) => {
    const input = page.getByLabel(label, { exact: true });
    await input.fill(value); await input.press("Enter");
  };
  const oxideGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });
  await oxideGroup.locator("summary").click();
  const canvas = page.locator('[data-testid="coupon-B"] canvas');
  const results = [];
  const frames = [];
  for (const frequency of [4, 6, 8]) {
    await setNumber("Tone", -0.75);
    await setColour("Reflectance tint", "#9A9088");
    await setColour("Oxide colour", "#46291D");
    await setNumber("Oxidation coverage", 0.32);
    await setNumber("Oxidation detail", 0.75);
    await setNumber("Oxidation morphology", 0.4);
    await setNumber("Organic pattern frequency (×)", frequency);
    await setNumber("Oxidation boundary softness", 0.15);
    const expected = frequency;
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try {
        const state = JSON.parse(root.dataset.calibrationState).recipe;
        return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState
          && state.patinaMorphology === 0.4 && state.patinaDetail === 0.75
          && state.patinaMorphologyScale === expected && state.patinaBoundarySoftness === 0.15;
      } catch { return false; }
    }, expected);
    const screenshot = path.join(evidence, `antique-copper-detail75-frequency-${frequency}.png`);
    await page.screenshot({ path: screenshot, fullPage: true });
    frames.push(await canvas.evaluate(node => {
      const sample = document.createElement("canvas"); sample.width = node.width; sample.height = node.height;
      const context = sample.getContext("2d", { willReadFrequently: true }); context.drawImage(node, 0, 0);
      return { rgba: Array.from(context.getImageData(0, 0, node.width, node.height).data), width: node.width, height: node.height };
    }));
    const baselineAfter = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
    assert.deepEqual(baselineAfter, baseline);
    results.push({ detail: 0.75, morphology: 0.4, frequency, softness: 0.15, screenshot, baselinePreserved: true });
  }
  let changedPixels4to8 = 0, maxChannelDelta4to8 = 0;
  for (let index = 0; index < frames[0].rgba.length; index += 4) {
    let pixelDelta = 0;
    for (let channel = 0; channel < 3; channel += 1) {
      const delta = Math.abs(frames[0].rgba[index + channel] - frames[2].rgba[index + channel]);
      pixelDelta = Math.max(pixelDelta, delta); maxChannelDelta4to8 = Math.max(maxChannelDelta4to8, delta);
    }
    if (pixelDelta > 1) changedPixels4to8 += 1;
  }
  assert.ok(changedPixels4to8 > 100, "frequency must alter the actual view B material rendering");
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: "PASS", finish: "WINC-ANTIQUE-COPPER", geometry: "30 mm radial disc", studio: "Neutral finish-match", exposure: 0.92, candidates: results, frequencyComparison: { from: 4, to: 8, changedPixels: changedPixels4to8, maxChannelDelta: maxChannelDelta4to8 }, browserErrors: errors, evidence }, null, 2));
} finally {
  await browser.close();
}
