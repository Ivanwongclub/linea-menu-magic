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
    return url.origin === new URL(base).origin || url.hostname === "images.squarespace-cdn.com" ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-BRIGHT-NICKEL"]').click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0;
  });
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  for (const [label, value] of [["Tone", 0.35], ["Anisotropy", 0.2]]) {
    const input = page.getByRole("spinbutton", { name: label, exact: true });
    await input.fill(String(value)); await input.blur();
  }
  const results = [];
  const geometry = "plate";
  await page.getByLabel("Preview geometry", { exact: true }).selectOption(geometry);
  for (const roughness of [0.12, 0.2, 0.32, 0.45]) {
    const roughnessInput = page.getByRole("spinbutton", { name: "Roughness", exact: true });
    await roughnessInput.fill(String(roughness)); await roughnessInput.blur();
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      return root?.querySelector("canvas")?.dataset.calibrationFrame === root?.dataset.calibrationState;
    });
    const canvas = page.locator('[data-testid="coupon-B"] canvas');
    const metrics = await canvas.evaluate(source => {
      const sample = document.createElement("canvas"); sample.width = source.width; sample.height = source.height;
      const context = sample.getContext("2d", { willReadFrequently: true }); context.drawImage(source, 0, 0);
      const { data } = context.getImageData(0, 0, source.width, source.height);
      const luminance = [], rgb = [0, 0, 0]; let count = 0, nearWhite = 0, nearBlack = 0;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = data.slice(i, i + 3);
        if (Math.abs(r - 36) + Math.abs(g - 36) + Math.abs(b - 38) < 12) continue;
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        rgb[0] += r; rgb[1] += g; rgb[2] += b; luminance.push(l); count++;
        if (l >= 245) nearWhite++;
        if (l <= 24) nearBlack++;
      }
      luminance.sort((a, b) => a - b);
      return {
        meanRgb: rgb.map(v => Number((v / count).toFixed(1))),
        medianLuminance: Number(luminance[Math.floor(count / 2)].toFixed(1)),
        nearWhitePercent: Number((nearWhite / count * 100).toFixed(1)),
        nearBlackPercent: Number((nearBlack / count * 100).toFixed(1)),
      };
    });
    const capture = path.join(evidence, `bright-nickel-plate-roughness-${roughness}-1440x900.png`);
    await page.screenshot({ path: capture, fullPage: true });
    const candidate = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe;
    assert.deepEqual([candidate.tone, candidate.roughness, candidate.anisotropy], [0.35, roughness, 0.2]);
    assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline);
    results.push({ geometry, metrics, screenshot: capture, candidate, baselinePreserved: true });
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: "PASS", finish: "Bright Nickel", reference: "Fiona McDonald online digital appearance target", lighting: "balanced neutral studio", exposure: 0.92, geometry: "rounded rectangular plate", tone: 0.35, anisotropy: 0.2, results, browserErrors: errors }, null, 2));
} finally { await browser.close(); }
