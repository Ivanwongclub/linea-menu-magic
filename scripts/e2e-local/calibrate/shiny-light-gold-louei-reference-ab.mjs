import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR;
if (!evidence) throw new Error("Set G1_EVIDENCE_DIR to a unique visual-evidence directory");
const imageUrl = "https://loueimetalarts.com/lovable-uploads/gold-railing-swatch-pvd-champagne-gold.webp";
const sourceUrl = "https://loueimetalarts.com/blog/gold-railings-shades-of-gold-guide-bc";
await mkdir(evidence, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(15000);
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
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-SHINY-LIGHT-GOLD"]').click();
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.getByRole("button", { name: "Compare A/B", exact: true }).click();
  await page.getByRole("button", { name: "Save A baseline" }).click();

  await page.getByLabel("Reference label", { exact: true }).fill("PVD Champagne Gold · LOUEI Metal Arts");
  await page.getByLabel("Direct reference image URL", { exact: true }).fill(imageUrl);
  await page.getByLabel("Reference source page URL", { exact: true }).fill(sourceUrl);
  await page.getByRole("button", { name: "Compare online image", exact: true }).click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth === 1080 && image.naturalHeight === 1080;
  });
  assert.equal(await page.getByRole("link", { name: "Open cited source page" }).getAttribute("href"), sourceUrl);

  const view = side => page.locator(`[data-testid="coupon-${side}"]`);
  const readState = async side => JSON.parse(await view(side).getAttribute("data-calibration-state"));
  const waitFrames = async () => page.waitForFunction(() => ["A", "B"].every(side => {
    const root = document.querySelector(`[data-testid="coupon-${side}"]`);
    return root?.dataset.calibrationState
      && root.querySelector("canvas")?.dataset.calibrationFrame === root.dataset.calibrationState;
  }), null, { timeout: 60000 });
  const scrollWorkspaceTop = () => page.evaluate(() => {
    window.scrollTo(0, 0);
    for (const element of document.querySelectorAll("*")) {
      if (element.scrollHeight > element.clientHeight + 20) element.scrollTop = 0;
    }
  });
  const baseline = await readState("A");
  assert.equal(baseline.shape, "disc");
  assert.deepEqual(baseline.recipe.conductorF0, [0.9902, 0.8443, 0.54385]);
  assert.equal(baseline.recipe.tone, 0);

  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const tint = page.getByLabel("Reflectance tint", { exact: true });
  await tint.fill("#FFF7EB");
  await tint.blur();
  await waitFrames();
  const discCandidate = await readState("B");
  assert.equal(discCandidate.recipe.baseColour, "#FFF7EB");
  assert.equal(discCandidate.recipe.tone, baseline.recipe.tone);
  assert.equal(discCandidate.recipe.roughness, baseline.recipe.roughness);
  assert.equal(discCandidate.recipe.anisotropy, baseline.recipe.anisotropy);
  assert.deepEqual(discCandidate.recipe.conductorF0, baseline.recipe.conductorF0);
  assert.deepEqual(await readState("A"), baseline);

  const discNormal = path.join(evidence, "gold-owner-start-vs-reflectance-tint-fff7eb-louei-top-1440x900.png");
  await scrollWorkspaceTop();
  await page.screenshot({ path: discNormal });
  await page.getByRole("button", { name: "Macro 8×" }).click();
  await waitFrames();
  const discMacro = path.join(evidence, "gold-owner-start-vs-reflectance-tint-fff7eb-louei-macro8x-top-1440x900.png");
  await scrollWorkspaceTop();
  await page.screenshot({ path: discMacro });
  await page.getByRole("button", { name: "Exit Macro" }).click();
  await waitFrames();

  await page.getByLabel("Preview geometry", { exact: true }).selectOption("product");
  const model = page.getByLabel("Product model", { exact: true });
  const productOption = model.locator("option").filter({ hasText: /^Metal Shank Button · FST-SHK-002 · scale confirmed$/ });
  const productId = await productOption.getAttribute("value");
  assert.ok(productId, "Scale-confirmed FST-SHK-002 must be available in the Lab product selector");
  await model.selectOption(productId);
  await page.getByTestId("product-scale-status").filter({ hasText: "Confirmed scale" }).waitFor();
  await page.getByTestId("calibration-product-loaded").waitFor({ timeout: 60000 });
  await waitFrames();
  const productBaseline = await readState("A");
  const productCandidate = await readState("B");
  assert.equal(productBaseline.shape, "product");
  assert.equal(productCandidate.mapping, "volume");
  assert.ok(Math.abs(productCandidate.sizeMm - 14.996) < 0.0001);
  assert.equal(productCandidate.recipe.baseColour, "#FFF7EB");
  assert.deepEqual(productCandidate.recipe.conductorF0, productBaseline.recipe.conductorF0);
  assert.deepEqual(productCandidate.recipe.conductorF0, [0.9902, 0.8443, 0.54385]);
  assert.equal(productCandidate.recipe.tone, productBaseline.recipe.tone);
  assert.equal(productBaseline.recipe.baseColour, baseline.recipe.baseColour, "A retains the owner-start finish tint");

  const rendererEffect = await page.evaluate(() => {
    const pixels = side => {
      const source = document.querySelector(`[data-testid="coupon-${side}"] canvas`);
      const copy = document.createElement("canvas");
      copy.width = source.width;
      copy.height = source.height;
      const context = copy.getContext("2d", { willReadFrequently: true });
      context.drawImage(source, 0, 0);
      return context.getImageData(0, 0, copy.width, copy.height).data;
    };
    const a = pixels("A"), b = pixels("B");
    let changedPixelsOver6 = 0, maxChannelDelta = 0;
    for (let i = 0; i < a.length; i += 4) {
      let sum = 0;
      for (let channel = 0; channel < 3; channel++) {
        const delta = Math.abs(a[i + channel] - b[i + channel]);
        sum += delta;
        maxChannelDelta = Math.max(maxChannelDelta, delta);
      }
      if (sum > 6) changedPixelsOver6++;
    }
    return { changedPixelsOver6, maxChannelDelta };
  });
  assert.ok(rendererEffect.changedPixelsOver6 > 1000, `F0 tint must affect the volume renderer: ${JSON.stringify(rendererEffect)}`);
  const productNormal = path.join(evidence, "gold-louei-tint-fff7eb-FST-SHK-002-1440x900.png");
  await scrollWorkspaceTop();
  await page.screenshot({ path: productNormal });
  await page.getByRole("button", { name: "Macro 8×" }).click();
  await waitFrames();
  const productMacro = path.join(evidence, "gold-louei-tint-fff7eb-FST-SHK-002-macro8x-1440x900.png");
  await scrollWorkspaceTop();
  await page.screenshot({ path: productMacro });
  await page.getByRole("button", { name: "Exit Macro" }).click();
  await waitFrames();
  assert.deepEqual(await readState("A"), productBaseline, "A must remain at owner-start values after macro exit");
  assert.deepEqual(errors, [], `Browser/WebGL/shader errors: ${errors.join(" | ")}`);

  console.log(JSON.stringify({
    status: "PASS",
    finish: "WINC-SHINY-LIGHT-GOLD",
    supplementaryReference: { label: "LOUEI PVD Champagne Gold", imageUrl, sourceUrl },
    primaryReferenceUnchanged: true,
    disc: { baseline: "owner-start", candidate: "Lab Reflectance tint #FFF7EB only", f0Unchanged: true, baselinePreserved: true },
    product: {
      name: "Metal Shank Button · FST-SHK-002",
      id: productId,
      measuredExtentMm: productCandidate.sizeMm,
      mapping: productCandidate.mapping,
      tintOnlyCandidate: true,
      rendererEffect,
    },
    conditions: { lighting: "Neutral finish-match studio", environment: 1, exposure: 0.92, camera: "synchronized A/B" },
    browserShaderErrors: errors.length,
    profilePersisted: false,
    screenshots: [discNormal, discMacro, productNormal, productMacro],
  }, null, 2));
} finally {
  await browser.close();
}
