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
  page.on("console", message => {
    if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text());
  });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString(),
  })));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin || url.href === "https://metaloffcuts.co.uk/wp-content/uploads/2025/03/Antique-Copper-1.png"
      ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0;
  });
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const oxideGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });
  await oxideGroup.locator("summary").click();
  const preview = page.locator('[data-testid="coupon-B"]');
  const canvas = preview.locator("canvas");
  const waitForRecipe = async expected => page.waitForFunction(expected => {
    const root = document.querySelector('[data-testid="coupon-B"]');
    try {
      return root?.querySelector("canvas")?.dataset.calibrationFrame === root?.dataset.calibrationState
        && JSON.parse(root.dataset.calibrationState).recipe.patinaMorphologyScale === expected;
    } catch { return false; }
  }, expected);
  const morphology = oxideGroup.getByRole("spinbutton", { name: "Oxidation morphology" });
  await morphology.fill("0.75");
  await morphology.blur();
  await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).recipe.patinaMorphology === 0.75);
  const frequency = oxideGroup.getByRole("spinbutton", { name: "Organic pattern frequency (×)" });
  assert.equal(await frequency.inputValue(), "1", "the compatibility default retains the old pattern scale");

  const readPixels = () => canvas.evaluate(node => {
    const sample = document.createElement("canvas");
    sample.width = node.width; sample.height = node.height;
    const context = sample.getContext("2d", { willReadFrequently: true });
    context.drawImage(node, 0, 0);
    const { data, width, height } = context.getImageData(0, 0, node.width, node.height);
    return { rgba: Array.from(data), width, height };
  });
  const frames = [];
  for (const value of [0.5, 1, 2, 4]) {
    await frequency.fill(String(value));
    await frequency.blur();
    await waitForRecipe(value);
    const image = await readPixels();
    frames.push({ value, image });
    await preview.screenshot({ path: path.join(evidence, `antique-copper-morph-frequency-${value}-disc.png`) });
    if (value === 4) await page.screenshot({ path: path.join(evidence, "antique-copper-morph-frequency-workspace-1440x900.png"), fullPage: true });
  }

  const a = frames[0].image, b = frames.at(-1).image;
  assert.deepEqual([a.width, a.height], [b.width, b.height]);
  let changedPixels = 0, maxChannelDelta = 0;
  for (let index = 0; index < a.rgba.length; index += 4) {
    let delta = 0;
    for (let channel = 0; channel < 3; channel += 1) delta = Math.max(delta, Math.abs(a.rgba[index + channel] - b.rgba[index + channel]));
    if (delta > 1) changedPixels += 1;
    maxChannelDelta = Math.max(maxChannelDelta, delta);
  }
  assert.ok(changedPixels > 1000 && maxChannelDelta > 5, `morphology frequency must visibly alter the actual renderer: ${changedPixels}/${maxChannelDelta}`);
  const savedScale = await page.evaluate(() => JSON.parse(localStorage.getItem("winc-material-calibration-profiles-v1"))?.finishes?.["WINC-ANTIQUE-COPPER"]?.recipe?.patinaMorphologyScale);
  assert.equal(savedScale, 4, "the per-finish Lab profile should save the new scale");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).recipe.patinaMorphologyScale === 4);
  await page.getByRole("button", { name: "Reset recipe" }).click();
  await page.waitForFunction(() => {
    const recipe = JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).recipe;
    return recipe.patinaMorphologyScale === 1 && recipe.patinaMorphology === 0;
  });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({
    status: "PASS", finish: "WINC-ANTIQUE-COPPER", geometry: "30 mm circular disc", morphology: 0.75,
    frequencies: frames.map(frame => frame.value), comparison: { from: 0.5, to: 4, changedPixels, maxChannelDelta },
    resetRestoresCompatibilityDefaults: true, browserErrors: errors, evidence,
  }, null, 2));
} finally {
  await browser.close();
}
