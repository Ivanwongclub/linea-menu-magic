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
    return url.origin === new URL(base).origin || url.hostname === "www.atomicpvd.com.au" ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-SHINY-LIGHT-GOLD"]').click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0;
  });
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const microGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Microtexture" }) });
  await microGroup.locator("summary").click();
  const micro = page.getByRole("spinbutton", { name: "Micro-roughness variation", exact: true });
  await micro.fill("0.08"); await micro.blur();
  await page.waitForFunction(() => {
    const root = document.querySelector('[data-testid="coupon-B"]');
    try { return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState && JSON.parse(root.dataset.calibrationState).recipe.microRoughness === 0.08; }
    catch { return false; }
  });
  await page.getByRole("button", { name: "Simple", exact: true }).click();
  const results = [];
  const variants = [
    ["Slightly darker tone", -0.05],
    ["Standard tone", 0],
    ["Slightly lighter tone", 0.05],
  ];
  for (const [label, expectedTone] of variants) {
    await page.getByRole("button", { name: label, exact: true }).click();
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try { return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState && JSON.parse(root.dataset.calibrationState).recipe.tone === expected; }
      catch { return false; }
    }, expectedTone);
    const view = page.locator('[data-testid="coupon-B"]');
    const capture = path.join(evidence, `gold-${label.toLowerCase().replaceAll(" ", "-")}-tone-1440x900.png`);
    await page.screenshot({ path: capture, fullPage: true });
    const stats = await view.locator("canvas").evaluate(canvas => {
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      ctx.canvas.width = canvas.width; ctx.canvas.height = canvas.height; ctx.drawImage(canvas, 0, 0);
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const rgb = [0, 0, 0]; let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = data.slice(i, i + 3);
        if (Math.abs(r - 36) + Math.abs(g - 36) + Math.abs(b - 38) < 12) continue;
        rgb[0] += r; rgb[1] += g; rgb[2] += b; count++;
      }
      return { meanRgb: rgb.map(v => Number((v / count).toFixed(2))), pixels: count };
    });
    const recipe = JSON.parse(await view.getAttribute("data-calibration-state")).recipe;
    assert.equal(recipe.microRoughness, 0.08);
    assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline);
    results.push({ tone: expectedTone, label, stats, capture, baselinePreserved: true });
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: "PASS", finish: "Shiny Light Gold", reference: "Atomic PVD online digital appearance target", geometry: "30 mm radial disc", lighting: "Neutral finish-match studio", exposure: 0.92, fixedMicroRoughness: 0.08, results, browserErrors: errors }, null, 2));
} finally { await browser.close(); }
