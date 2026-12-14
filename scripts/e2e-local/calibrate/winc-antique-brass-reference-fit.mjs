import assert from "node:assert/strict";
import { chromium } from "playwright";
import sharp from "sharp";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const referenceUrl = "https://classicbrass.com/wp-content/uploads/2025/02/Antique-Brass-AB-Top-View.jpg";
const tones = [-0.85, -0.8, -0.75, -0.7, -0.65, -0.6];
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  let referenceBytes;
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text()); });
  page.on("response", async response => {
    if (response.url() === referenceUrl && response.ok()) referenceBytes = await response.body();
  });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString(),
  })));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin || url.href === referenceUrl ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-BRASS"]').click();
  const alternate = page.getByTestId("alternate-reference-option").filter({ hasText: "Classic Brass" });
  await alternate.getByRole("button", { name: "Load alternate image" }).click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth === 1000 && image.naturalHeight === 1000;
  });
  assert.ok(referenceBytes?.length, "actual Classic Brass image response should be captured for the fit calculation");

  const target = await sharp(referenceBytes).extract({ left: 300, top: 300, width: 400, height: 400 }).removeAlpha().raw().toBuffer();
  const medianRgb = data => [0, 1, 2].map(channel => {
    const values = [];
    for (let index = channel; index < data.length; index += 3) values.push(data[index]);
    values.sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)];
  });
  const targetMedian = medianRgb(target);
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const reflection = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Colour and reflection" }) });
  const tone = reflection.getByLabel("Tone", { exact: true });
  const canvas = page.locator('[data-testid="coupon-B"] canvas');
  const samples = [];
  for (const value of tones) {
    await tone.fill(String(value));
    await tone.blur();
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try { return root?.querySelector("canvas")?.dataset.calibrationFrame === root?.dataset.calibrationState && JSON.parse(root.dataset.calibrationState).recipe.tone === expected; }
      catch { return false; }
    }, value);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const canvasData = await canvas.evaluate(node => {
      const sample = document.createElement("canvas"); sample.width = node.width; sample.height = node.height;
      const context = sample.getContext("2d", { willReadFrequently: true }); context.drawImage(node, 0, 0);
      const { data, width, height } = context.getImageData(0, 0, node.width, node.height);
      let left = width, top = height, right = -1, bottom = -1;
      for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
        const index = (y * width + x) * 4;
        if (Math.abs(data[index] - 36) + Math.abs(data[index + 1] - 36) + Math.abs(data[index + 2] - 38) < 12) continue;
        left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
      }
      const x0 = Math.floor(left + (right - left) * 0.30), x1 = Math.ceil(left + (right - left) * 0.70);
      const y0 = Math.floor(top + (bottom - top) * 0.30), y1 = Math.ceil(top + (bottom - top) * 0.70);
      const rgb = [];
      for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) {
        const index = (y * width + x) * 4;
        if (Math.abs(data[index] - 36) + Math.abs(data[index + 1] - 36) + Math.abs(data[index + 2] - 38) < 12) continue;
        rgb.push(data[index], data[index + 1], data[index + 2]);
      }
      return { width, height, bounds: [left, top, right, bottom], median: [0, 1, 2].map(channel => {
        const values = [];
        for (let index = channel; index < rgb.length; index += 3) values.push(rgb[index]);
        values.sort((a, b) => a - b);
        return values[Math.floor(values.length / 2)];
      }) };
    });
    assert.ok(canvasData.bounds[2] > canvasData.bounds[0] && canvasData.bounds[3] > canvasData.bounds[1], "disc pixels should be measurable");
    const mae = canvasData.median.reduce((total, channel, index) => total + Math.abs(channel - targetMedian[index]), 0) / 3;
    samples.push({ tone: value, renderedMedianRgb: canvasData.median, medianChannelMae: Number(mae.toFixed(2)), canvas: [canvasData.width, canvasData.height] });
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({
    finish: "WINC-ANTIQUE-BRASS",
    reference: "Classic Brass AB round top-view online image; owner-designated visual acceptance target, third-party source",
    referenceUrl: "https://classicbrass.com/finishes/",
    imageSize: await sharp(referenceBytes).metadata().then(({ width, height }) => [width, height]),
    targetCrop: "center 400×400 pixels of the 1000×1000 image, excludes rim/background",
    targetMedianRgb: targetMedian,
    conditions: { geometry: "disc", lighting: "balanced neutral studio", exposure: 0.92, viewport: "1440×900", sharedRenderer: true },
    samples,
    caveat: "Screen-space central-region median fit evaluates only broad tone; it does not fit texture, BRDF, patina morphology, colorimetry, or physical surface equivalence.",
    browserErrors: errors,
  }, null, 2));
} finally {
  await browser.close();
}
