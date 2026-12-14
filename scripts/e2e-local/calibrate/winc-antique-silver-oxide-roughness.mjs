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
    return url.origin === new URL(base).origin || url.hostname === "ahbrass.co.uk" ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-SILVER"]').click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0;
  });
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const oxideGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });
  await oxideGroup.locator("summary").click();
  const results = [];
  for (const roughness of [0.5, 0.65, 0.8, 1]) {
    const input = oxideGroup.getByRole("spinbutton", { name: "Oxide roughness", exact: true });
    await input.fill(String(roughness)); await input.blur();
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try { return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState && JSON.parse(root.dataset.calibrationState).recipe.patinaRoughness === expected; }
      catch { return false; }
    }, roughness);
    const view = page.locator('[data-testid="coupon-B"]');
    const capture = path.join(evidence, `antique-silver-oxide-roughness-${String(roughness).replace(".", "p")}-1440x900.png`);
    await page.screenshot({ path: capture, fullPage: true });
    const stats = await view.locator("canvas").evaluate(canvas => {
      const sample = document.createElement("canvas"); sample.width = canvas.width; sample.height = canvas.height;
      const ctx = sample.getContext("2d", { willReadFrequently: true }); ctx.drawImage(canvas, 0, 0);
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const rgb = [0, 0, 0]; let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = data.slice(i, i + 3);
        if (Math.abs(r - 36) + Math.abs(g - 36) + Math.abs(b - 38) < 12) continue;
        rgb[0] += r; rgb[1] += g; rgb[2] += b; count++;
      }
      return { meanRgb: rgb.map(v => Number((v / count).toFixed(2))), pixels: count };
    });
    assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline);
    results.push({ roughness, stats, capture, baselinePreserved: true });
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: "PASS", finish: "Antique Silver", reference: "A&H Antique Silver flat-disc online digital comparator", geometry: "30 mm radial disc", lighting: "Neutral finish-match studio", exposure: 0.92, ownerAge: 0.6, results, browserErrors: errors }, null, 2));
} finally { await browser.close(); }
