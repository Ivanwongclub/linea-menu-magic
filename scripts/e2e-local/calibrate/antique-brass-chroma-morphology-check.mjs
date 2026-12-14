import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR;
if (!evidence) throw new Error("Set G1_EVIDENCE_DIR to the screenshot output directory");
await mkdir(evidence, { recursive: true });

const imageUrl = "https://images.squarespace-cdn.com/content/v1/5d8f2a13b91206616daabed1/8b06111d-66ce-49e8-9ea8-f4c0030c54ef/MottledBrass_WebsiteFinishes_2026_01.jpg";
const sourceUrl = "https://chromasparks.com/agedbrass-dark";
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
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    const app = url.origin === new URL(base).origin;
    const publicImage = route.request().resourceType() === "image" && url.protocol === "https:";
    const citedPage = url.href === sourceUrl;
    return app || publicImage || citedPage ? route.continue() : route.abort();
  });

  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor({ timeout: 60_000 });
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-BRASS"]').click();

  const alternate = page.getByTestId("alternate-reference-option").filter({ hasText: "Chroma Sparks" });
  await alternate.getByRole("button", { name: "Load alternate image" }).click();
  await page.waitForFunction(expectedUrl => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth === 1500 && image.naturalHeight === 1500 && image.src === expectedUrl;
  }, imageUrl, { timeout: 20_000 });
  assert.equal(await page.getByRole("link", { name: "Open cited source page" }).getAttribute("href"), sourceUrl);

  await page.getByRole("button", { name: /^(Save|Overwrite) A baseline$/ }).click();
  await page.getByRole("button", { name: "Simple", exact: true }).click();
  await page.getByLabel("Oxidation look", { exact: true }).selectOption("mediumMottling");
  await page.waitForFunction(() => ["A", "B"].every(side => {
    const view = document.querySelector(`[data-testid="coupon-${side}"]`);
    const canvas = view?.querySelector("canvas");
    return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState;
  }));

  const recipeState = await Promise.all(["A", "B"].map(async side =>
    JSON.parse(await page.locator(`[data-testid="coupon-${side}"]`).getAttribute("data-calibration-state"))));
  assert.equal(recipeState[0].recipe.oxideCoverage, recipeState[1].recipe.oxideCoverage, "A/B keeps owner oxidation coverage");
  assert.deepEqual(recipeState[0].recipe.conductorF0, recipeState[1].recipe.conductorF0, "A/B keeps conductor F0");
  assert.equal(recipeState[0].recipe.roughness, recipeState[1].recipe.roughness, "A/B keeps metal roughness");
  assert.equal(recipeState[1].recipe.patinaMorphology, 0.5, "candidate uses the renderer-bound generic morphology control");
  assert.equal(recipeState[1].recipe.patinaMorphologyScale, 0.375, "candidate uses the existing physical frequency setting");
  const changedRecipeKeys = Object.keys(recipeState[0].recipe).filter(key =>
    JSON.stringify(recipeState[0].recipe[key]) !== JSON.stringify(recipeState[1].recipe[key]));

  const discChangedPixels = await page.evaluate(() => {
    const read = side => {
      const canvas = document.querySelector(`[data-testid="coupon-${side}"] canvas`);
      const scratch = document.createElement("canvas");
      scratch.width = canvas.width;
      scratch.height = canvas.height;
      const context = scratch.getContext("2d", { willReadFrequently: true });
      context.drawImage(canvas, 0, 0);
      return context.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const a = read("A");
    const b = read("B");
    let changed = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 6) changed += 1;
    }
    return changed;
  });
  assert.ok(discChangedPixels > 1000, `candidate must have a visible renderer effect; got ${discChangedPixels}`);
  await page.screenshot({ path: path.join(evidence, "antique-brass-chroma-morphology-disc-1440x900.png"), fullPage: true });
  await page.locator('[data-testid="coupon-A"]').screenshot({ path: path.join(evidence, "antique-brass-chroma-morphology-owner-disc.png") });
  await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, "antique-brass-chroma-morphology-candidate-disc.png") });
  await page.locator('[data-testid="calibration-reference-pane"]').screenshot({ path: path.join(evidence, "antique-brass-chroma-reference.png") });

  await page.getByRole("button", { name: "Exit A/B" }).click();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("sphere");
  await page.getByRole("button", { name: "Compare A/B" }).click();
  await page.waitForFunction(() => ["A", "B"].every(side => {
    const view = document.querySelector(`[data-testid="coupon-${side}"]`);
    const canvas = view?.querySelector("canvas");
    return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState;
  }));
  const sphere = await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state");
  assert.equal(JSON.parse(sphere).mapping, "volume", "sphere uses the existing product-local mapping");
  await page.screenshot({ path: path.join(evidence, "antique-brass-chroma-morphology-sphere-1440x900.png"), fullPage: true });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({
    status: "PASS",
    reference: { sourceUrl, imageWidth: 1500, imageHeight: 1500 },
    comparison: "owner-start A versus unsaved generic Medium mottling B",
    fixed: ["F0", "owner Age coverage", "metal roughness", "lighting", "exposure", "camera"],
    changedRecipeKeys,
    discChangedPixels,
    sphereMapping: JSON.parse(sphere).mapping,
    profileSaved: false,
    browserErrors: errors,
    evidence,
  }, null, 2));
} finally {
  await browser.close();
}
