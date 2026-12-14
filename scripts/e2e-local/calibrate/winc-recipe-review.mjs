import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.WINC_EVIDENCE_DIR;
const recipes = [
  "WINC-SHINY-LIGHT-GOLD", "WINC-BRIGHT-NICKEL", "WINC-GUNMETAL", "WINC-ROSE-GOLD",
  "WINC-ANTIQUE-BRASS", "WINC-ANTIQUE-COPPER", "WINC-ANTIQUE-SILVER", "WINC-BRUSHED-NICKEL",
  "WINC-MATT-BLACK", "WINC-PEARL-NICKEL",
];
if (evidence) await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text());
  });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all",
    consent: { necessary: true, analytics: false, marketing: false, functional: false },
    savedAt: new Date().toISOString(),
  })));
  await page.route("**/*", route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.addStyleTag({ content: ".fl-views{flex:none!important;height:480px!important}.fl-view{min-height:0!important}.fl-canvas{height:420px!important;min-height:0!important;flex:none!important}" });
  await page.locator('[data-testid="coupon-B"] canvas').waitFor();
  assert.equal(await page.getByTestId("calibration-finish").count(), 10, "Lab must show only the ten WINC recipes");
  await page.getByLabel("Lighting", { exact: true }).selectOption("direction");
  const setNumber = async (label, value) => {
    const input = page.locator(".fl-number").filter({ hasText: label }).locator('input[type="number"]');
    await input.fill(String(value));
    await input.blur();
  };
  await setNumber("Inspection light azimuth", 45);
  await setNumber("Inspection light elevation", 40);
  await setNumber("Inspection light intensity", 350);
  const captures = [];
  const capture = async (id, geometry, suffix = geometry) => {
    await page.getByLabel("Preview geometry", { exact: true }).selectOption(geometry);
    const view = page.locator('[data-testid="coupon-B"]');
    await page.waitForFunction(() => {
      const element = document.querySelector('[data-testid="coupon-B"]');
      const canvas = element?.querySelector("canvas");
      return canvas && canvas.dataset.calibrationFrame === element.dataset.calibrationState;
    });
    const pixels = await view.locator("canvas").evaluate(canvas => {
      const scratch = document.createElement("canvas");
      scratch.width = canvas.width;
      scratch.height = canvas.height;
      const context = scratch.getContext("2d", { willReadFrequently: true });
      context.drawImage(canvas, 0, 0);
      const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
      let visible = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (Math.abs(data[i] - 36) + Math.abs(data[i + 1] - 36) + Math.abs(data[i + 2] - 38) > 8) visible++;
      }
      return { width, height, visiblePixels: visible, rgba: Array.from(data) };
    });
    assert.ok(pixels.visiblePixels > 1000, `${id} ${geometry} should render visible pixels`);
    if (evidence) await view.screenshot({ path: path.join(evidence, `${id}-${suffix}.png`) });
    captures.push({ id, geometry, width: pixels.width, height: pixels.height, visiblePixels: pixels.visiblePixels });
    return pixels.rgba;
  };
  for (const id of recipes) {
    await page.locator(`[data-testid="calibration-finish"][data-code="${id}"]`).click();
    const identity = page.getByTestId("calibration-assignment-identity");
    assert.equal(await identity.getAttribute("data-kind"), "custom", `${id} remains a WINC-owned recipe`);
    assert.equal(await identity.getAttribute("data-cyc-code"), null, `${id} has no active official CYC code`);
    assert.equal(await identity.getAttribute("data-winc-id"), id);
    assert.equal(await page.getByTestId("winc-recipe-values").count(), 1);
    await capture(id, "disc");
    await capture(id, "sphere");
  }

  await page.locator('[data-testid="calibration-finish"][data-code="WINC-PEARL-NICKEL"]').click();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("sphere");
  const yaw = page.locator(".fl-number").filter({ hasText: "Orbit yaw" }).locator('input[type="number"]');
  const angles = [];
  for (const angle of [-120, 0, 120]) {
    await yaw.fill(String(angle));
    await yaw.blur();
    angles.push(await capture("WINC-PEARL-NICKEL", "sphere", `sphere-yaw-${angle}`));
  }
  for (const current of angles.slice(1)) {
    let changedPixels = 0;
    let maxChannelDelta = 0;
    for (let i = 0; i < current.length; i += 4) {
      let delta = 0;
      for (let channel = 0; channel < 3; channel++) delta = Math.max(delta, Math.abs(current[i + channel] - angles[0][i + channel]));
      if (delta > 0) changedPixels++;
      maxChannelDelta = Math.max(maxChannelDelta, delta);
    }
    assert.ok(changedPixels > 1000 && maxChannelDelta > 5, "Pearl Nickel response should change with viewing angle");
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({
    recipes: recipes.length,
    captures,
    pearlViewingAngles: [-120, 0, 120],
    browserErrors: errors,
    evidence: evidence ?? null,
  }, null, 2));
} finally {
  await browser.close();
}
