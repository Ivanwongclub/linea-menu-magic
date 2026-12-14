import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.WINC_EVIDENCE_DIR;
if (!evidence) throw new Error("Set WINC_EVIDENCE_DIR to the evidence output directory");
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
    return url.origin === new URL(base).origin || route.request().resourceType() === "image" ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ROSE-GOLD"]').click();
  await page.getByTestId("load-curated-reference").click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0;
  });
  await page.getByRole("button", { name: "Save A baseline" }).click();
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  await page.locator("summary").filter({ hasText: "Surface brushing" }).click();
  await page.getByLabel("Brush mode", { exact: true }).selectOption("radial");
  const setNumber = async (label, value) => {
    const input = page.getByRole("spinbutton", { name: label, exact: true });
    await input.fill(String(value));
    await input.blur();
  };
  await page.getByLabel("Lighting", { exact: true }).selectOption("inspection");
  await setNumber("Inspection light elevation (°)", 56);
  await setNumber("Inspection light intensity (350 = 1)", 350);
  await setNumber("Exposure", 0.92);

  const views = ["coupon-A", "coupon-B"];
  const waitFrames = () => page.waitForFunction(ids => ids.every(id => {
    const root = document.querySelector(`[data-testid="${id}"]`);
    return root?.querySelector("canvas")?.dataset.calibrationFrame === root?.dataset.calibrationState;
  }), views);
  const getRecipe = async id => JSON.parse(await page.getByTestId(id).getAttribute("data-calibration-state")).recipe;
  const getState = async id => JSON.parse(await page.getByTestId(id).getAttribute("data-calibration-state"));
  const baseline = await getRecipe("coupon-A");
  const candidate = await getRecipe("coupon-B");
  assert.equal(baseline.brushMode, "linear");
  assert.equal(candidate.brushMode, "radial");
  assert.deepEqual(candidate, { ...baseline, brushMode: "radial" }, "A/B material recipes must differ only in brush mode");
  const initialA = await getState("coupon-A");
  const initialB = await getState("coupon-B");
  assert.equal(initialA.shape, "disc");
  assert.equal(initialB.shape, "disc");
  assert.deepEqual(initialA.pose, initialB.pose, "A/B cameras must be synchronized before the light sweep");

  const capturePixels = async id => page.getByTestId(id).locator("canvas").evaluate(element => {
    const scratch = document.createElement("canvas");
    scratch.width = element.width;
    scratch.height = element.height;
    const context = scratch.getContext("2d", { willReadFrequently: true });
    context.drawImage(element, 0, 0);
    return { width: scratch.width, height: scratch.height, data: Array.from(context.getImageData(0, 0, scratch.width, scratch.height).data) };
  });
  const compareViews = (left, right) => {
    let changedPixels = 0;
    let maxChannelDelta = 0;
    for (let i = 0; i < left.data.length; i += 4) {
      const delta = Math.max(Math.abs(left.data[i] - right.data[i]), Math.abs(left.data[i + 1] - right.data[i + 1]), Math.abs(left.data[i + 2] - right.data[i + 2]));
      if (delta > 2) changedPixels++;
      maxChannelDelta = Math.max(maxChannelDelta, delta);
    }
    return { changedPixels, maxChannelDelta };
  };

  const samples = [];
  for (const azimuth of [0, 90, 180, 270]) {
    await setNumber("Inspection light azimuth (°)", azimuth);
    await waitFrames();
    assert.deepEqual((await getState("coupon-A")).pose, (await getState("coupon-B")).pose, `A/B camera pose must stay synchronized at ${azimuth}°`);
    const a = await capturePixels("coupon-A");
    const b = await capturePixels("coupon-B");
    const filename = `rose-gold-linear-vs-radial-light-${azimuth}-deg-1440x900.png`;
    await page.screenshot({ path: path.join(evidence, filename), fullPage: true, animations: "disabled" });
    samples.push({ azimuth, filename, geometry: "30mm disc", camera: "35°/24° unchanged", exposure: 0.92, elevation: 56, intensity: 350, linearVsRadial: compareViews(a, b) });
  }
  await setNumber("Inspection light azimuth (°)", 180);
  await waitFrames();
  const poseBeforeMacro = JSON.parse(await page.getByTestId("coupon-B").getAttribute("data-calibration-state")).pose;
  await page.getByRole("button", { name: "Macro 8×", exact: true }).click();
  await page.getByRole("button", { name: "Exit Macro", exact: true }).waitFor();
  await waitFrames();
  const macroA = await capturePixels("coupon-A");
  const macroB = await capturePixels("coupon-B");
  const macroFilename = "rose-gold-linear-vs-radial-light-180-deg-macro-8x-1440x900.png";
  await page.screenshot({ path: path.join(evidence, macroFilename), fullPage: true, animations: "disabled" });
  const centreMacroComparison = compareViews(macroA, macroB);
  const canvasBox = await page.getByTestId("coupon-B").locator("canvas").boundingBox();
  assert.ok(canvasBox);
  const startX = canvasBox.x + canvasBox.width / 2;
  const startY = canvasBox.y + canvasBox.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(startX + 100, startY, { steps: 12 });
  await page.mouse.up({ button: "right" });
  await waitFrames();
  const offCentrePose = JSON.parse(await page.getByTestId("coupon-B").getAttribute("data-calibration-state")).pose;
  const offCentreRadiusMm = Math.hypot(offCentrePose.target[0], offCentrePose.target[1]);
  assert.ok(offCentreRadiusMm > 5, `macro pan should inspect beyond the subpixel centre; target radius was ${offCentreRadiusMm} mm`);
  assert.ok(offCentreRadiusMm < 14.5, `macro pan must remain on the disc face; target radius was ${offCentreRadiusMm} mm`);
  const offCentreA = await capturePixels("coupon-A");
  const offCentreB = await capturePixels("coupon-B");
  const offCentreFilename = "rose-gold-linear-vs-radial-light-180-deg-macro-8x-off-centre-1440x900.png";
  await page.screenshot({ path: path.join(evidence, offCentreFilename), fullPage: true, animations: "disabled" });
  const offCentreComparison = compareViews(offCentreA, offCentreB);
  await page.getByRole("button", { name: "Exit Macro", exact: true }).click();
  await page.waitForFunction(expected => {
    const root = document.querySelector('[data-testid="coupon-B"]');
    try { return JSON.stringify(JSON.parse(root.dataset.calibrationState).pose) === JSON.stringify(expected); } catch { return false; }
  }, poseBeforeMacro);
  assert.deepEqual(await getRecipe("coupon-A"), baseline, "View A must remain recipe-identical through the sweep");
  assert.deepEqual(errors, [], `browser/shader errors: ${errors.join(" | ")}`);
  const result = { status: "PASS", finish: "Rose Gold", reference: "Ma Salle owner-selected digital appearance target", lighting: "shared Directional Inspection control", sameMaterialExceptBrushMode: true, baselinePreserved: true, macro8x: { azimuth: 180, exposure: 0.92, cameraRestored: true, centred: { filename: macroFilename, linearVsRadial: centreMacroComparison }, offCentre: { filename: offCentreFilename, targetRadiusMm: offCentreRadiusMm, linearVsRadial: offCentreComparison } }, browserErrors: errors.length, samples };
  await writeFile(path.join(evidence, "rose-gold-radial-light-sweep.json"), `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
}
