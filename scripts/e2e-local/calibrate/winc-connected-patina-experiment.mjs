import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.WINC_EVIDENCE_DIR;
if (!evidence) throw new Error("Set WINC_EVIDENCE_DIR to the screenshot output directory");
await mkdir(evidence, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text());
  });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString(),
  })));
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");

  const results = [];
  for (const [code, key, look] of [
    ["WINC-ANTIQUE-BRASS", "antique-brass", "edgeAged"],
    ["WINC-ANTIQUE-COPPER", "antique-copper", "connectedFourier"],
    ["WINC-ANTIQUE-SILVER", "antique-silver", "edgeAged"],
  ]) {
    await page.locator(`[data-testid="calibration-finish"][data-code="${code}"]`).click();
    await page.waitForFunction(() => {
      const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
      return image?.complete && image.naturalWidth > 0;
    }, null, { timeout: 25000 });
    await page.getByRole("button", { name: "Compare A/B" }).click();
    const viewA = page.getByLabel("View A", { exact: true });
    if (await viewA.isDisabled()) assert.equal(await viewA.inputValue(), "shared", `${code} View A is already on the shared renderer`);
    else await viewA.selectOption("shared");
    await page.getByLabel("View B", { exact: true }).selectOption("shared");
    await page.getByRole("button", { name: /^(Save|Overwrite) A baseline$/ }).click();
    if (await page.getByRole("button", { name: "Advanced", exact: true }).getAttribute("aria-pressed") === "true") {
      await page.getByRole("button", { name: "Simple", exact: true }).click();
    }
    await page.getByLabel("Oxidation look", { exact: true }).selectOption(look);
    await page.getByRole("button", { name: "Advanced", exact: true }).click();
    await page.locator(".fl-group").filter({ hasText: "Oxidation and ageing" }).locator("summary").click();
    if (code === "WINC-ANTIQUE-COPPER") {
      await page.getByLabel("Connected pattern wavelength (estimated mm)", { exact: true }).fill("3.0");
      await page.getByLabel("Oxide material blend strength", { exact: true }).fill("0.32");
      await page.getByLabel("Oxidation boundary softness", { exact: true }).fill("0.16");
    } else {
      await page.getByLabel("Physical edge-band width (mm)", { exact: true }).fill("1.5");
    }
    await page.waitForFunction(() => ["A", "B"].every(side => {
      const view = document.querySelector(`[data-testid="coupon-${side}"]`);
      const canvas = view?.querySelector("canvas");
      return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState;
    }));
    const state = await Promise.all(["A", "B"].map(async side => JSON.parse(await page.locator(`[data-testid="coupon-${side}"]`).getAttribute("data-calibration-state"))));
    assert.deepEqual(state[0].recipe.conductorF0, state[1].recipe.conductorF0, `${code} retains conductor F0`);
    assert.equal(state[0].recipe.oxideCoverage, state[1].recipe.oxideCoverage, `${code} retains owner age/coverage`);
    assert.equal(state[0].recipe.patinaFieldModel, "organic", `${code} A preserves its original recipe`);
    assert.equal(state[1].recipe.patinaFieldModel, code === "WINC-ANTIQUE-COPPER" ? "connected" : "organic", `${code} B uses the selected common-renderer pattern`);
    if (code === "WINC-ANTIQUE-COPPER") {
      assert.ok(Math.abs(state[1].recipe.patinaMorphologyScale - (128 * (0.08 + 0.8 * state[1].recipe.patinaSpread) / Math.sqrt(60) / 3)) < 0.01);
      assert.equal(state[1].recipe.patinaMaterialBlend, 0.32);
    } else {
      assert.equal(state[1].recipe.patinaMask, "edge");
      assert.equal(state[1].recipe.patinaEdgeWidthMm, 1.5);
    }
    assert.equal(state[1].mapping, "radial", "the disc face uses physical radial millimetre mapping");
    const changedPixels = await page.evaluate(() => {
      const read = side => {
        const canvas = document.querySelector(`[data-testid="coupon-${side}"] canvas`);
        const scratch = document.createElement("canvas");
        scratch.width = canvas.width; scratch.height = canvas.height;
        const context = scratch.getContext("2d", { willReadFrequently: true });
        context.drawImage(canvas, 0, 0);
        return context.getImageData(0, 0, canvas.width, canvas.height).data;
      };
      const a = read("A"), b = read("B");
      let changed = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 6) changed++;
      return changed;
    });
    assert.ok(changedPixels > 500, `${code} A/B must show an observable oxidation pattern change; got ${changedPixels}`);
    await page.locator('[data-testid="coupon-A"]').screenshot({ path: path.join(evidence, `${key}-owner-start-disc.png`) });
    await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, `${key}-tuned-disc.png`) });
    await page.locator('[data-testid="calibration-reference-pane"]').screenshot({ path: path.join(evidence, `${key}-digital-reference.png`) });
    await page.screenshot({ path: path.join(evidence, `${key}-ab-workspace.png`) });
    await page.getByRole("button", { name: "Macro 8×" }).click();
    await page.waitForFunction(() => ["A", "B"].every(side => {
      const view = document.querySelector(`[data-testid="coupon-${side}"]`);
      const canvas = view?.querySelector("canvas");
      return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState;
    }));
    await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, `${key}-tuned-macro-8x.png`) });
    await page.getByRole("button", { name: "Exit Macro" }).click();
    await page.getByRole("button", { name: "Exit A/B" }).click();
    await page.getByRole("button", { name: "Clear baseline" }).click();
    results.push({ code, changedPixels, coverage: state[1].recipe.oxideCoverage, f0: state[1].recipe.conductorF0, browserErrors: errors.length });
  }
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  if (await page.getByRole("button", { name: "Advanced", exact: true }).getAttribute("aria-pressed") === "true") {
    await page.getByRole("button", { name: "Simple", exact: true }).click();
  }
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.getByLabel("Oxidation look", { exact: true }).selectOption("connectedFourier");
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("sphere");
  await page.waitForFunction(() => {
    const view = document.querySelector('[data-testid="coupon-B"]');
    const canvas = view?.querySelector("canvas");
    return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState;
  });
  const sphereState = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state"));
  assert.equal(sphereState.mapping, "volume");
  assert.equal(sphereState.recipe.patinaFieldModel, "connected");
  await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, "antique-copper-connected-sphere.png") });
  await page.getByRole("button", { name: "Macro 8×" }).click();
  await page.waitForFunction(() => {
    const view = document.querySelector('[data-testid="coupon-B"]');
    const canvas = view?.querySelector("canvas");
    return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState;
  });
  await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, "antique-copper-connected-sphere-macro-8x.png") });
  await page.getByRole("button", { name: "Exit Macro" }).click();
  assert.deepEqual(errors, [], `Browser/shader errors: ${errors.join(" | ")}`);
  await writeFile(path.join(evidence, "connected-patina-results.json"), JSON.stringify({
    renderer: "Three.js r162 / Chromium SwiftShader",
    geometry: "30 mm circular disc; physical radial mapping",
    curvedMapping: "Copper connected candidate also compiled on the product-local sphere volume mapping",
    lighting: "Neutral finish-match studio; shared A/B camera, exposure and environment",
    recipeChanges: "A retains selected owner start; B changes only the shared oxidation look/active Lab controls (Copper connected-field scale and blend; Brass/Silver edge width); no profile saved in this isolated browser",
    results,
  }, null, 2));
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser.close();
}
