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
    return url.origin === new URL(base).origin || url.hostname === "metaloffcuts.co.uk" ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0;
  });
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const oxideGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });
  await oxideGroup.locator("summary").click();
  const setNumber = async (label, value) => { const input = page.getByRole("spinbutton", { name: label, exact: true }); await input.fill(String(value)); await input.blur(); };
  const setColour = async (label, value) => { const input = page.getByLabel(label, { exact: true }); await input.fill(value); await input.press("Enter"); };
  for (const [label, value] of [
    ["Tone", -0.75], ["Oxidation coverage", 0.32], ["Oxidation detail", 0.75], ["Oxidation morphology", 0.4],
    ["Organic pattern frequency (×)", 8], ["Oxidation boundary softness", 0.15], ["Oxide material blend strength", 0.75],
  ]) await setNumber(label, value);
  await setColour("Reflectance tint", "#9A9088");
  await setColour("Oxide colour", "#563321");
  const input = page.getByRole("spinbutton", { name: "Oxide roughness", exact: true });
  await input.waitFor();
  const canvas = page.locator('[data-testid="coupon-B"] canvas');
  const getFrame = async () => canvas.evaluate(node => {
    const sample = document.createElement("canvas"); sample.width = node.width; sample.height = node.height;
    const context = sample.getContext("2d", { willReadFrequently: true }); context.drawImage(node, 0, 0);
    const rgba = Array.from(context.getImageData(0, 0, node.width, node.height).data);
    const radius = Math.min(node.width, node.height) * 0.30, cx = node.width * 0.5, cy = node.height * 0.5;
    let count = 0, sum = [0, 0, 0], sumL = 0, sumL2 = 0;
    for (let y = Math.floor(cy-radius); y < cy+radius; y++) for (let x = Math.floor(cx-radius); x < cx+radius; x++) {
      if ((x-cx)**2 + (y-cy)**2 > radius**2) continue;
      const i=(y*node.width+x)*4, l=.2126*rgba[i]+.7152*rgba[i+1]+.0722*rgba[i+2];
      sum[0]+=rgba[i]; sum[1]+=rgba[i+1]; sum[2]+=rgba[i+2]; sumL+=l; sumL2+=l*l; count++;
    }
    const meanL=sumL/count;
    return { rgba, width: node.width, height: node.height, meanRgb: sum.map(v=>Number((v/count).toFixed(1))), luminanceStd: Number(Math.sqrt(Math.max(0,sumL2/count-meanL**2)).toFixed(2)) };
  });
  await page.waitForFunction(() => {
    const root = document.querySelector('[data-testid="coupon-B"]');
    try { return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState && JSON.parse(root.dataset.calibrationState).recipe.patinaRoughness === undefined; }
    catch { return false; }
  });
  const baseFrame = await getFrame();
  const results = [];
  for (const value of [0.5, 0.65, 0.8, 1]) {
    await input.fill(String(value)); await input.blur();
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try {
        const recipe = JSON.parse(root.dataset.calibrationState).recipe;
        return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState && recipe.patinaRoughness === expected;
      } catch { return false; }
    }, value);
    const frame = await getFrame();
    let changedPixels = 0, maxDelta = 0;
    for (let i=0;i<frame.rgba.length;i+=4) { let delta=0; for(let c=0;c<3;c++) delta=Math.max(delta,Math.abs(frame.rgba[i+c]-baseFrame.rgba[i+c])); if(delta>1) changedPixels++; maxDelta=Math.max(maxDelta,delta); }
    const screenshot = path.join(evidence, `antique-copper-oxide-roughness-${value}.png`);
    await page.screenshot({ path: screenshot, fullPage: true });
    assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline);
    results.push({ oxideRoughness: value, changedPixelsVsUnbound: changedPixels, maxChannelDelta: maxDelta, meanRgb: frame.meanRgb, luminanceStd: frame.luminanceStd, screenshot, baselinePreserved: true });
  }
  assert.ok(results.at(-1).changedPixelsVsUnbound > 1000 && results.at(-1).maxChannelDelta > 5);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: "PASS", finish: "WINC-ANTIQUE-COPPER", fixedInputs: { tone: -0.75, reflectanceTint: "#9A9088", oxide: "#563321", coverage: 0.32, detail: 0.75, morphology: 0.4, frequency: 8, boundarySoftness: 0.15, materialBlend: 0.75 }, results, browserErrors: errors.length, baselinePreserved: true }, null, 2));
} finally { await browser.close(); }
