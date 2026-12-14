import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR;
if (!evidence) throw new Error("Set G1_EVIDENCE_DIR to a unique output directory");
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
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-BRASS"]').click();
  await page.getByTestId("load-curated-reference").click();
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("product");
  const model = page.getByLabel("Product model", { exact: true });
  const product = model.locator("option").filter({ hasText: /^Metal Shank Button · FST-SHK-002 · scale confirmed$/ });
  const productId = await product.getAttribute("value");
  assert.ok(productId, "The confirmed-scale Metal Shank Button is available");
  await model.selectOption(productId);
  await page.getByTestId("product-scale-status").filter({ hasText: "Confirmed scale" }).waitFor();
  await page.getByTestId("calibration-product-loaded").waitFor({ timeout: 60000 });
  await page.getByRole("button", { name: "Compare A/B" }).click();
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const canvasFrame = async side => page.waitForFunction(name => {
    const root = document.querySelector(`[data-testid="coupon-${name}"]`);
    return root?.dataset.calibrationState && root.querySelector("canvas")?.dataset.calibrationFrame === root.dataset.calibrationState;
  }, side, { timeout: 60000 });
  await canvasFrame("A");
  const readState = async side => JSON.parse(await page.locator(`[data-testid="coupon-${side}"]`).getAttribute("data-calibration-state"));
  const owner = await readState("A");
  assert.equal(owner.shape, "product");
  assert.deepEqual(owner.recipe.conductorF0, [0.91, 0.778, 0.423]);
  assert.equal(owner.recipe.oxideCoverage, 0.65);
  const image = await page.locator('[data-testid="calibration-reference-pane"] img').evaluate(node => ({ width: node.naturalWidth, height: node.naturalHeight }));
  assert.deepEqual(image, { width: 400, height: 400 });
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const tint = page.getByLabel("Reflectance tint", { exact: true });
  const tone = page.getByLabel("Tone", { exact: true });
  await tint.fill("#FFF3DF"); await tint.blur();
  await tone.fill("-0.8"); await tone.blur();
  await canvasFrame("B");
  const candidate = await readState("B");
  assert.deepEqual(candidate.recipe.conductorF0, owner.recipe.conductorF0);
  assert.equal(candidate.recipe.oxideCoverage, owner.recipe.oxideCoverage);
  assert.equal(candidate.recipe.tone, -0.8);
  assert.equal(candidate.recipe.baseColour, "#FFF3DF");
  assert.equal(candidate.mapping, "volume");
  assert.equal(candidate.recipe.patinaMask, "uniform", "Volume mapping must use the supported uniform oxidation fallback");
  assert.equal(await page.getByLabel("Oxidation look", { exact: true }).count(), 0, "Unsupported planar edge-aging control stays hidden on a product");
  await assert.deepEqual(await readState("A"), owner, "saved A baseline retains the original finish recipe");
  const effect = await page.evaluate(() => {
    const read = side => {
      const canvas = document.querySelector(`[data-testid="coupon-${side}"] canvas`);
      const buffer = document.createElement("canvas"); buffer.width = canvas.width; buffer.height = canvas.height;
      const ctx = buffer.getContext("2d", { willReadFrequently: true }); ctx.drawImage(canvas, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const a = read("A"), b = read("B"); let changed = 0, max = 0, sum = 0;
    for (let i=0;i<a.length;i+=4) { let pixel=0; for(let c=0;c<3;c++) { const d=Math.abs(a[i+c]-b[i+c]); pixel=Math.max(pixel,d); max=Math.max(max,d); sum+=d; } if(pixel>2) changed++; }
    return { changedPixelsOver2: changed, maxChannelDelta: max, meanAbsoluteChannelDelta: Number((sum/(a.length/4*3)).toFixed(4)) };
  });
  assert.ok(effect.changedPixelsOver2 > 1000 && effect.maxChannelDelta > 5, `Volume-supported tint/tone must affect the actual product render: ${JSON.stringify(effect)}`);
  const screenshot = path.join(evidence, "antique-brass-volume-supported-warm-tone-tint-FST-SHK-002-1440x900.png");
  await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });
  await page.getByRole("button", { name: "Restore A" }).click();
  await canvasFrame("B");
  assert.deepEqual(await readState("B"), owner, "Restoring the saved baseline returns View B to the original recipe");
  await page.getByRole("button", { name: "Clear baseline" }).click();
  await page.getByRole("button", { name: "Exit A/B" }).click();
  assert.deepEqual(errors, [], `browser/shader errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({
    status: "PASS", finish: "WINC-ANTIQUE-BRASS", reference: "Owner-selected A&H online visual comparator; not a WINC physical sample",
    product: { id: productId, label: (await model.locator("option:checked").textContent()).trim(), mapping: candidate.mapping, physicalSize: candidate.sizeMm ?? null },
    controlled: { lighting: "Neutral finish-match studio", environment: 1, exposure: 0.92, camera: "synchronized A/B", savedA: "owner-start recipe" },
    candidate: { tone: candidate.recipe.tone, tint: candidate.recipe.baseColour, conductorF0: candidate.recipe.conductorF0, oxideCoverage: candidate.recipe.oxideCoverage, effectivePatinaMask: candidate.recipe.patinaMask },
    rendererEffect: effect, planarOxidationControlHidden: true, baselineRestore: "PASS", browserAndShaderErrors: errors.length,
    profilePersisted: false, screenshot,
    limitation: "Confirms shared volume rendering and tone/tint control binding only; it does not qualify appearance, product-specific finish fidelity, or edge-aged oxidation on volume geometry.",
  }, null, 2));
} finally { await browser.close(); }
