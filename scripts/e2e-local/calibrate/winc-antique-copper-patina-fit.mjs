import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/11/winc-copper-reference-check";
const imageUrl = "https://metaloffcuts.co.uk/wp-content/uploads/2025/03/Antique-Copper-1.png";
const spreads = [0.1, 0.3, 0.5, 0.7, 0.9];
const modes = ["linearBlend", "softCoverage"];
await mkdir(evidence, { recursive: true });

function textureStats(data, width, height) {
  const luma = new Float32Array(width * height);
  for (let p = 0; p < width * height; p += 1) luma[p] = 0.2126 * data[p * 3] + 0.7152 * data[p * 3 + 1] + 0.0722 * data[p * 3 + 2];
  const blockStd = size => {
    const means = [];
    for (let y = 0; y < height; y += size) for (let x = 0; x < width; x += size) {
      let sum = 0, count = 0;
      for (let yy = y; yy < Math.min(height, y + size); yy += 1) for (let xx = x; xx < Math.min(width, x + size); xx += 1) { sum += luma[yy * width + xx]; count += 1; }
      means.push(sum / count);
    }
    const mean = means.reduce((sum, value) => sum + value, 0) / means.length;
    return Math.sqrt(means.reduce((sum, value) => sum + (value - mean) ** 2, 0) / means.length);
  };
  return { blockStd4: blockStd(4), blockStd8: blockStd(8), blockStd16: blockStd(16) };
}

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  let resolveImage;
  const imageBytesResponse = new Promise(resolve => { resolveImage = resolve; });
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text()); });
  page.on("response", async response => { if (response.url() === imageUrl && response.ok()) resolveImage(await response.body()); });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({ status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString() })));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin || url.href === imageUrl ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  await page.getByTestId("load-curated-reference").click();
  await page.waitForFunction(() => { const image = document.querySelector('[data-testid="calibration-reference-pane"] img'); return image?.complete && image.naturalWidth === 1024 && image.naturalHeight === 980; });
  const sourceBytes = await imageBytesResponse;
  const targetRgb = await sharp(sourceBytes).extract({ left: 312, top: 310, width: 400, height: 400 }).removeAlpha().resize(96, 96, { fit: "fill" }).raw().toBuffer();
  const targetStats = textureStats(targetRgb, 96, 96);

  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const reflectionGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Colour and reflection" }) });
  await reflectionGroup.evaluate(element => { element.open = true; });
  const tint = page.getByLabel("Reflectance tint", { exact: true });
  const tone = reflectionGroup.getByLabel("Tone", { exact: true });
  await tint.fill("#9D948A");
  await tone.fill("-0.75");
  await tone.blur();
  await page.waitForFunction(() => {
    const root = document.querySelector('[data-testid="coupon-B"]');
    try {
      const recipe = JSON.parse(root.dataset.calibrationState).recipe;
      return root?.querySelector("canvas")?.dataset.calibrationFrame === root?.dataset.calibrationState
        && recipe.baseColour?.toUpperCase() === "#9D948A" && recipe.tone === -0.75;
    } catch { return false; }
  });
  const fixedRecipe = await page.locator('[data-testid="coupon-B"]').evaluate(root => JSON.parse(root.dataset.calibrationState).recipe);
  assert.equal(fixedRecipe.baseColour.toUpperCase(), "#9D948A", "candidate F0 tint must be set through the Lab control");
  assert.equal(fixedRecipe.tone, -0.75, "candidate Tone must be set through the Lab control");

  const oxidationGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });
  await oxidationGroup.evaluate(element => { element.open = true; });
  const modeControl = await page.getByLabel("Oxidation blend", { exact: true }).count() ? page.getByLabel("Oxidation blend", { exact: true }) : null;
  assert.ok(modeControl, "disc surface should expose the shared oxidation blend selector");
  const spread = oxidationGroup.getByLabel("Patina spread", { exact: true });
  const preview = page.locator('[data-testid="coupon-B"]');
  const canvas = preview.locator("canvas");
  const captureCentralFace = () => canvas.evaluate(node => {
    const sample = document.createElement("canvas"); sample.width = node.width; sample.height = node.height;
    const context = sample.getContext("2d", { willReadFrequently: true }); context.drawImage(node, 0, 0);
    const { data, width, height } = context.getImageData(0, 0, node.width, node.height);
    let left = width, top = height, right = -1, bottom = -1;
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      if (Math.abs(data[i] - 36) + Math.abs(data[i + 1] - 36) + Math.abs(data[i + 2] - 38) < 12) continue;
      left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
    }
    const diameter = Math.min(right - left + 1, bottom - top + 1), size = Math.max(8, Math.floor(diameter * 0.4));
    const x0 = Math.floor((width - size) / 2), y0 = Math.floor((height - size) / 2), rgb = [];
    for (let y = y0; y < y0 + size; y += 1) for (let x = x0; x < x0 + size; x += 1) {
      const i = (y * width + x) * 4; rgb.push(data[i], data[i + 1], data[i + 2]);
    }
    const patch = document.createElement("canvas"); patch.width = patch.height = 96;
    const patchContext = patch.getContext("2d", { willReadFrequently: true });
    const imageData = new ImageData(new Uint8ClampedArray(rgb.flatMap((channel, index) => index % 3 === 2 ? [rgb[index - 2], rgb[index - 1], channel, 255] : [])), size, size);
    patchContext.putImageData(imageData, 0, 0);
    const scaled = document.createElement("canvas"); scaled.width = scaled.height = 96;
    const scaledContext = scaled.getContext("2d", { willReadFrequently: true }); scaledContext.drawImage(patch, 0, 0, 96, 96);
    return { rgba: Array.from(scaledContext.getImageData(0, 0, 96, 96).data), size };
  });

  const results = [];
  for (const mode of modes) {
    await modeControl.selectOption(mode);
    for (const value of spreads) {
      await spread.fill(String(value)); await spread.blur();
      await page.waitForFunction(expected => {
        const root = document.querySelector('[data-testid="coupon-B"]');
        try { const recipe = JSON.parse(root.dataset.calibrationState).recipe; return root?.querySelector("canvas")?.dataset.calibrationFrame === root?.dataset.calibrationState && recipe.patinaSpread === expected.spread && recipe.patinaMode === expected.mode; } catch { return false; }
      }, { spread: value, mode });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const crop = await captureCentralFace();
      const rgb = Buffer.alloc(96 * 96 * 3);
      for (let p = 0; p < 96 * 96; p += 1) { rgb[p * 3] = crop.rgba[p * 4]; rgb[p * 3 + 1] = crop.rgba[p * 4 + 1]; rgb[p * 3 + 2] = crop.rgba[p * 4 + 2]; }
      const stats = textureStats(rgb, 96, 96);
      const score = Object.keys(targetStats).reduce((sum, key) => sum + Math.abs(stats[key] - targetStats[key]), 0) / 3;
      results.push({ mode, spread: value, physicalCellMm: Number((0.08 + 0.8 * value).toFixed(3)), renderCropSizePx: crop.size, patternStats: Object.fromEntries(Object.entries(stats).map(([key, v]) => [key, Number(v.toFixed(2))])), meanAbsoluteStatsError: Number(score.toFixed(2)) });
      if ((mode === "linearBlend" && value === 0.3) || (mode === "softCoverage" && value === 0.5)) {
        await page.locator(".fl-stage").evaluate(stage => { stage.scrollTop = 0; });
        await page.screenshot({ path: path.join(evidence, `WINC-ANTIQUE-COPPER-patina-${mode}-${value.toFixed(1)}-oblique-1440x900.png`), fullPage: true, animations: "disabled" });
      }
    }
  }
  const lowestRawVarianceCandidate = results.reduce((best, item) => item.meanAbsoluteStatsError < best.meanAbsoluteStatsError ? item : best);
  assert.deepEqual(errors, [], `browser/shader errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({ finish: "WINC-ANTIQUE-COPPER", reference: "Metal Offcuts owner-designated acceptance image", sourceImageCrop: { x: 312, y: 310, width: 400, height: 400 }, targetTextureStats: Object.fromEntries(Object.entries(targetStats).map(([key, v]) => [key, Number(v.toFixed(2))])), fixedConditions: { F0: [0.955, 0.638, 0.538], tint: fixedRecipe.baseColour, tone: fixedRecipe.tone, geometry: "disc, default oblique view", lighting: "balanced neutral studio", exposure: 0.92 }, results, lowestRawVarianceCandidate, metricCaveat: "Raw luminance variance is affected by the uncontrolled source-photo lighting versus the reflective oblique Lab view; it is diagnostic only and does not select the appearance acceptance result. Selection is based on the paired actual Lab screenshots.", browserErrors: errors }, null, 2));
} finally { await browser.close(); }
