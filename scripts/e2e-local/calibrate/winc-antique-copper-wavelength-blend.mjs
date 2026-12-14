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
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({ status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString() })));
  await page.route("**/*", route => { const url = new URL(route.request().url()); return url.origin === new URL(base).origin || url.href === "https://metaloffcuts.co.uk/wp-content/uploads/2025/03/Antique-Copper-1.png" ? route.continue() : route.abort(); });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  await page.waitForFunction(() => { const image = document.querySelector('[data-testid="calibration-reference-pane"] img'); return image?.complete && image.naturalWidth > 0; });
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const oxideGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });
  await oxideGroup.locator("summary").click();
  const setNumber = async (label, value) => { const input = page.getByRole("spinbutton", { name: label, exact: true }); await input.fill(String(value)); await input.blur(); };
  const setColour = async (label, value) => { const input = page.getByLabel(label, { exact: true }); await input.fill(value); await input.press("Enter"); };
  for (const [label, value] of [["Tone", -0.75], ["Oxidation coverage", 0.32], ["Oxidation detail", 0.5], ["Oxidation morphology", 0.4], ["Oxidation boundary softness", 0.22], ["Oxide material blend strength", 0.75]]) await setNumber(label, value);
  await setColour("Reflectance tint", "#9A9088"); await setColour("Oxide colour", "#563321");
  const candidates = [4, 6], frames = [], variants = [];
  const canvas = page.locator('[data-testid="coupon-B"] canvas');
  for (const frequency of candidates) {
    await setNumber("Organic pattern frequency (×)", frequency);
    await page.waitForFunction(expected => { const root = document.querySelector('[data-testid="coupon-B"]'); try { const recipe = JSON.parse(root.dataset.calibrationState).recipe; return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState && recipe.patinaMorphologyScale === expected && recipe.patinaMaterialBlend === 0.75; } catch { return false; } }, frequency);
    const screenshot = path.join(evidence, `antique-copper-frequency-${frequency}-blend-0.75.png`);
    await page.screenshot({ path: screenshot, fullPage: true });
    frames.push(await canvas.evaluate(node => { const sample = document.createElement("canvas"); sample.width = node.width; sample.height = node.height; const ctx = sample.getContext("2d", { willReadFrequently: true }); ctx.drawImage(node, 0, 0); return { rgba: Array.from(ctx.getImageData(0, 0, node.width, node.height).data), width: node.width, height: node.height }; }));
    assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline);
    variants.push({ frequency, estimatedWavelengthMm: frequency === 4 ? [2.05, 3.41] : [1.37, 2.28], blend: 0.75, oxide: "#563321", screenshot, baselinePreserved: true });
  }
  let changedPixels = 0, maxDelta = 0;
  for (let i = 0; i < frames[0].rgba.length; i += 4) { let d = 0; for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(frames[0].rgba[i + c] - frames[1].rgba[i + c])); if (d > 1) changedPixels++; maxDelta = Math.max(maxDelta, d); }
  assert.ok(changedPixels > 100 && maxDelta > 5); assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: "PASS", finish: "WINC-ANTIQUE-COPPER", geometry: "30 mm radial disc", studio: "Neutral finish-match", exposure: 0.92, fixedInputs: { tone: -0.75, tint: "#9A9088", oxide: "#563321", coverage: 0.32, detail: 0.5, morphology: 0.4, softness: 0.22, materialBlend: 0.75 }, variants, comparison: { from: 4, to: 6, changedPixels, maxChannelDelta: maxDelta }, browserErrors: errors, evidence }, null, 2));
} finally { await browser.close(); }
