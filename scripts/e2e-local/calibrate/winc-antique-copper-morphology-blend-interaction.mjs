import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.WINC_EVIDENCE_DIR;
if (!evidence) throw new Error("Set WINC_EVIDENCE_DIR to the evidence output directory");
const referenceImage = "https://metaloffcuts.co.uk/wp-content/uploads/2025/03/Antique-Copper-1.png";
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
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').waitFor();
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  await page.getByTestId("load-curated-reference").click();
  await page.waitForFunction(expected => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth === 1024 && image.currentSrc === expected;
  }, referenceImage);
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const oxidationGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });
  await oxidationGroup.locator("summary").click();
  const setNumber = async (label, value) => {
    const input = page.getByRole("spinbutton", { name: label, exact: true });
    await input.fill(String(value)); await input.blur();
  };
  const setColour = async (label, value) => {
    const input = page.getByLabel(label, { exact: true });
    await input.fill(value); await input.press("Enter");
  };
  await setNumber("Tone", -0.75);
  await setColour("Reflectance tint", "#9A9088");
  await setColour("Oxide colour", "#6B432B");
  const coverage = page.getByRole("spinbutton", { name: "Oxidation coverage", exact: true });
  const blend = page.getByRole("spinbutton", { name: "Oxide material blend strength", exact: true });
  const detail = page.getByRole("spinbutton", { name: "Oxidation detail", exact: true });
  const morphology = page.getByRole("spinbutton", { name: "Oxidation morphology", exact: true });
  const mode = page.getByLabel("Oxidation blend", { exact: true });
  const canvas = page.locator('[data-testid="coupon-B"] canvas');
  const candidates = [
    { mode: "softCoverage", coverage: 0.65 },
    { mode: "softCoverage", coverage: 0.85 },
    { mode: "linearBlend", coverage: 0.65 },
    { mode: "linearBlend", coverage: 0.85 },
  ];
  const results = [];
  for (const candidate of candidates) {
    await mode.selectOption(candidate.mode);
    await coverage.fill(String(candidate.coverage)); await coverage.blur();
    if (candidate.mode === "softCoverage") {
      await blend.waitFor({ state: "visible", timeout: 5000 });
      await blend.fill("0.60"); await blend.blur();
    }
    await detail.fill("0.5"); await detail.blur();
    await morphology.fill("0.5"); await morphology.blur();
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try {
        const recipe = JSON.parse(root.dataset.calibrationState).recipe;
        return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState
          && recipe.patinaMode === expected.mode && recipe.oxideCoverage === expected.coverage
          && recipe.patinaMaterialBlend === 0.6 && recipe.patinaDetail === 0.5 && recipe.patinaMorphology === 0.5;
      } catch { return false; }
    }, candidate);
    const metrics = await canvas.evaluate(source => {
      const sample = document.createElement("canvas"); sample.width = source.width; sample.height = source.height;
      const context = sample.getContext("2d", { willReadFrequently: true }); context.drawImage(source, 0, 0);
      const { data } = context.getImageData(0, 0, source.width, source.height);
      const radius = Math.min(source.width, source.height) * 0.3, cx = source.width / 2, cy = source.height / 2;
      const rgb = [0, 0, 0], luminance = []; let count = 0;
      for (let y = 0; y < source.height; y++) for (let x = 0; x < source.width; x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 > radius ** 2) continue;
        const i = (y * source.width + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
        if (Math.abs(r - 36) + Math.abs(g - 36) + Math.abs(b - 38) < 12) continue;
        rgb[0] += r; rgb[1] += g; rgb[2] += b; luminance.push(0.2126 * r + 0.7152 * g + 0.0722 * b); count++;
      }
      const mean = rgb.map(value => value / count);
      const variance = luminance.reduce((sum, value) => sum + (value - (0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2])) ** 2, 0) / count;
      return { meanRgb: mean.map(value => Number(value.toFixed(2))), luminanceStdDev: Number(Math.sqrt(variance).toFixed(2)), samplePixels: count };
    });
    const screenshot = path.join(evidence, `copper-${candidate.mode}-coverage-${candidate.coverage}-blend-0p60-detail-0p50-morph-0p50-1440x900.png`);
    await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });
    assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline);
    results.push({ ...candidate, materialBlend: 0.6, detail: 0.5, morphology: 0.5, metrics, screenshot, baselinePreserved: true });
  }
  assert.deepEqual(errors, [], `browser/shader errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({
    status: "PASS", finish: "WINC-ANTIQUE-COPPER", reference: "owner-selected Metal Offcuts online digital appearance target",
    fixed: { geometry: "30 mm radial disc", lighting: "Neutral finish-match studio", exposure: 0.92, tone: -0.75, reflectanceTint: "#9A9088", oxideColour: "#6B432B", spread: 0.3, boundarySoftness: 0.3, detail: 0.5, morphology: 0.5, morphologyScale: 1, conductorF0: baseline.conductorF0 },
    results, browserAndShaderErrors: errors.length, viewAOwnerRecipePreserved: true, profileSaved: false,
  }, null, 2));
} finally {
  await browser.close();
}
