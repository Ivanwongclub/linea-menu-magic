import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR;
if (!evidence) throw new Error("Set G1_EVIDENCE_DIR to the evidence output directory");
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
  await page.route("**/*", route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.addStyleTag({ content: ".fl-display-grid{display:block!important;height:450px!important;min-height:450px!important;flex:none!important}.fl-display-grid>.fl-views{display:grid!important;height:450px!important;min-height:450px!important;flex:none!important}.fl-view{height:450px!important;min-height:0!important}.fl-canvas{height:390px!important;min-height:0!important;flex:none!important}" });

  await page.locator('[data-testid="calibration-finish"][data-code="WINC-BRUSHED-NICKEL"]').click();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("cylinder");
  await page.getByLabel("Cylinder diameter", { exact: true }).selectOption("30");
  await page.getByLabel("Lighting", { exact: true }).selectOption("inspection");
  await page.getByText(/reduced neutral reflections help inspect directional brushing/i).waitFor();
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  await page.getByText(/axial linear brushing/i).waitFor();
  const waitFrame = () => page.waitForFunction(() => {
    const view = document.querySelector('[data-testid="coupon-B"]');
    const canvas = view?.querySelector("canvas");
    return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState;
  });
  const saveFrame = async (name) => {
    await waitFrame();
    const view = page.locator('[data-testid="coupon-B"]');
    const canvas = view.locator("canvas");
    await view.screenshot({ path: path.join(evidence, `${name}.png`) });
    return canvas.evaluate((source, key) => {
      const copy = document.createElement("canvas"); copy.width = source.width; copy.height = source.height;
      const context = copy.getContext("2d", { willReadFrequently: true }); context.drawImage(source, 0, 0);
      const image = context.getImageData(0, 0, copy.width, copy.height);
      window.brushedNickelFrames ??= {};
      window.brushedNickelFrames[key] = image;
      let count = 0, luminance = 0, luminanceSquared = 0, white = 0;
      for (let i = 0; i < image.data.length; i += 4) {
        const [r, g, b] = image.data.slice(i, i + 3);
        if (Math.abs(r - 36) + Math.abs(g - 36) + Math.abs(b - 38) < 8) continue;
        const y = .2126 * r + .7152 * g + .0722 * b;
        count++; luminance += y; luminanceSquared += y * y;
        if (y > 245) white++;
      }
      const mean = luminance / Math.max(1, count);
      return { width: source.width, height: source.height, materialPixels: count, meanLuminance: mean,
        luminanceStdDev: Math.sqrt(Math.max(0, luminanceSquared / Math.max(1, count) - mean ** 2)), nearWhiteFraction: white / Math.max(1, count) };
    }, name);
  };
  await page.getByLabel("Brush mode", { exact: true }).selectOption("off");
  const normalOff = await saveFrame("brushed-nickel-cylinder-normal-off");
  await page.getByLabel("Brush mode", { exact: true }).selectOption("linear");
  const normalOn = await saveFrame("brushed-nickel-cylinder-normal-linear");
  const compareFrames = (first, second) => page.evaluate(([firstKey, secondKey]) => {
    const a = window.brushedNickelFrames[firstKey];
    const b = window.brushedNickelFrames[secondKey];
    if (a.width !== b.width || a.height !== b.height) throw new Error("Brushing comparison dimensions differ");
    let changed = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 3) changed++;
    }
    return changed;
  }, [first, second]);
  const normalChangedPixels = await compareFrames("brushed-nickel-cylinder-normal-off", "brushed-nickel-cylinder-normal-linear");
  assert.ok(normalChangedPixels > 100, `linear brushing must affect the normal render; changed=${normalChangedPixels}`);
  await page.getByRole("button", { name: "Macro 8×" }).click();
  await page.getByRole("button", { name: "Exit Macro" }).waitFor();
  await page.waitForFunction(() => {
    const canvas = document.querySelector('[data-testid="coupon-B"] canvas');
    return canvas && JSON.parse(canvas.dataset.cameraPose).zoom === 8;
  });
  const macroOn = await saveFrame("brushed-nickel-cylinder-macro-linear");
  await page.getByLabel("Brush mode", { exact: true }).selectOption("off");
  const macroOff = await saveFrame("brushed-nickel-cylinder-macro-off");
  const macroChangedPixels = await compareFrames("brushed-nickel-cylinder-macro-off", "brushed-nickel-cylinder-macro-linear");
  assert.ok(macroChangedPixels > 100, `linear brushing must affect the cylinder macro render; changed=${macroChangedPixels}`);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ finish: "WINC-BRUSHED-NICKEL", geometry: "30 mm engineering cylinder", lighting: "directional inspection", macro: "8x", normal: { brushed: normalOn, unbrushed: normalOff, changedPixels: normalChangedPixels }, macroView: { brushed: macroOn, unbrushed: macroOff, changedPixels: macroChangedPixels }, browserErrors: errors, evidence }, null, 2));
} finally {
  await browser.close();
}
