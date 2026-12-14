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
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin || url.hostname === "lambertslondon.com" || (route.request().resourceType() === "image" && url.protocol === "https:") ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("plate");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-BRIGHT-NICKEL"]').click();
  await page.waitForFunction(() => { const img = document.querySelector('[data-testid="calibration-reference-pane"] img'); return img?.complete && img.naturalWidth > 0; });
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  const readMetrics = async () => {
    await page.waitForFunction(() => { const root = document.querySelector('[data-testid="coupon-B"]'); return root?.querySelector("canvas")?.dataset.calibrationFrame === root?.dataset.calibrationState; });
    return page.locator('[data-testid="coupon-B"] canvas').evaluate(canvas => {
      const sample = document.createElement("canvas"); sample.width = canvas.width; sample.height = canvas.height;
      const context = sample.getContext("2d", { willReadFrequently: true }); context.drawImage(canvas, 0, 0);
      const { data } = context.getImageData(0, 0, sample.width, sample.height); let count = 0; const rgb = [0,0,0];
      for (let i = 0; i < data.length; i += 4) { const [r,g,b] = data.slice(i,i+3); if (Math.abs(r-36)+Math.abs(g-36)+Math.abs(b-38)<12) continue; rgb[0]+=r; rgb[1]+=g; rgb[2]+=b; count++; }
      return { meanRgb: rgb.map(v => Number((v/count).toFixed(2))), samplePixels: count };
    });
  };
  const variants = [
    { name: "standard", button: "Standard tone" },
    { name: "slightly-lighter", button: "Slightly lighter tone" },
    { name: "slightly-darker", button: "Slightly darker tone" },
  ];
  const sources = [
    { name: "owner-selected-fiona-target", reference: "Fiona McDonald hand-finished sample" },
    { name: "supplemental-lamberts-plaque", reference: "Lamberts Decoplate polished-plaque image; supplementary comparator" },
  ];
  const results = [];
  for (const source of sources) {
    if (source.name === "supplemental-lamberts-plaque") {
      await page.getByTestId("load-alternate-reference-0").click();
      await page.waitForFunction(() => { const img = document.querySelector('[data-testid="calibration-reference-pane"] img'); return img?.complete && img.naturalWidth > 0 && img.src.includes("Sample-Polish-Bright-Nickel-250x250.png"); });
    }
    for (const variant of variants) {
      await page.getByRole("button", { name: variant.button, exact: true }).click();
      const recipe = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe;
      const expectedTone = variant.name === "standard" ? baseline.tone : variant.name === "slightly-lighter" ? Math.min(1, Math.round((baseline.tone + 0.05) * 100) / 100) : Math.max(-1, Math.round((baseline.tone - 0.05) * 100) / 100);
      assert.equal(recipe.tone, expectedTone);
      const metrics = await readMetrics();
      const screenshot = path.join(evidence, `${source.name}-${variant.name}-1440x900.png`);
      await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });
      assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline);
      results.push({ source: source.name, variant: variant.name, tone: recipe.tone, metrics, screenshot, baselinePreserved: true });
    }
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: "PASS", finish: "Bright Nickel", geometry: "rounded plate", lighting: "Neutral finish-match studio", exposure: 0.92, recipeTint: baseline.baseColour, conductorF0: baseline.conductorF0, results, browserErrors: errors }, null, 2));
} finally { await browser.close(); }
