import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.WINC_EVIDENCE_DIR;
if (!evidence) throw new Error("Set WINC_EVIDENCE_DIR to the evidence output directory");
await mkdir(evidence, { recursive: true });
const referenceImage = "https://images.squarespace-cdn.com/content/v1/646257fa7d445237e0d45f93/95979b14-3f16-463d-85a9-7d540a09ade8/Bright%2BNickel_Fiona%2BMcDonald.jpg";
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
    return url.origin === new URL(base).origin || url.hostname === "images.squarespace-cdn.com" ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-BRIGHT-NICKEL"]').waitFor();
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-BRIGHT-NICKEL"]').click();
  await page.waitForFunction(expected => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth === 2500 && image.currentSrc === expected;
  }, referenceImage);
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  for (const [label, value] of [["Tone", 0.35], ["Roughness", 0.20]]) {
    const input = page.getByRole("spinbutton", { name: label, exact: true });
    await input.fill(String(value)); await input.blur();
  }
  const anisotropy = page.getByRole("spinbutton", { name: "Anisotropy", exact: true });
  const results = [];
  for (const geometry of ["disc", "plate"]) {
    await page.getByLabel("Preview geometry", { exact: true }).selectOption(geometry);
    for (const value of [0.18, 0.19, 0.20]) {
    await anisotropy.fill(String(value)); await anisotropy.blur();
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try {
        const recipe = JSON.parse(root.dataset.calibrationState).recipe;
        return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState
          && recipe.tone === 0.35 && recipe.roughness === 0.2 && recipe.anisotropy === expected;
      } catch { return false; }
    }, value);
    const canvas = page.locator('[data-testid="coupon-B"] canvas');
    const metrics = await canvas.evaluate(source => {
      const sample = document.createElement("canvas"); sample.width = source.width; sample.height = source.height;
      const context = sample.getContext("2d", { willReadFrequently: true }); context.drawImage(source, 0, 0);
      const { data } = context.getImageData(0, 0, source.width, source.height);
      const luminance = [], rgb = [0, 0, 0]; let count = 0, nearWhite = 0;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = data.slice(i, i + 3);
        if (Math.abs(r - 36) + Math.abs(g - 36) + Math.abs(b - 38) < 12) continue;
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        luminance.push(l); rgb[0] += r; rgb[1] += g; rgb[2] += b; count++;
        if (l >= 245) nearWhite++;
      }
      luminance.sort((a, b) => a - b);
      return {
        meanRgb: rgb.map(value => Number((value / count).toFixed(2))),
        p90Luminance: Number(luminance[Math.floor(luminance.length * 0.9)].toFixed(2)),
        nearWhitePercent: Number((nearWhite / count * 100).toFixed(3)), pixelCount: count,
      };
    });
    const capture = path.join(evidence, `bright-nickel-${geometry}-tone-035-rough-020-aniso-${String(value).replace(".", "p")}-1440x900.png`);
    await page.screenshot({ path: capture, fullPage: true, animations: "disabled" });
    const candidate = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe;
    assert.deepEqual([candidate.tone, candidate.roughness, candidate.anisotropy], [0.35, 0.2, value]);
    assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline);
    results.push({ geometry, anisotropy: value, metrics, screenshot: capture, baselinePreserved: true });
    }
  }
  assert.deepEqual(errors, [], `browser/shader errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({
    status: "PASS", finish: "WINC-BRIGHT-NICKEL", reference: "Fiona McDonald online digital appearance target",
    fixed: { geometries: ["30 mm radial disc", "30 × 30 × 3 mm rounded plate"], lighting: "Neutral finish-match studio", exposure: 0.92, tone: 0.35, roughness: 0.20, conductorF0: baseline.conductorF0 },
    variable: "Lab anisotropy only", results, browserAndShaderErrors: errors.length, profileSaved: false,
  }, null, 2));
} finally {
  await browser.close();
}
