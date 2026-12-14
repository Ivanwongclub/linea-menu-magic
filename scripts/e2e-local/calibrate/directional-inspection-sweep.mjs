import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR;
const finishCode = process.env.G1_FINISH_CODE ?? "WINC-BRIGHT-NICKEL";
const sweepOnly = process.env.G1_SWEEP_ONLY === "1";
const lightingModes = process.env.G1_LIGHTING_MODES
  ? process.env.G1_LIGHTING_MODES.split(",").map(mode => mode.trim()).filter(Boolean)
  : process.env.G1_LIGHTING_MODE ? [process.env.G1_LIGHTING_MODE] : ["direction", "inspection"];
const lightIntensity = Number(process.env.G1_LIGHT_INTENSITY ?? 350);
if (evidence) await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text()); });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({ status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString() })));
  await page.route("**/*", route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.addStyleTag({ content: ".fl-views{flex:none!important;height:480px!important}.fl-view{min-height:0!important}.fl-canvas{height:420px!important;min-height:0!important;flex:none!important}" });
  await page.locator('[data-testid="coupon-B"] canvas').waitFor();
  await page.getByLabel("Lighting", { exact: true }).selectOption("inspection");
  await page.locator(`[data-testid="calibration-finish"][data-code="${finishCode}"]`).click();
  const setNumber = async (label, value) => {
    const input = page.locator(".fl-number").filter({ hasText: label }).locator('input[type="number"]');
    await input.evaluate(element => { const group = element.closest("details"); if (group) group.open = true; });
    await input.fill(String(value));
    await input.blur();
  };
  await setNumber("Inspection light elevation (°)", 40);
  await setNumber("Inspection light intensity (350 = 1)", lightIntensity);
  const capture = async (name) => {
    const view = page.locator('[data-testid="coupon-B"]');
    const canvas = view.locator("canvas");
    await page.waitForFunction(() => { const view = document.querySelector('[data-testid="coupon-B"]'); const canvas = view?.querySelector("canvas"); return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState; });
    if (evidence) await view.screenshot({ path: path.join(evidence, `${name}.png`) });
    return canvas.evaluate(source => {
      const scratch = document.createElement("canvas"); scratch.width = source.width; scratch.height = source.height;
      const context = scratch.getContext("2d", { willReadFrequently: true }); context.drawImage(source, 0, 0);
      const { data, width, height } = context.getImageData(0, 0, source.width, source.height);
      let count = 0, red = 0, green = 0, blue = 0, luminance = 0, black = 0, white = 0, luminanceSquared = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (Math.abs(r - 36) + Math.abs(g - 36) + Math.abs(b - 38) < 8) continue;
        const y = .2126 * r + .7152 * g + .0722 * b;
        count++; red += r; green += g; blue += b; luminance += y; luminanceSquared += y * y;
        if (y < 25) black++;
        if (y > 245) white++;
      }
      const meanLuminance = luminance / Math.max(1, count);
      return { width, height, objectPixels: count, meanObjectRGB: [red, green, blue].map(channel => channel / Math.max(1, count)), redBlueDelta: (red - blue) / Math.max(1, count), meanObjectLuminance: meanLuminance, objectLuminanceStdDev: Math.sqrt(Math.max(0, luminanceSquared / Math.max(1, count) - meanLuminance ** 2)), nearBlackFraction: black / Math.max(1, count), nearWhiteFraction: white / Math.max(1, count) };
    });
  };
  const sweep = [];
  for (const geometry of ["disc", "sphere"]) {
    await page.getByLabel("Preview geometry", { exact: true }).selectOption(geometry);
    for (const lighting of lightingModes) {
      await page.getByLabel("Lighting", { exact: true }).selectOption(lighting);
      const azimuths = lighting === "studio" || lighting === "balanced" ? [null] : [0, 45, 90, 135, 180, 225, 270, 315];
      for (const azimuth of azimuths) {
        if (azimuth !== null) await setNumber("Inspection light azimuth (°)", azimuth);
        sweep.push({ geometry, lighting, azimuth, ...(await capture(`${finishCode}-${lighting}-${geometry}-${azimuth ?? "base"}`)) });
      }
    }
  }
  assert.deepEqual(errors, []);
  const minimum = Math.min(...sweep.map(result => result.meanObjectLuminance));
  const maximumBlack = Math.max(...sweep.map(result => result.nearBlackFraction));
  assert.ok(sweep.every(result => result.objectPixels > 0), "every inspection preview must contain visible material pixels");
  if (finishCode.includes("NICKEL")) assert.ok(maximumBlack < 0.02, "the inspection sweep must not make the nickel surface predominantly near-black");
  const summary = Object.fromEntries(lightingModes.flatMap(lighting => ["disc", "sphere"].map(geometry => {
    const values = sweep.filter(result => result.lighting === lighting && result.geometry === geometry);
    return [`${lighting}-${geometry}`, { minMeanObjectLuminance: Math.min(...values.map(result => result.meanObjectLuminance)), maxMeanObjectLuminance: Math.max(...values.map(result => result.meanObjectLuminance)), maxNearBlackFraction: Math.max(...values.map(result => result.nearBlackFraction)), minStdDev: Math.min(...values.map(result => result.objectLuminanceStdDev)), maxStdDev: Math.max(...values.map(result => result.objectLuminanceStdDev)) }];
  })));
  const representativePreviews = [];
  if (!sweepOnly) {
    await setNumber("Inspection light azimuth (°)", 225);
    for (const code of ["WINC-SHINY-LIGHT-GOLD", "WINC-BRIGHT-NICKEL", "WINC-GUNMETAL", "WINC-ROSE-GOLD", "WINC-ANTIQUE-BRASS", "WINC-ANTIQUE-COPPER", "WINC-ANTIQUE-SILVER", "WINC-BRUSHED-NICKEL", "WINC-MATT-BLACK", "WINC-PEARL-NICKEL"]) {
      await page.locator(`[data-testid="calibration-finish"][data-code="${code}"]`).click();
      for (const geometry of ["disc", "sphere"]) {
        await page.getByLabel("Preview geometry", { exact: true }).selectOption(geometry);
        for (const lighting of ["direction", "inspection"]) {
          await page.getByLabel("Lighting", { exact: true }).selectOption(lighting);
          representativePreviews.push({ code, geometry, lighting, ...(await capture(`representative-${code}-${geometry}-${lighting}`)) });
        }
      }
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel("Lighting", { exact: true }).selectOption("inspection");
  await page.waitForFunction(() => document.documentElement.scrollWidth <= 390);
  const mobileWidth = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
  if (evidence) await page.screenshot({ path: path.join(evidence, "lab-mobile-390x844.png"), fullPage: true });
  console.log(JSON.stringify({ finishCode, lightingModes, lightIntensity, sweep, summary, representativePreviews, minimumMeanObjectLuminance: minimum, maximumNearBlackFraction: maximumBlack, mobileWidth, browserErrors: errors, evidence: evidence ?? null }, null, 2));
} finally { await browser.close(); }
