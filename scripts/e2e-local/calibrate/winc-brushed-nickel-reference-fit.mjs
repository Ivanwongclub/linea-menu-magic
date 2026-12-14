import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR;
const referenceUrl = "https://www.meirtaps.co.uk/cdn/shop/products/MD01-PVDBN_Meir_Brushed_Nickel_Round_Finish_Sample-1_1024x1024.jpg?v=1633410106";
if (evidence) await mkdir(evidence, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  let resolveReferenceBytes;
  const referenceBytesResponse = new Promise(resolve => { resolveReferenceBytes = resolve; });
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text());
  });
  page.on("response", async response => {
    if (response.url() === referenceUrl && response.ok()) resolveReferenceBytes(await response.body());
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
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-BRUSHED-NICKEL"]').click();
  await page.getByTestId("load-alternate-reference-1").click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth === 776 && image.naturalHeight === 1024;
  });

  const imageBytes = await referenceBytesResponse;
  assert.ok(imageBytes?.length, "Capture the owner-selected Meir reference from the real browser response");
  const reference = await sharp(imageBytes).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { data, info: { width, height } } = reference;
  assert.deepEqual([width, height], [776, 1024]);
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const index = (y * width + x) * 3;
    const [r, g, b] = data.slice(index, index + 3);
    if (r < 242 && g < 242 && b < 242 && Math.max(r, g, b) - Math.min(r, g, b) < 28) {
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  assert.ok(right > left && bottom > top, "Locate the gray sample disc in the reference image");
  const targetRgb = [];
  for (let y = Math.floor(top + (bottom - top) * 0.3); y < Math.ceil(top + (bottom - top) * 0.7); y += 1) {
    for (let x = Math.floor(left + (right - left) * 0.3); x < Math.ceil(left + (right - left) * 0.7); x += 1) {
      const index = (y * width + x) * 3;
      const [r, g, b] = data.slice(index, index + 3);
      if (r < 242 && g < 242 && b < 242) targetRgb.push(r, g, b);
    }
  }
  const median = rgb => [0, 1, 2].map(channel => {
    const values = [];
    for (let index = channel; index < rgb.length; index += 3) values.push(rgb[index]);
    values.sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)];
  });
  const targetMedian = median(targetRgb);
  assert.ok(targetMedian.every(value => value >= 195 && value <= 215), `Unexpected Meir sample crop: ${targetMedian}`);

  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const tintControl = page.getByLabel("Reflectance tint", { exact: true });
  const toneControl = page.getByLabel("Tone", { exact: true });
  const canvas = page.locator('[data-testid="coupon-B"] canvas');
  async function setCandidate(tint, tone) {
    await tintControl.fill(tint);
    await tintControl.press("Enter");
    await toneControl.fill(String(tone));
    await toneControl.press("Enter");
    await page.waitForFunction(({ expectedTint, expectedTone }) => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try {
        const recipe = JSON.parse(root.dataset.calibrationState).recipe;
        return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState
          && recipe.baseColour.toUpperCase() === expectedTint && recipe.tone === expectedTone;
      } catch { return false; }
    }, { expectedTint: tint, expectedTone: tone });
  }
  async function renderedMedian() {
    return canvas.evaluate(node => {
      const sample = document.createElement("canvas");
      sample.width = node.width; sample.height = node.height;
      const context = sample.getContext("2d"); context.drawImage(node, 0, 0);
      const { data, width, height } = context.getImageData(0, 0, node.width, node.height);
      let left = width, top = height, right = -1, bottom = -1;
      for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        if (Math.abs(data[i] - 36) + Math.abs(data[i + 1] - 36) + Math.abs(data[i + 2] - 38) > 12) {
          left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
        }
      }
      const rgb = [];
      for (let y = Math.floor(top + (bottom - top) * 0.3); y < Math.ceil(top + (bottom - top) * 0.7); y += 1) {
        for (let x = Math.floor(left + (right - left) * 0.3); x < Math.ceil(left + (right - left) * 0.7); x += 1) {
          const i = (y * width + x) * 4;
          if (Math.abs(data[i] - 36) + Math.abs(data[i + 1] - 36) + Math.abs(data[i + 2] - 38) > 12) rgb.push(data[i], data[i + 1], data[i + 2]);
        }
      }
      return [0, 1, 2].map(channel => {
        const values = [];
        for (let index = channel; index < rgb.length; index += 3) values.push(rgb[index]);
        values.sort((a, b) => a - b);
        return values[Math.floor(values.length / 2)];
      });
    });
  }
  const measure = async (tint, tone) => {
    await setCandidate(tint, tone);
    const rgb = await renderedMedian();
    return { tint, tone, rgb, medianChannelMae: Number(rgb.reduce((sum, value, i) => sum + Math.abs(value - targetMedian[i]), 0) / 3).toFixed(2) };
  };
  const baseline = await measure("#FFFFFF", 0);
  const candidate = await measure("#A0A8B0", -0.4);
  assert.ok(Number(candidate.medianChannelMae) < 5, `Candidate should closely fit the reference center: ${JSON.stringify(candidate)}`);
  assert.ok(Number(candidate.medianChannelMae) + 20 < Number(baseline.medianChannelMae), `Candidate must improve on the original tint: ${JSON.stringify({ baseline, candidate })}`);

  const state = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state"));
  assert.deepEqual(state.recipe.conductorF0, [0.66, 0.609, 0.526]);
  assert.deepEqual([state.recipe.roughness, state.recipe.anisotropy, state.recipe.brushAngle, state.recipe.grooveDepth, state.recipe.oxideCoverage], [0.32, 0.75, 180, 0.045000000000000005, 0.05]);
  assert.equal(await page.getByTestId("curated-reference-link").getAttribute("href"), "https://www.meirtaps.co.uk/products/finish-sample-brushed-nickel");
  if (evidence) {
    const stem = "WINC-BRUSHED-NICKEL-Meir-fit";
    await page.evaluate(() => {
      window.scrollTo({ top: 0, behavior: "instant" });
      document.querySelector(".fl-stage")?.scrollTo({ top: 0, behavior: "instant" });
    });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.screenshot({ path: path.join(evidence, `${stem}-1440x900.png`) });
    await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, `${stem}-disc.png`) });
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({
    finish: "WINC-BRUSHED-NICKEL", reference: "Meir PVD Brushed Nickel sample disc (owner-designated online appearance standard)",
    imageSize: [width, height], detectedSampleBounds: [left, top, right, bottom], targetMedianRgb: targetMedian,
    conditions: { geometry: "30 mm circular disc", lighting: "balanced studio", exposure: 0.92, camera: "default fixed", renderer: "shared" },
    baseline, candidate, unchangedOwnerInputs: { conductorF0: state.recipe.conductorF0, roughness: state.recipe.roughness, anisotropy: state.recipe.anisotropy, ringDegrees: state.recipe.brushAngle, grooveDepth: state.recipe.grooveDepth, age: state.recipe.oxideCoverage },
    browserErrors: errors, evidence: evidence ?? null,
  }, null, 2));
} finally { await browser.close(); }
