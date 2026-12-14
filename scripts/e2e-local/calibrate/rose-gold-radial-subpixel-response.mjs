import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_RADIAL_RESPONSE_EVIDENCE_DIR;
const label = process.env.G1_RADIAL_RESPONSE_LABEL;
const mode = process.env.G1_RADIAL_RESPONSE_MODE ?? "radial";
const capturePrefix = `rose-gold-${mode}`;
assert.ok(evidence && ["before", "after"].includes(label), "set the evidence directory and before/after label");
assert.ok(["radial", "linear"].includes(mode), "mode must be radial or linear");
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
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ROSE-GOLD"]').click();
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  await page.locator("summary").filter({ hasText: "Surface brushing" }).click();
  const brushMode = page.getByLabel("Brush mode", { exact: true });
  await brushMode.selectOption(mode);
  const view = page.locator('[data-testid="coupon-B"]');
  const canvas = view.locator("canvas");
  await canvas.waitFor();
  const waitFrame = () => page.waitForFunction(() => {
    const element = document.querySelector('[data-testid="coupon-B"]');
    return !!element?.querySelector("canvas") && element.querySelector("canvas")?.dataset.calibrationFrame === element.dataset.calibrationState;
  });
  await waitFrame();
  const state = JSON.parse(await view.getAttribute("data-calibration-state"));
  assert.equal(state.renderer, "shared");
  assert.equal(state.shape, "disc");
  assert.equal(state.environmentStrength, 1);
  assert.equal(state.exposure, 0.92);
  assert.equal(state.recipe.brushMode, mode);
  assert.equal(state.recipe.tone, 0);
  assert.deepEqual(state.recipe.conductorF0, [0.9684999999999999, 0.6812, 0.4798]);
  assert.equal(state.recipe.roughness, 0.16);
  assert.equal(state.recipe.anisotropy, 0.1);
  assert.equal(state.recipe.groovePitch, 0.08);
  assert.equal(state.recipe.grooveDepth, 0.005000000000000001);
  assert.equal(state.recipe.grainStrength, 0);
  assert.equal(state.recipe.microRoughness, 0);
  await page.getByTestId("load-curated-reference").click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0;
  });
  await waitFrame();
  await page.screenshot({ path: path.join(evidence, `${capturePrefix}-${label}-1440x900.png`) });
  await canvas.screenshot({ path: path.join(evidence, `${capturePrefix}-${label}-disc.png`) });
  await page.getByRole("button", { name: "Macro 8×", exact: true }).click();
  await page.getByRole("button", { name: "Exit Macro", exact: true }).waitFor();
  const canvasBox = await canvas.boundingBox();
  assert.ok(canvasBox);
  const startX = canvasBox.x + canvasBox.width / 2;
  const startY = canvasBox.y + canvasBox.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(startX + 100, startY, { steps: 12 });
  await page.mouse.up({ button: "right" });
  await waitFrame();
  const macroPose = JSON.parse(await view.getAttribute("data-calibration-state")).pose;
  const macroTargetRadiusMm = Math.hypot(macroPose.target[0], macroPose.target[1]);
  assert.ok(macroTargetRadiusMm > 5 && macroTargetRadiusMm < 14.5, `macro detail must stay on the disc face; target radius ${macroTargetRadiusMm} mm`);
  await canvas.screenshot({ path: path.join(evidence, `${capturePrefix}-${label}-macro-8x.png`) });
  await page.getByRole("button", { name: "Exit Macro", exact: true }).click();
  await page.waitForFunction(expected => {
    const current = JSON.parse(document.querySelector('[data-testid="coupon-B"]')?.dataset.calibrationState ?? "{}");
    return JSON.stringify(current.pose) === JSON.stringify(expected);
  }, state.pose);
  await waitFrame();
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ label, renderer: state.renderer, shape: state.shape, sizeMm: state.sizeMm, lighting: state.lighting,
    environmentStrength: state.environmentStrength, exposure: state.exposure, pose: state.pose, recipe: state.recipe,
    reference: "Ma Salle de Bain selected digital appearance comparator", macroZoom: 8, macroTargetRadiusMm, cameraRestored: true, browserShaderErrors: errors }, null, 2));
} finally {
  await browser.close();
}
