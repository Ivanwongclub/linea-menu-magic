import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-brass-coverage-blend-bracket";
const referenceImage = "https://ahbrass.co.uk/cdn/shop/files/brushed-antique-brass_400x.jpg?v=1201931445627000779";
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
    return url.origin === new URL(base).origin || url.href === referenceImage ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-BRASS"]').click();
  await page.getByTestId("load-curated-reference").click();
  await page.waitForFunction(expected => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth === 400 && image.src === expected;
  }, referenceImage);
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  assert.equal(baseline.conductorF0?.join(","), "0.91,0.778,0.423");
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const group = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });
  await group.locator("summary").click();
  const coverage = page.getByRole("spinbutton", { name: "Oxidation coverage", exact: true });
  const mode = page.getByLabel("Oxidation blend", { exact: true });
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
  const results = [];
  let ownerStartFrame;
  for (const blend of ["softCoverage", "linearBlend"]) for (const value of [0.25, 0.45, 0.65]) {
    await mode.selectOption(blend);
    await coverage.fill(String(value));
    await coverage.blur();
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try {
        const recipe = JSON.parse(root.dataset.calibrationState).recipe;
        return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState
          && recipe.patinaMode === expected.blend && recipe.oxideCoverage === expected.coverage;
      } catch { return false; }
    }, { blend, coverage: value });
    const frame = await sample();
    ownerStartFrame ??= frame;
    let changedPixels = 0;
    let maxChannelDelta = 0;
    for (let index = 0; index < frame.data.length; index += 4) {
      let pixelDelta = 0;
      for (let channel = 0; channel < 3; channel += 1) {
        const delta = Math.abs(frame.data[index + channel] - ownerStartFrame.data[index + channel]);
        pixelDelta = Math.max(pixelDelta, delta);
        maxChannelDelta = Math.max(maxChannelDelta, delta);
      }
      if (pixelDelta > 1) changedPixels += 1;
    }
    const screenshot = path.join(evidence, `brass-${blend}-${String(value).replace(".", "-")}.png`);
    await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });
    assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline);
    results.push({ blend, oxideCoverage: value, meanRgb: frame.meanRgb, changedPreviewPixelsVsFirst: changedPixels, maxChannelDeltaVsFirst: maxChannelDelta, screenshot });
  }
  assert.deepEqual(errors, [], `browser/shader errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({
    status: "PASS",
    finish: "WINC-ANTIQUE-BRASS",
    reference: "A&H Brushed Antique Brass online digital comparator; not a WINC physical sample",
    fixed: {
      ownerConductorF0: baseline.conductorF0, geometry: "30 mm disc", renderer: "shared G1",
      lighting: "Neutral finish-match studio", exposure: 0.92, camera: "fixed default oblique",
      allOtherRecipeValues: "owner starting recipe",
    },
    results,
    browserAndShaderErrors: errors.length,
    profileSaved: false,
  }, null, 2));
} finally {
  await browser.close();
}
