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
  const modelOption = model.locator("option").filter({ hasText: /^Metal Shank Button · FST-SHK-002 · scale confirmed$/ });
  const productId = await modelOption.getAttribute("value");
  assert.ok(productId, "The confirmed-scale Metal Shank Button is available");
  await model.selectOption(productId);
  await page.getByTestId("product-scale-status").filter({ hasText: "Confirmed scale" }).waitFor();
  await page.getByTestId("calibration-product-loaded").waitFor({ timeout: 60000 });
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  await page.getByLabel("Reflectance tint", { exact: true }).fill("#FFF3DF");
  await page.getByLabel("Reflectance tint", { exact: true }).blur();
  await page.getByLabel("Tone", { exact: true }).fill("-0.8");
  await page.getByLabel("Tone", { exact: true }).blur();
  await page.getByRole("button", { name: "Simple", exact: true }).click();
  await page.getByRole("button", { name: "Compare A/B" }).click();
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const ready = async () => page.waitForFunction(() => ["A", "B"].every(side => {
    const root = document.querySelector(`[data-testid="coupon-${side}"]`);
    return root?.dataset.calibrationState && root.querySelector("canvas")?.dataset.calibrationFrame === root.dataset.calibrationState;
  }), null, { timeout: 60000 });
  await ready();
  const readState = async side => JSON.parse(await page.locator(`[data-testid="coupon-${side}"]`).getAttribute("data-calibration-state"));
  const a = await readState("A");
  assert.equal(a.mapping, "volume");
  assert.deepEqual(a.recipe.conductorF0, [0.91, 0.778, 0.423]);
  assert.equal(a.recipe.oxideCoverage, 0.65);

  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.getByLabel("Oxidation look", { exact: true }).selectOption("connectedFourier");
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("product");
  await page.getByTestId("calibration-product-loaded").waitFor({ timeout: 60000 });
  await ready();
  const b = await readState("B");
  assert.equal(b.mapping, "volume");
  assert.equal(b.recipe.patinaFieldModel, "connected");
  assert.equal(b.recipe.patinaMode, "softCoverage");
  assert.equal(b.recipe.patinaMask, "uniform", "Volume mapping uses supported seamless uniform patch field");
  assert.equal(b.recipe.tone, a.recipe.tone);
  assert.equal(b.recipe.baseColour, a.recipe.baseColour);
  assert.deepEqual(b.recipe.conductorF0, a.recipe.conductorF0);
  assert.equal(b.recipe.oxideCoverage, a.recipe.oxideCoverage);
  assert.equal(await page.getByLabel("Oxidation look", { exact: true }).count(), 0, "Planar look picker stays hidden on the product");
  const keys = Object.keys({ ...a.recipe, ...b.recipe }).filter(key => JSON.stringify(a.recipe[key]) !== JSON.stringify(b.recipe[key]));
  const oxidationKeys = new Set(["patinaMode", "patinaMask", "patinaFieldModel", "patinaDetail", "patinaMorphology", "patinaMorphologyScale", "patinaBoundarySoftness", "patinaBoundaryRoughness", "patinaMaterialBlend", "patinaPatchContribution", "patinaEdgeWidthMm"]);
  assert.ok(keys.length && keys.every(key => oxidationKeys.has(key)), `Only oxidation recipe inputs may differ; got ${keys.join(", ")}`);
  const diff = await page.evaluate(() => {
    const read = side => {
      const canvas = document.querySelector(`[data-testid="coupon-${side}"] canvas`);
      const buffer = document.createElement("canvas"); buffer.width = canvas.width; buffer.height = canvas.height;
      const ctx = buffer.getContext("2d", { willReadFrequently: true }); ctx.drawImage(canvas, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const x = read("A"), y = read("B"); let changed = 0, max = 0, sum = 0;
    for (let i = 0; i < x.length; i += 4) { let pixel = 0; for (let c = 0; c < 3; c++) { const d = Math.abs(x[i+c] - y[i+c]); pixel = Math.max(pixel, d); max = Math.max(max, d); sum += d; } if (pixel > 2) changed++; }
    return { changedPixelsOver2: changed, maxChannelDelta: max, meanAbsoluteChannelDelta: Number((sum / (x.length / 4 * 3)).toFixed(4)) };
  });
  assert.ok(diff.changedPixelsOver2 > 1000 && diff.maxChannelDelta > 5, `The connected field must visibly affect the volume render: ${JSON.stringify(diff)}`);
  const screenshots = [];
  for (const [side, label] of [["A", "organic-patch"], ["B", "connected-field"]]) {
    const screenshot = path.join(evidence, `antique-brass-FST-SHK-002-${label}-1440x900.png`);
    await page.locator(`[data-testid="coupon-${side}"]`).screenshot({ path: screenshot });
    screenshots.push(screenshot);
  }
  await page.screenshot({ path: path.join(evidence, "antique-brass-FST-SHK-002-connected-field-workspace-1440x900.png"), fullPage: true, animations: "disabled" });
  assert.deepEqual(errors, [], `browser/shader errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({
    status: "PASS", finish: "WINC-ANTIQUE-BRASS", reference: "Owner-selected A&H online comparator; not a WINC physical sample",
    product: { id: productId, label: (await model.locator("option:checked").textContent()).trim(), mapping: b.mapping, physicalSize: b.sizeMm ?? null },
    fixed: { tone: a.recipe.tone, tint: a.recipe.baseColour, f0: a.recipe.conductorF0, oxideCoverage: a.recipe.oxideCoverage, geometry: "same scale-confirmed product in both views", lighting: "Neutral studio", exposure: 0.92, camera: "synchronized" },
    candidate: { field: b.recipe.patinaFieldModel, mode: b.recipe.patinaMode, mask: b.recipe.patinaMask, changedRecipeKeys: keys },
    rendererEffect: diff, planarOxidationLookPickerHidden: true, browserAndShaderErrors: errors.length, profilePersisted: false, screenshots,
    limitation: "Confirms deterministic shared connected-field rendering on this volume-mapped product. It does not establish improved visual match; compare the saved evidence against the A&H photo before any Lab profile is promoted.",
  }, null, 2));
} finally { await browser.close(); }
