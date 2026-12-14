import assert from "node:assert/strict";
import { chromium } from "playwright";
import sharp from "sharp";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const referenceUrl = "https://metaloffcuts.co.uk/wp-content/uploads/2025/03/Antique-Copper-1.png";
const candidates = [
  { tint: "#D0D8CC", tone: -1 }, { tint: "#D0D8CC", tone: -0.75 },
  { tint: "#A88973", tone: -1 }, { tint: "#A88973", tone: -0.75 }, { tint: "#A88973", tone: -0.5 },
  { tint: "#9D6A4E", tone: -1 }, { tint: "#9D6A4E", tone: -0.75 }, { tint: "#9D6A4E", tone: -0.5 },
  { tint: "#8B5A41", tone: -1 }, { tint: "#8B5A41", tone: -0.75 }, { tint: "#8B5A41", tone: -0.5 },
  { tint: "#71442F", tone: -1 }, { tint: "#71442F", tone: -0.75 }, { tint: "#71442F", tone: -0.5 },
  { tint: "#A09084", tone: -0.85 }, { tint: "#A09084", tone: -0.75 }, { tint: "#A09084", tone: -0.65 },
  { tint: "#9A9088", tone: -0.85 }, { tint: "#9A9088", tone: -0.75 }, { tint: "#9A9088", tone: -0.65 },
  { tint: "#A28D82", tone: -0.85 }, { tint: "#A28D82", tone: -0.75 }, { tint: "#A28D82", tone: -0.65 },
  { tint: "#9D948A", tone: -0.85 }, { tint: "#9D948A", tone: -0.75 }, { tint: "#9D948A", tone: -0.65 },
];
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  let resolveReferenceBytes;
  const referenceBytesResponse = new Promise(resolve => { resolveReferenceBytes = resolve; });
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text()); });
  page.on("response", async response => { if (response.url() === referenceUrl && response.ok()) resolveReferenceBytes(await response.body()); });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({ status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString() })));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin || url.href === referenceUrl ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  await page.getByTestId("load-curated-reference").click();
  await page.waitForFunction(() => { const image = document.querySelector('[data-testid="calibration-reference-pane"] img'); return image?.complete && image.naturalWidth === 1024 && image.naturalHeight === 980; });
  const referenceBytes = await referenceBytesResponse;
  assert.ok(referenceBytes?.length, "actual Metal Offcuts image response should be captured for the fit calculation");

  const target = await sharp(referenceBytes).extract({ left: 312, top: 310, width: 400, height: 400 }).removeAlpha().raw().toBuffer();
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
  const tint = page.getByLabel("Reflectance tint", { exact: true });
  const canvas = page.locator('[data-testid="coupon-B"] canvas');
  const samples = [];
  for (const candidate of candidates) {
    await tint.fill(candidate.tint);
    await tone.fill(String(candidate.tone));
    await tone.blur();
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try {
        const recipe = JSON.parse(root.dataset.calibrationState).recipe;
        return root?.querySelector("canvas")?.dataset.calibrationFrame === root?.dataset.calibrationState && recipe.tone === expected.tone && recipe.baseColour === expected.tint;
      } catch { return false; }
    }, candidate);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const canvasData = await canvas.evaluate(node => {
      const sample = document.createElement("canvas"); sample.width = node.width; sample.height = node.height;
      const context = sample.getContext("2d", { willReadFrequently: true }); context.drawImage(node, 0, 0);
      const { data, width, height } = context.getImageData(0, 0, node.width, node.height);
      let left = width, top = height, right = -1, bottom = -1;
      for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        if (Math.abs(data[i] - 36) + Math.abs(data[i + 1] - 36) + Math.abs(data[i + 2] - 38) < 12) continue;
        left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
      }
      const x0 = Math.floor(left + (right - left) * 0.3), x1 = Math.ceil(left + (right - left) * 0.7);
      const y0 = Math.floor(top + (bottom - top) * 0.3), y1 = Math.ceil(top + (bottom - top) * 0.7);
      const rgb = [];
      for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) {
        const i = (y * width + x) * 4;
        if (Math.abs(data[i] - 36) + Math.abs(data[i + 1] - 36) + Math.abs(data[i + 2] - 38) < 12) continue;
        rgb.push(data[i], data[i + 1], data[i + 2]);
      }
      return { bounds: [left, top, right, bottom], median: [0, 1, 2].map(channel => {
        const values = [];
        for (let i = channel; i < rgb.length; i += 3) values.push(rgb[i]);
        values.sort((a, b) => a - b);
        return values[Math.floor(values.length / 2)];
      }) };
    });
    assert.ok(canvasData.bounds[2] > canvasData.bounds[0] && canvasData.bounds[3] > canvasData.bounds[1]);
    const mae = canvasData.median.reduce((sum, channel, index) => sum + Math.abs(channel - targetMedian[index]), 0) / 3;
    samples.push({ ...candidate, renderedMedianRgb: canvasData.median, medianChannelMae: Number(mae.toFixed(2)) });
  }
  assert.deepEqual(errors, []);
  const bestCandidate = samples.reduce((best, sample) => sample.medianChannelMae < best.medianChannelMae ? sample : best);
  console.log(JSON.stringify({
    finish: "WINC-ANTIQUE-COPPER",
    reference: "Metal Offcuts Antique Copper whole-disc online photo; owner-designated visual acceptance target",
    sourcePage: "https://metaloffcuts.co.uk/metal-finish-visual-guide/",
    imageSize: await sharp(referenceBytes).metadata().then(({ width, height }) => [width, height]),
    targetCrop: "central 400×400 px of image, excluding perimeter and background",
    candidateSet: "bounded digital-only tone and reflectance-tint screen fit; F0, lighting, geometry, camera and exposure fixed",
    targetMedianRgb: targetMedian,
    conditions: { geometry: "disc", lighting: "balanced neutral studio", exposure: 0.92, viewport: "1440×900", sharedRenderer: true, camera: "unchanged default" },
    bestCandidate,
    samples,
    caveat: "The crop median tests broad screen-space tone only, not texture, BRDF, patina morphology, camera/light differences in the source photo or controlled colorimetry.",
    browserErrors: errors,
  }, null, 2));
} finally { await browser.close(); }
