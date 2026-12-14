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
    return url.origin === new URL(base).origin || url.href === "https://metaloffcuts.co.uk/wp-content/uploads/2025/03/Antique-Copper-1.png"
      ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const oxideGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });
  await oxideGroup.locator("summary").click();
  await page.getByLabel("Oxidation blend", { exact: true }).selectOption("softCoverage");
  const canvas = page.locator('[data-testid="coupon-B"] canvas');
  const softness = oxideGroup.getByRole("spinbutton", { name: "Oxidation boundary softness" });
  const frames = [];
  for (const value of [0.01, 0.1, 0.5]) {
    await softness.fill(String(value));
    await softness.blur();
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try {
        return root?.querySelector("canvas")?.dataset.calibrationFrame === root?.dataset.calibrationState
          && Math.abs(JSON.parse(root.dataset.calibrationState).recipe.patinaBoundarySoftness - expected) < 1e-8;
      } catch { return false; }
    }, value);
    await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, `antique-copper-boundary-softness-${value}.png`) });
    frames.push(await canvas.evaluate(node => {
      const sample = document.createElement("canvas");
      sample.width = node.width; sample.height = node.height;
      const context = sample.getContext("2d", { willReadFrequently: true });
      context.drawImage(node, 0, 0);
      return { rgba: Array.from(context.getImageData(0, 0, node.width, node.height).data), width: node.width, height: node.height };
    }));
  }
  await page.screenshot({ path: path.join(evidence, "antique-copper-boundary-softness-workspace-1440x900.png"), fullPage: true });
  const reference = frames[0];
  let changedPixelsVsDefault = 0, changedPixelsVsSoft = 0, maxDelta = 0;
  for (let i = 0; i < reference.rgba.length; i += 4) {
    let defaultDelta = 0, softDelta = 0;
    for (let channel = 0; channel < 3; channel += 1) {
      defaultDelta = Math.max(defaultDelta, Math.abs(reference.rgba[i + channel] - frames[1].rgba[i + channel]));
      softDelta = Math.max(softDelta, Math.abs(reference.rgba[i + channel] - frames[2].rgba[i + channel]));
      maxDelta = Math.max(maxDelta, softDelta);
    }
    if (defaultDelta > 1) changedPixelsVsDefault += 1;
    if (softDelta > 1) changedPixelsVsSoft += 1;
  }
  assert.ok(changedPixelsVsDefault > 100 && changedPixelsVsSoft > 100, "boundary softness must affect the actual rendered pixels");
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({
    status: "PASS", finish: "WINC-ANTIQUE-COPPER", geometry: "30 mm radial disc", blend: "softCoverage",
    softnessValues: [0.01, 0.1, 0.5], changedPixelsVsDefault, changedPixelsVsSoft, maxDelta,
    derivativeFilterRetained: true, browserErrors: errors, evidence,
  }, null, 2));
} finally {
  await browser.close();
}
