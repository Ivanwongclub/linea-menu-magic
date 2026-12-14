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
  page.on("console", message => { if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text()); });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString(),
  })));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin || url.hostname === "cdn1.masalledebain.com" ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Lighting", { exact: true }).selectOption("inspection");
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ROSE-GOLD"]').click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0;
  });
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  const baselinePose = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).pose;
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const brushGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Surface brushing" }) });
  await brushGroup.evaluate(element => { element.open = true; });
  const textureGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Microtexture" }) });
  await textureGroup.evaluate(element => { element.open = true; });
  await page.getByLabel("Brush mode", { exact: true }).selectOption("radial");
  for (const [label, value] of [["Groove pitch (mm)", 0.08], ["Groove depth, peak-to-valley (mm)", 0.005]]) {
    const input = page.getByRole("spinbutton", { name: label, exact: true });
    await input.fill(String(value)); await input.blur();
  }
  const colourGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Colour and reflection" }) });
  await colourGroup.evaluate(element => { element.open = true; });
  const waitFrame = () => page.waitForFunction(() => {
    const root = document.querySelector('[data-testid="coupon-B"]');
    return !!root?.querySelector("canvas") && root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState;
  });
  const readFrame = () => page.locator('[data-testid="coupon-B"] canvas').evaluate(canvas => {
    const sample = document.createElement("canvas"); sample.width = canvas.width; sample.height = canvas.height;
    const context = sample.getContext("2d", { willReadFrequently: true }); context.drawImage(canvas, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const l = []; for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] > 45) l.push(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
    l.sort((a, b) => a - b);
    return { width: canvas.width, height: canvas.height, medianLuminance: Number(l[Math.floor(l.length / 2)].toFixed(2)), p90Luminance: Number(l[Math.floor(l.length * 0.9)].toFixed(2)) };
  });
  const results = [];
  for (const microRoughness of [0, 0.15, 0.3, 0.5]) {
    const input = page.getByRole("spinbutton", { name: "Micro-roughness variation", exact: true });
    await input.fill(String(microRoughness)); await input.blur(); await waitFrame();
    const recipe = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe;
    assert.equal(recipe.brushMode, "radial"); assert.equal(recipe.microRoughness, microRoughness);
    assert.equal(recipe.groovePitch, 0.08); assert.equal(recipe.grooveDepth, 0.005);
    const normal = path.join(evidence, `rose-gold-radial-micro-roughness-${microRoughness}-normal-1440x900.png`);
    await page.screenshot({ path: normal, fullPage: true });
    const normalStats = await readFrame();
    await page.getByRole("button", { name: "Macro 8×" }).click();
    await page.getByRole("button", { name: "Exit Macro", exact: true }).waitFor(); await waitFrame();
    const macro = path.join(evidence, `rose-gold-radial-micro-roughness-${microRoughness}-macro8x-1440x900.png`);
    await page.screenshot({ path: macro, fullPage: true });
    const macroStats = await readFrame();
    await page.getByRole("button", { name: "Exit Macro", exact: true }).click();
    await page.waitForFunction(expected => JSON.stringify(JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).pose) === JSON.stringify(expected), baselinePose);
    assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline);
    results.push({ microRoughness, normalStats, macroStats, normal, macro, cameraRestored: true, baselinePreserved: true });
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: "PASS", finish: "Rose Gold", reference: "Ma Salle de Bain online digital appearance target", geometry: "30 mm radial disc", lighting: "Directional inspection", exposure: 0.92, brushMode: "radial", anisotropy: 0.1, groovePitchMm: 0.08, grooveDepthMmPeakToValley: 0.005, results, browserErrors: errors }, null, 2));
} finally { await browser.close(); }
