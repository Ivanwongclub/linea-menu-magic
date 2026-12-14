import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.WINC_EVIDENCE_DIR;
if (!evidence) throw new Error("Set WINC_EVIDENCE_DIR to the screenshot output directory");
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
    return url.origin === new URL(base).origin || url.hostname === "en.cisal.it" ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-BRUSHED-NICKEL"]').click();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0 && new URL(image.currentSrc).hostname === "en.cisal.it";
  }, null, { timeout: 25000 });
  const reference = await page.locator('[data-testid="calibration-reference-pane"] img').evaluate(image => ({
    src: image.currentSrc, width: image.naturalWidth, height: image.naturalHeight,
  }));
  assert.match(reference.src, /cisal\.it\/source_data/);

  await page.getByRole("button", { name: "Compare A/B" }).click();
  assert.equal(await page.getByLabel("View A", { exact: true }).inputValue(), "shared");
  assert.equal(await page.getByLabel("View B", { exact: true }).inputValue(), "shared");
  await page.getByRole("button", { name: "Reset recipe" }).click();
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const ownerState = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state"));
  assert.equal(ownerState.recipe.baseColour, "#FFFFFF");
  assert.equal(ownerState.recipe.tone, 0);

  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const setNumber = async (label, value) => {
    const input = page.getByLabel(label, { exact: true });
    await input.fill(String(value));
    await input.press("Enter");
  };
  const tint = page.getByLabel("Reflectance tint", { exact: true });
  await tint.fill("#A0A8B0");
  await tint.press("Enter");
  await setNumber("Tone", -0.4);
  await page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Microtexture" }) }).locator("summary").click();
  await setNumber("Micro-roughness variation", 0.05);
  await page.getByLabel("Oxidation blend", { exact: true }).selectOption("linearBlend");

  await page.waitForFunction(() => ["A", "B"].every(side => {
    const view = document.querySelector(`[data-testid="coupon-${side}"]`);
    const canvas = view?.querySelector("canvas");
    return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState;
  }));
  const [a, b] = await Promise.all(["A", "B"].map(async side => JSON.parse(await page.locator(`[data-testid="coupon-${side}"]`).getAttribute("data-calibration-state"))));
  assert.deepEqual(a.recipe.conductorF0, [0.66, 0.609, 0.526]);
  assert.deepEqual(b.recipe.conductorF0, a.recipe.conductorF0);
  assert.deepEqual([b.recipe.baseColour, b.recipe.tone, b.recipe.roughness, b.recipe.anisotropy, b.recipe.brushMode, b.recipe.brushAngle, b.recipe.microRoughness], ["#A0A8B0", -0.4, 0.32, 0.75, "linear", 180, 0.05]);
  assert.equal(b.recipe.patinaMode, "linearBlend");
  assert.equal(b.mapping, "radial");

  const changedPixels = await page.evaluate(() => {
    const read = side => {
      const canvas = document.querySelector(`[data-testid="coupon-${side}"] canvas`);
      const scratch = document.createElement("canvas");
      scratch.width = canvas.width; scratch.height = canvas.height;
      const context = scratch.getContext("2d", { willReadFrequently: true });
      context.drawImage(canvas, 0, 0);
      return context.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const first = read("A"), second = read("B");
    let count = 0;
    for (let i = 0; i < first.length; i += 4) {
      if (Math.abs(first[i] - second[i]) + Math.abs(first[i + 1] - second[i + 1]) + Math.abs(first[i + 2] - second[i + 2]) > 6) count++;
    }
    return count;
  });
  assert.ok(changedPixels > 1000, `candidate should have a visible shared-renderer effect; got ${changedPixels}`);
  await page.screenshot({ path: path.join(evidence, "brushed-nickel-cisal-candidate-ab-1440x900.png") });
  await page.locator('[data-testid="coupon-A"]').screenshot({ path: path.join(evidence, "brushed-nickel-cisal-owner-start.png") });
  await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, "brushed-nickel-cisal-current-profile-candidate.png") });
  await page.locator('[data-testid="calibration-reference-pane"]').screenshot({ path: path.join(evidence, "brushed-nickel-cisal-primary-reference.png") });
  assert.deepEqual(errors, [], `browser/shader errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({
    status: "PASS",
    finish: "WINC-BRUSHED-NICKEL",
    primaryReference: reference,
    renderer: "Three.js r162 / Chromium SwiftShader shared G1 renderer",
    conditions: { geometry: "30 mm radial disc", lighting: "Neutral finish-match studio", environment: 1, exposure: 0.92, camera: "same synchronized default camera" },
    candidate: { tone: b.recipe.tone, tint: b.recipe.baseColour, roughness: b.recipe.roughness, anisotropy: b.recipe.anisotropy, brushing: b.recipe.brushMode, brushAngle: b.recipe.brushAngle, microRoughness: b.recipe.microRoughness, oxideBlend: b.recipe.patinaMode, conductorF0: b.recipe.conductorF0 },
    ownerRecipeRestoredBeforeCandidate: true,
    changedPixels,
    browserAndShaderErrors: errors.length,
    localStorageIsolatedToEphemeralContext: true,
    evidence,
    qualification: "Renderer binding verified. Visual acceptance must be assessed against the Cisal product image; its object shape and lighting do not isolate flat-disc reflectance. No WINC physical-sample claim.",
  }, null, 2));
} finally {
  await browser.close();
}
