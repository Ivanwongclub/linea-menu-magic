import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.WINC_EVIDENCE_DIR;
if (!evidence) throw new Error("Set WINC_EVIDENCE_DIR to the evidence output directory");
const referenceImage = "https://metaloffcuts.co.uk/wp-content/uploads/2025/03/Antique-Copper-1.png";
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text()); });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({ status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString() })));
  await page.route("**/*", route => { const url = new URL(route.request().url()); return url.origin === new URL(base).origin || url.hostname === "metaloffcuts.co.uk" ? route.continue() : route.abort(); });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  await page.getByTestId("load-curated-reference").click();
  await page.waitForFunction(expected => { const img = document.querySelector('[data-testid="calibration-reference-pane"] img'); return img?.complete && img.naturalWidth === 1024 && img.src === expected; }, referenceImage);
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const oxideGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });
  await oxideGroup.locator("summary").click();
  const setNumber = async (label, value) => { const input = page.getByRole("spinbutton", { name: label, exact: true }); await input.fill(String(value)); await input.blur(); };
  const setColour = async (label, value) => { const input = page.getByLabel(label, { exact: true }); await input.fill(value); await input.press("Enter"); };
  await setNumber("Tone", -0.75);
  await setColour("Reflectance tint", "#9A9088");
  await setColour("Oxide colour", "#6B432B");
  await page.getByLabel("Oxidation blend", { exact: true }).selectOption("softCoverage");
  const coverage = page.getByRole("spinbutton", { name: "Oxidation coverage", exact: true });
  const blend = page.getByRole("spinbutton", { name: "Oxide material blend strength", exact: true });
  const canvas = page.locator('[data-testid="coupon-B"] canvas');
  const frame = async () => {
    await page.waitForFunction(() => { const root = document.querySelector('[data-testid="coupon-B"]'); return root?.querySelector("canvas")?.dataset.calibrationFrame === root?.dataset.calibrationState; });
    return canvas.evaluate(node => {
      const scratch = document.createElement("canvas"); scratch.width = node.width; scratch.height = node.height;
      const context = scratch.getContext("2d", { willReadFrequently: true }); context.drawImage(node, 0, 0);
      const { data } = context.getImageData(0, 0, node.width, node.height); const radius = Math.min(node.width, node.height) * 0.3, cx = node.width / 2, cy = node.height / 2;
      let count = 0; const sums = [0,0,0], luminance = [];
      for (let y = 0; y < node.height; y++) for (let x = 0; x < node.width; x++) {
        if ((x-cx)**2 + (y-cy)**2 > radius**2) continue;
        const i = (y * node.width + x) * 4, rgb = data.slice(i, i+3);
        if (Math.abs(rgb[0]-36)+Math.abs(rgb[1]-36)+Math.abs(rgb[2]-38) < 12) continue;
        sums[0]+=rgb[0]; sums[1]+=rgb[1]; sums[2]+=rgb[2]; luminance.push(.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]); count++;
      }
      const mean = sums.map(v => v/count); const variance = luminance.reduce((acc,v) => acc+(v-mean.reduce((a,c)=>a+c,0)/3)**2,0)/count;
      return { meanRgb: mean.map(v => Number(v.toFixed(2))), luminanceStdDev: Number(Math.sqrt(variance).toFixed(2)), samplePixels: count };
    });
  };
  const results = [];
  for (const oxideCoverage of [0.65, 0.85, 1]) for (const oxideMaterialBlend of [0.25, 0.5]) {
    await coverage.fill(String(oxideCoverage)); await coverage.blur();
    await blend.fill(String(oxideMaterialBlend)); await blend.blur();
    await page.waitForFunction(expected => { const root=document.querySelector('[data-testid="coupon-B"]'); try { const r=JSON.parse(root.dataset.calibrationState).recipe; return r.oxideCoverage===expected.coverage && r.patinaMaterialBlend===expected.blend && root.querySelector('canvas').dataset.calibrationFrame===root.dataset.calibrationState; } catch{return false;} }, { coverage: oxideCoverage, blend: oxideMaterialBlend });
    const metrics = await frame();
    const screenshot = path.join(evidence, `coverage-${oxideCoverage.toFixed(2)}-blend-${oxideMaterialBlend.toFixed(2)}.png`);
    await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });
    const recipe = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe;
    assert.equal(recipe.oxideCoverage, oxideCoverage); assert.equal(recipe.patinaMaterialBlend, oxideMaterialBlend);
    assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline);
    results.push({ oxideCoverage, oxideMaterialBlend, metrics, screenshot });
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: "PASS", finish: "WINC-ANTIQUE-COPPER", viewBOnly: true, geometry: "30 mm radial disc", renderer: "shared G1", lighting: "balanced neutral studio", exposure: .92, held: { conductorF0: baseline.conductorF0, tone: -.75, reflectanceTint: "#9A9088", oxideColour: "#6B432B", oxidationMode: "softCoverage", morphology: baseline.patinaMorphology, detail: baseline.patinaDetail }, results, browserAndShaderErrors: errors.length, profileSaved: false, standard: "owner-selected Metal Offcuts online digital appearance target; not a WINC physical sample" }, null, 2));
} finally { await browser.close(); }
