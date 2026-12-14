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
  for (const [label, value] of [["Tone", -0.75], ["Oxidation coverage", 0.32], ["Oxidation detail", 0.75], ["Oxidation morphology", 0.4], ["Organic pattern frequency (×)", 8], ["Oxidation boundary softness", 0.15]]) await setNumber(label, value);
  await setColour("Reflectance tint", "#9A9088");
  const candidates = [
    { colour: "#3A2118", strength: 0.75 },
    { colour: "#563321", strength: 0.5 },
    { colour: "#563321", strength: 0.75 },
    { colour: "#563321", strength: 1 },
  ];
  const results = [];
  for (const candidate of candidates) {
    await setColour("Oxide colour", candidate.colour);
    await setNumber("Oxide material blend strength", candidate.strength);
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try { const recipe = JSON.parse(root.dataset.calibrationState).recipe; return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState && recipe.secondaryColour.toUpperCase() === expected.colour && recipe.patinaMaterialBlend === expected.strength; } catch { return false; }
    }, candidate);
    const screenshot = path.join(evidence, `antique-copper-oxide-${candidate.colour.slice(1)}-blend-${candidate.strength}.png`);
    await page.screenshot({ path: screenshot, fullPage: true });
    assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline);
    results.push({ ...candidate, screenshot, baselinePreserved: true });
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: "PASS", finish: "WINC-ANTIQUE-COPPER", geometry: "30 mm radial disc", studio: "Neutral finish-match", exposure: 0.92, fixedConditions: "same View A baseline, camera, target and material recipe except oxide colour/blend strength", candidates: results, browserErrors: errors, evidence }, null, 2));
} finally { await browser.close(); }
