import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR;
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
  await page.locator('[data-testid="calibration-finish"][data-code="CYC-0109"]').click();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("sphere");
  await page.getByLabel("Lighting", { exact: true }).selectOption("studio");
  const setNumber = async (label, value) => {
    const input = page.locator(".fl-number").filter({ hasText: label }).locator('input[type="number"]');
    await input.evaluate(element => { const group = element.closest("details"); if (group) group.open = true; });
    await input.fill(String(value));
    await input.blur();
  };
  const getNumber = async label => Number(await page.locator(".fl-number").filter({ hasText: label }).locator('input[type="number"]').inputValue());
  await setNumber("Orbit pitch", 0);
  const capture = async (name) => {
    const view = page.locator('[data-testid="coupon-B"]');
    const canvas = view.locator("canvas");
    await page.waitForFunction(() => { const view = document.querySelector('[data-testid="coupon-B"]'); const canvas = view?.querySelector("canvas"); return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState; });
    if (evidence) await view.screenshot({ path: path.join(evidence, `${name}.png`) });
    return canvas.evaluate((source, frameName) => {
      const scratch = document.createElement("canvas"); scratch.width = source.width; scratch.height = source.height;
      const context = scratch.getContext("2d", { willReadFrequently: true }); context.drawImage(source, 0, 0);
      const { data, width, height } = context.getImageData(0, 0, source.width, source.height);
      let count = 0, luminance = 0, saturation = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (Math.abs(r - 36) + Math.abs(g - 36) + Math.abs(b - 38) < 8) continue;
        count++;
        luminance += .2126 * r + .7152 * g + .0722 * b;
        saturation += Math.max(r, g, b) - Math.min(r, g, b);
      }
      window.pearlFrames ??= {};
      window.pearlFrames[frameName] = { data, width, height };
      return { width, height, objectPixels: count, meanObjectLuminance: luminance / count, meanObjectChannelSpread: saturation / count };
    }, name);
  };
  const compare = (a, b) => page.evaluate(([firstName, secondName]) => {
    const first = window.pearlFrames[firstName], second = window.pearlFrames[secondName];
    if (!first || !second || first.width !== second.width || first.height !== second.height) throw new Error("Pearl comparison frames must share dimensions");
    let changed = 0, delta = 0, compared = 0;
    for (let i = 0; i < first.data.length; i += 4) {
      if (Math.abs(first.data[i]-36)+Math.abs(first.data[i+1]-36)+Math.abs(first.data[i+2]-38) < 8) continue;
      compared++;
      const d = Math.abs(first.data[i]-second.data[i])+Math.abs(first.data[i+1]-second.data[i+1])+Math.abs(first.data[i+2]-second.data[i+2]);
      delta += d; if (d > 3) changed++;
    }
    return { comparedPixels: compared, changedPixels: changed, meanRgbDelta: delta / (compared * 3) };
  }, [a, b]);
  const angles = [0, 60, 120, 180, 240, 300];
  assert.equal(await getNumber("Pearl response (experimental)"), 0.8, "the experimental Pearl White start should use the evaluated response");
  assert.equal(await getNumber("Film thickness (nm)"), 500, "the experimental Pearl White start should use the evaluated film thickness");
  const presetViews = [];
  for (const yaw of [0, 120, 240]) {
    await setNumber("Orbit yaw", yaw);
    presetViews.push({ yaw, ...(await capture(`pearl-preset-yaw-${yaw}`)) });
  }
  const amountSweep = [];
  for (const amount of [0, .15, .4, .8]) {
    await setNumber("Pearl response (experimental)", amount);
    for (const yaw of angles) {
      await setNumber("Orbit yaw", yaw);
      amountSweep.push({ amount, yaw, ...(await capture(`pearl-amount-${String(amount).replace(".", "")}-yaw-${yaw}`)) });
    }
  }
  const amountDeltas = [];
  for (const amount of [.15, .4, .8]) {
    const byYaw = [];
    for (const yaw of angles) byYaw.push({ yaw, ...(await compare(`pearl-amount-0-yaw-${yaw}`, `pearl-amount-${String(amount).replace(".", "")}-yaw-${yaw}`)) });
    amountDeltas.push({ amount, byYaw });
  }
  await setNumber("Pearl response (experimental)", .4);
  await setNumber("Orbit yaw", 60);
  const thicknessSweep = [];
  for (const thickness of [100, 250, 500, 750, 1000]) {
    await setNumber("Film thickness (nm)", thickness);
    thicknessSweep.push({ thickness, ...(await capture(`pearl-thickness-${thickness}-yaw-60`)) });
  }
  const thicknessDeltas = [];
  for (const thickness of [100, 500, 750, 1000]) thicknessDeltas.push({ thickness, ...(await compare("pearl-thickness-250-yaw-60", `pearl-thickness-${thickness}-yaw-60`)) });
  await setNumber("Film thickness (nm)", 250);
  const iorSweep = [];
  for (const ior of [1.0, 1.3, 1.5, 1.8, 2.333]) {
    await setNumber("Film IOR", ior);
    iorSweep.push({ ior, ...(await capture(`pearl-ior-${String(ior).replace(".", "")}-yaw-60`)) });
  }
  const iorDeltas = [];
  for (const ior of [1.0, 1.5, 1.8, 2.333]) iorDeltas.push({ ior, ...(await compare("pearl-ior-13-yaw-60", `pearl-ior-${String(ior).replace(".", "")}-yaw-60`)) });
  await setNumber("Pearl response (experimental)", .8);
  await setNumber("Film IOR", 1.3);
  await setNumber("Film thickness (nm)", 250);
  const amount08Thickness = [];
  for (const thickness of [100, 250, 500, 750, 1000]) {
    await setNumber("Film thickness (nm)", thickness);
    amount08Thickness.push({ thickness, ...(await capture(`pearl-amount-08-thickness-${thickness}-yaw-60`)) });
  }
  const amount08ThicknessDeltas = [];
  for (const thickness of [100, 500, 750, 1000]) amount08ThicknessDeltas.push({ thickness, ...(await compare("pearl-amount-08-thickness-250-yaw-60", `pearl-amount-08-thickness-${thickness}-yaw-60`)) });
  await setNumber("Film thickness (nm)", 500);
  const roughnessSweep = [];
  for (const roughness of [.1, .15, .3, .45, .65]) {
    await setNumber("Roughness", roughness);
    roughnessSweep.push({ roughness, ...(await capture(`pearl-amount-08-thickness-500-roughness-${String(roughness).replace(".", "")}-yaw-60`)) });
  }
  const roughnessDeltas = [];
  for (const roughness of [.1, .15, .45, .65]) roughnessDeltas.push({ roughness, ...(await compare("pearl-amount-08-thickness-500-roughness-03-yaw-60", `pearl-amount-08-thickness-500-roughness-${String(roughness).replace(".", "")}-yaw-60`)) });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ presetViews, amountSweep, amountDeltas, thicknessSweep, thicknessDeltas, iorSweep, iorDeltas, amount08Thickness, amount08ThicknessDeltas, roughnessSweep, roughnessDeltas, browserErrors: errors, evidence: evidence ?? null }, null, 2));
} finally { await browser.close(); }
