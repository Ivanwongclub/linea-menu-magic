import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR;
if (!evidence) throw new Error("Set G1_EVIDENCE_DIR to a unique evidence directory");
await mkdir(evidence, { recursive: true });
const imageUrl = "https://ahbrass.co.uk/cdn/shop/files/brushed-antique-brass_400x.jpg?v=1201931445627000779";
const sourceUrl = "https://ahbrass.co.uk/products/finish-sample";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text()); });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString(),
  })));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin || url.href === imageUrl ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-BRASS"]').click();
  await page.getByTestId("load-curated-reference").click();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  await page.waitForFunction(expected => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth === 400 && image.naturalHeight === 400 && image.currentSrc === expected;
  }, imageUrl);
  assert.equal(await page.getByRole("link", { name: "Open cited source page" }).getAttribute("href"), sourceUrl);
  await page.getByRole("button", { name: "Reset recipe" }).click();
  await page.getByRole("button", { name: "Compare A/B" }).click();
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const owner = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state"));
  assert.equal(owner.recipe.tone, 0);
  assert.deepEqual(owner.recipe.conductorF0, [0.91, 0.778, 0.423]);
  assert.equal(owner.recipe.oxideCoverage, 0.65);
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const group = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Colour and reflection" }) });
  const tone = group.getByLabel("Tone", { exact: true });
  await tone.fill("-0.8"); await tone.blur();
  await page.waitForFunction(() => ["A", "B"].every(side => {
    const view = document.querySelector(`[data-testid="coupon-${side}"]`);
    return view?.querySelector("canvas")?.dataset.calibrationFrame === view.dataset.calibrationState;
  }));
  const a = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state"));
  const b = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state"));
  assert.equal(a.recipe.tone, 0, "saved owner-start baseline remains unchanged");
  assert.equal(b.recipe.tone, -0.8);
  for (const key of ["conductorF0", "roughness", "anisotropy", "oxideCoverage", "patinaMorphology", "patinaMaterialBlend", "groovePitch", "grooveDepth", "brushMode", "brushAngle"]) {
    assert.deepEqual(b.recipe[key], a.recipe[key], `${key} must remain fixed in this bounded candidate`);
  }
  assert.equal(a.mapping, b.mapping);
  const diff = await page.evaluate(() => {
    const get = side => {
      const canvas = document.querySelector(`[data-testid="coupon-${side}"] canvas`);
      const scratch = document.createElement("canvas"); scratch.width = canvas.width; scratch.height = canvas.height;
      const context = scratch.getContext("2d", { willReadFrequently: true }); context.drawImage(canvas, 0, 0);
      return context.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const a = get("A"), b = get("B"); let changed = 0, max = 0, mean = 0;
    for (let i = 0; i < a.length; i += 4) {
      let d = 0;
      for (let c = 0; c < 3; c += 1) { const delta = Math.abs(a[i + c] - b[i + c]); d = Math.max(d, delta); max = Math.max(max, delta); mean += delta; }
      if (d > 2) changed += 1;
    }
    return { changedPixelsOver2: changed, maxChannelDelta: max, meanAbsoluteChannelDelta: Number((mean / (a.length / 4 * 3)).toFixed(4)) };
  });
  assert.ok(diff.changedPixelsOver2 > 1000 && diff.maxChannelDelta > 5, `Lab Tone control should materially change the rendered coupon: ${JSON.stringify(diff)}`);
  const full = path.join(evidence, "antique-brass-ah-owner-vs-tone-minus-080-1440x900.png");
  await page.screenshot({ path: full, fullPage: true, animations: "disabled" });
  const aPath = path.join(evidence, "antique-brass-ah-owner-start.png");
  const bPath = path.join(evidence, "antique-brass-ah-tone-minus-080.png");
  await page.locator('[data-testid="coupon-A"]').screenshot({ path: aPath });
  await page.locator('[data-testid="coupon-B"]').screenshot({ path: bPath });
  assert.deepEqual(errors, [], `browser/shader errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({
    status: "PASS", finish: "WINC-ANTIQUE-BRASS", reference: { sourceUrl, imageUrl, width: 400, height: 400 },
    conditions: { geometry: "30 mm radial disc", lighting: "Neutral finish-match studio", exposure: 0.92, environment: 1, synchronizedCamera: true },
    views: { A: { tone: a.recipe.tone, ownerStart: true }, B: { tone: b.recipe.tone, LabControl: true } },
    unchangedInputs: ["F0", "roughness", "anisotropy", "oxidation coverage/morphology/blend", "groove", "brush mode/direction"],
    rendererEffect: diff, browserAndShaderErrors: errors.length, profilePersisted: false,
    screenshots: [full, aPath, bPath],
    limitation: "pixel differences prove only a Lab-bound renderer effect; A&H's 50 mm sample photo includes rim/lighting and is not a colourimetric standard",
  }, null, 2));
} finally { await browser.close(); }
