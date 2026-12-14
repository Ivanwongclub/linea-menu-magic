import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-oxide-blend-bracket";
const referenceImage = "https://metaloffcuts.co.uk/wp-content/uploads/2025/03/Antique-Copper-1.png";
const warmOxide = "#6B432B";
const colourCandidates = ["#2A2423", "#563321", warmOxide];
await mkdir(evidence, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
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
    return url.origin === new URL(base).origin || url.hostname === "metaloffcuts.co.uk" ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  await page.getByTestId("load-curated-reference").click();
  await page.waitForFunction(expected => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth === 1024 && image.src === expected;
  }, referenceImage);
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const oxideGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });
  await oxideGroup.locator("summary").click();

  const blend = page.getByRole("spinbutton", { name: "Oxide material blend strength", exact: true });
  const colour = page.getByLabel("Oxide colour", { exact: true });
  const canvas = page.locator('[data-testid="coupon-B"] canvas');
  const sample = async () => canvas.evaluate(node => {
    const scratch = document.createElement("canvas");
    scratch.width = node.width;
    scratch.height = node.height;
    const context = scratch.getContext("2d", { willReadFrequently: true });
    context.drawImage(node, 0, 0);
    const data = Array.from(context.getImageData(0, 0, node.width, node.height).data);
    const radius = Math.min(node.width, node.height) * 0.3;
    const cx = node.width / 2;
    const cy = node.height / 2;
    let count = 0;
    const sum = [0, 0, 0];
    for (let y = 0; y < node.height; y += 1) for (let x = 0; x < node.width; x += 1) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > radius ** 2) continue;
      const index = (y * node.width + x) * 4;
      sum[0] += data[index]; sum[1] += data[index + 1]; sum[2] += data[index + 2]; count += 1;
    }
    return { data, meanRgb: sum.map(value => Number((value / count).toFixed(2))) };
  });
  const waitForRecipe = async (expectedBlend, expectedColour) => page.waitForFunction(expected => {
    const root = document.querySelector('[data-testid="coupon-B"]');
    try {
      const recipe = JSON.parse(root.dataset.calibrationState).recipe;
      return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState
        && recipe.patinaMaterialBlend === expected.blend && recipe.secondaryColour === expected.colour;
    } catch { return false; }
  }, { blend: expectedBlend, colour: expectedColour });
  const saveCapture = async name => {
    const screenshot = path.join(evidence, `${name}.png`);
    await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });
    assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline);
    return screenshot;
  };
  const compareFrames = (frame, reference) => {
    let changedPixels = 0;
    let maxChannelDelta = 0;
    let sumChannelDelta = 0;
    for (let index = 0; index < frame.data.length; index += 4) {
      let pixelDelta = 0;
      for (let channel = 0; channel < 3; channel += 1) {
        const delta = Math.abs(frame.data[index + channel] - reference.data[index + channel]);
        pixelDelta = Math.max(pixelDelta, delta);
        maxChannelDelta = Math.max(maxChannelDelta, delta);
        sumChannelDelta += delta;
      }
      if (pixelDelta > 1) changedPixels += 1;
    }
    return { changedPreviewPixels: changedPixels, maxChannelDelta, meanAbsoluteChannelDelta: Number((sumChannelDelta / frame.data.length).toFixed(4)) };
  };

  const blendResults = [];
  let zeroBlendFrame;
  for (const value of [0, 0.5, 1]) {
    await colour.fill(warmOxide);
    await colour.press("Enter");
    await blend.fill(String(value));
    await blend.blur();
    await waitForRecipe(value, warmOxide);
    const frame = await sample();
    zeroBlendFrame ??= frame;
    blendResults.push({
      patinaMaterialBlend: value,
      meanRgb: frame.meanRgb,
      ...compareFrames(frame, zeroBlendFrame),
      screenshot: await saveCapture(`oxide-blend-${String(value).replace(".", "-")}`),
    });
  }
  const colourResults = [];
  let darkOxideFrame;
  for (const candidate of colourCandidates) {
    await blend.fill("1");
    await blend.blur();
    await colour.fill(candidate);
    await colour.press("Enter");
    await waitForRecipe(1, candidate);
    const frame = await sample();
    darkOxideFrame ??= frame;
    colourResults.push({
      oxideColour: candidate,
      meanRgb: frame.meanRgb,
      ...compareFrames(frame, darkOxideFrame),
      screenshot: await saveCapture(`oxide-${candidate.slice(1)}-blend-1`),
    });
  }
  assert.deepEqual(errors, [], `browser/shader errors: ${errors.join(" | ")}`);
  assert.ok(blendResults.at(-1).maxChannelDelta > 5, "full oxide material blend should visibly change the renderer output");
  assert.ok(colourResults.at(-1).maxChannelDelta > 5, "oxide colour should visibly affect the full-blend output");
  console.log(JSON.stringify({
    status: "PASS",
    finish: "WINC-ANTIQUE-COPPER",
    fixed: {
      conductorF0: baseline.conductorF0, oxideCoverage: baseline.oxideCoverage, geometry: "30 mm disc",
      renderer: "shared G1", lighting: "Neutral finish-match studio", exposure: 0.92, camera: "fixed default oblique",
    },
    blendResults,
    colourResults,
    browserAndShaderErrors: errors.length,
    profileSaved: false,
    note: "Captures are digital appearance comparisons to the owner-selected online image, not WINC physical samples.",
  }, null, 2));
} finally {
  await browser.close();
}
