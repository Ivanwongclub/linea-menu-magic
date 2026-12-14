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
  for (const [label, value] of [["Tone", -0.75], ["Oxidation coverage", 0.32], ["Oxidation detail", 0.75], ["Oxidation morphology", 0.4], ["Organic pattern frequency (×)", 8], ["Oxidation boundary softness", 0.15]]) {
    await setNumber(label, value);
  }
  await setColour("Reflectance tint", "#9A9088");
  const colours = ["#23130F", "#2A2423", "#3A2118", "#46291D", "#563321"];
  const canvas = page.locator('[data-testid="coupon-B"] canvas');
  const variants = [];
  const frames = [];
  for (const colour of colours) {
    await setColour("Oxide colour", colour);
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try {
        const state = JSON.parse(root.dataset.calibrationState).recipe;
        return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState
          && state.secondaryColour.toUpperCase() === expected;
      } catch { return false; }
    }, colour);
    const image = await canvas.evaluate(node => {
      const sample = document.createElement("canvas"); sample.width = node.width; sample.height = node.height;
      const context = sample.getContext("2d", { willReadFrequently: true }); context.drawImage(node, 0, 0);
      const rgba = context.getImageData(0, 0, node.width, node.height).data;
      let count = 0, sumR = 0, sumG = 0, sumB = 0, sumL = 0, sumL2 = 0;
      const radius = Math.min(node.width, node.height) * 0.30;
      const cx = node.width * 0.5, cy = node.height * 0.5;
      for (let y = Math.floor(cy - radius); y < cy + radius; y++) for (let x = Math.floor(cx - radius); x < cx + radius; x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 > radius ** 2) continue;
        const i = (y * node.width + x) * 4;
        const l = 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
        sumR += rgba[i]; sumG += rgba[i + 1]; sumB += rgba[i + 2]; sumL += l; sumL2 += l * l; count++;
      }
      const meanL = sumL / count;
      return { rgba: Array.from(rgba), width: node.width, height: node.height, centreMeanRgb: [Math.round(sumR / count), Math.round(sumG / count), Math.round(sumB / count)], centreLuminanceStd: Math.sqrt(Math.max(0, sumL2 / count - meanL ** 2)) };
    });
    frames.push(image);
    const file = path.join(evidence, `antique-copper-oxide-${colour.slice(1)}.png`);
    await page.screenshot({ path: file, fullPage: true });
    const aRecipe = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
    assert.deepEqual(aRecipe, baseline, "View A remains the untouched owner recipe while varying oxide colour in B");
    variants.push({ oxideColour: colour, centreMeanRgb: image.centreMeanRgb, centreLuminanceStd: Number(image.centreLuminanceStd.toFixed(2)), screenshot: file, baselinePreserved: true });
  }
  let changedPixels = 0, maxChannelDelta = 0;
  const first = frames[0], last = frames.at(-1);
  for (let i = 0; i < first.rgba.length; i += 4) {
    let delta = 0;
    for (let c = 0; c < 3; c++) delta = Math.max(delta, Math.abs(first.rgba[i + c] - last.rgba[i + c]));
    if (delta > 1) changedPixels++;
    maxChannelDelta = Math.max(maxChannelDelta, delta);
  }
  assert.ok(changedPixels > 1000 && maxChannelDelta > 5, "oxide colour contrast must change actual rendered pixels");
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: "PASS", finish: "WINC-ANTIQUE-COPPER", geometry: "30 mm radial disc", studio: "Neutral finish-match", exposure: 0.92, fixedPattern: { detail: 0.75, morphology: 0.4, frequency: 8, boundarySoftness: 0.15, coverage: 0.32 }, variants, comparison: { from: colours[0], to: colours.at(-1), changedPixels, maxChannelDelta }, browserErrors: errors, evidence }, null, 2));
} finally {
  await browser.close();
}
