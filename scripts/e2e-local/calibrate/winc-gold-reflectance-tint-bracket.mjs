import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.WINC_EVIDENCE_DIR;
if (!evidence) throw new Error("Set WINC_EVIDENCE_DIR to the evidence output directory");
await mkdir(evidence, { recursive: true });
const referenceImage = "https://www.atomicpvd.com.au/cdn/shop/files/46-_4Gold.jpg?v=1695591014";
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
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-SHINY-LIGHT-GOLD"]').click();
  await page.waitForFunction(expected => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0 && image.currentSrc === expected;
  }, referenceImage);
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const tone = page.getByRole("spinbutton", { name: "Tone", exact: true });
  await tone.fill("-0.35"); await tone.blur();
  const microGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Microtexture" }) });
  await microGroup.locator("summary").click();
  const micro = page.getByRole("spinbutton", { name: "Micro-roughness variation", exact: true });
  await micro.fill("0.08"); await micro.blur();
  const tint = page.getByRole("textbox", { name: "Reflectance tint", exact: true });
  const results = [];
  for (const value of ["#FFFFFF", "#F8F8F2", "#F4F5E8", "#EDF0DD"]) {
    await tint.fill(value); await tint.blur();
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try {
        const recipe = JSON.parse(root.dataset.calibrationState).recipe;
        return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState
          && recipe.tone === -0.35 && recipe.microRoughness === 0.08 && recipe.baseColour.toUpperCase() === expected;
      } catch { return false; }
    }, value);
    const recipe = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe;
    const capture = path.join(evidence, `gold-tone-minus-035-micro-008-tint-${value.slice(1).toLowerCase()}-1440x900.png`);
    await page.screenshot({ path: capture, fullPage: true, animations: "disabled" });
    const color = await page.locator('[data-testid="coupon-B"] canvas').evaluate(canvas => {
      const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      context.canvas.width = canvas.width; context.canvas.height = canvas.height; context.drawImage(canvas, 0, 0);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      const channels = [0, 0, 0]; let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = data.slice(i, i + 3);
        if (Math.abs(r - 36) + Math.abs(g - 36) + Math.abs(b - 38) < 12) continue;
        channels[0] += r; channels[1] += g; channels[2] += b; count += 1;
      }
      return { meanRgb: channels.map(channel => Number((channel / count).toFixed(2))), pixelCount: count };
    });
    assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline);
    results.push({ tint: recipe.baseColour, meanRgb: color.meanRgb, pixelCount: color.pixelCount, screenshot: capture, baselinePreserved: true });
  }
  assert.deepEqual(errors, [], `browser/shader errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({
    status: "PASS", finish: "WINC-SHINY-LIGHT-GOLD", reference: "Atomic PVD online digital appearance target",
    fixed: { geometry: "30 mm radial disc", lighting: "Neutral finish-match studio", exposure: 0.92, tone: -0.35, microRoughness: 0.08, conductorF0: baseline.conductorF0 },
    variable: "Lab reflectance tint only", results, browserAndShaderErrors: errors.length, profileSaved: false,
  }, null, 2));
} finally {
  await browser.close();
}
