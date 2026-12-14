import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.WINC_EVIDENCE_DIR;
if (!evidence) throw new Error("Set WINC_EVIDENCE_DIR to the screenshot output directory");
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
    const referenceHost = ["ahbrass.co.uk", "metaloffcuts.co.uk"].some(host => url.hostname === host || url.hostname.endsWith(`.${host}`));
    return url.origin === new URL(base).origin || referenceHost || url.protocol === "data:" ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");

  const results = [];
  for (const [code, key] of [
    ["WINC-ANTIQUE-BRASS", "antique-brass"],
    ["WINC-ANTIQUE-COPPER", "antique-copper"],
    ["WINC-ANTIQUE-SILVER", "antique-silver"],
  ]) {
    await page.locator(`[data-testid="calibration-finish"][data-code="${code}"]`).click();
    await page.waitForFunction(() => {
      const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
      return image?.complete && image.naturalWidth > 0;
    }, null, { timeout: 20000 });
    await page.getByRole("button", { name: /^(Save|Overwrite) A baseline$/ }).click();
    await page.getByRole("button", { name: "Exit A/B" }).waitFor();
    await page.getByRole("button", { name: "Simple", exact: true }).click();
    await page.getByLabel("Oxidation look", { exact: true }).selectOption("softIslands");
    await page.waitForFunction(() => ["A", "B"].every(side => {
      const view = document.querySelector(`[data-testid="coupon-${side}"]`);
      const canvas = view?.querySelector("canvas");
      return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState;
    }));

    const state = await Promise.all(["A", "B"].map(async side => JSON.parse(await page.locator(`[data-testid="coupon-${side}"]`).getAttribute("data-calibration-state"))));
    assert.equal(state[0].recipe.oxideCoverage, state[1].recipe.oxideCoverage, `${code} keeps owner Age coverage`);
    assert.deepEqual(state[0].recipe.conductorF0, state[1].recipe.conductorF0, `${code} keeps conductor F0`);
    assert.equal(state[0].recipe.roughness, state[1].recipe.roughness, `${code} keeps metal roughness`);
    assert.equal(state[1].recipe.patinaFieldModel, "islands");
    assert.equal(state[1].recipe.patinaMorphologyScale, 0.75);

    const changed = await page.evaluate(() => {
      const read = side => {
        const canvas = document.querySelector(`[data-testid="coupon-${side}"] canvas`);
        const scratch = document.createElement("canvas");
        scratch.width = canvas.width; scratch.height = canvas.height;
        const context = scratch.getContext("2d", { willReadFrequently: true });
        context.drawImage(canvas, 0, 0);
        return context.getImageData(0, 0, canvas.width, canvas.height).data;
      };
      const a = read("A"), b = read("B");
      let count = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 6) count += 1;
      }
      return count;
    });
    assert.ok(changed > 1000, `${code} island model must visibly change the actual renderer; got ${changed}`);
    await page.locator('[data-testid="coupon-A"]').screenshot({ path: path.join(evidence, `${key}-owner-start.png`) });
    await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, `${key}-soft-islands.png`) });
    await page.locator('[data-testid="calibration-reference-pane"]').screenshot({ path: path.join(evidence, `${key}-online-reference.png`) });
    await page.screenshot({ path: path.join(evidence, `${key}-ab-workspace.png`) });

    await page.getByRole("button", { name: "Exit A/B" }).click();
    await page.getByLabel("Preview geometry", { exact: true }).selectOption("sphere");
    await page.getByRole("button", { name: "Compare A/B" }).click();
    await page.waitForFunction(() => ["A", "B"].every(side => {
      const view = document.querySelector(`[data-testid="coupon-${side}"]`);
      const canvas = view?.querySelector("canvas");
      return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState;
    }));
    const sphereStates = await Promise.all(["A", "B"].map(async side => JSON.parse(await page.locator(`[data-testid="coupon-${side}"]`).getAttribute("data-calibration-state"))));
    assert.equal(sphereStates[1].mapping, "volume", `${code} sphere uses product-local volume mapping`);
    assert.equal(sphereStates[1].recipe.patinaFieldModel, "islands");
    const sphereChanged = await page.evaluate(() => {
      const read = side => {
        const canvas = document.querySelector(`[data-testid="coupon-${side}"] canvas`);
        const scratch = document.createElement("canvas");
        scratch.width = canvas.width; scratch.height = canvas.height;
        const context = scratch.getContext("2d", { willReadFrequently: true });
        context.drawImage(canvas, 0, 0);
        return context.getImageData(0, 0, canvas.width, canvas.height).data;
      };
      const a = read("A"), b = read("B");
      let count = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 6) count += 1;
      }
      return count;
    });
    assert.ok(sphereChanged > 1000, `${code} islands map through the curved volume renderer`);
    await page.locator('[data-testid="coupon-A"]').screenshot({ path: path.join(evidence, `${key}-sphere-owner-start.png`) });
    await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, `${key}-sphere-soft-islands.png`) });
    results.push({ code, coverage: state[1].recipe.oxideCoverage, fieldModel: state[1].recipe.patinaFieldModel, detail: state[1].recipe.patinaDetail, morphology: state[1].recipe.patinaMorphology, scale: state[1].recipe.patinaMorphologyScale, discChangedPixels: changed, sphereChangedPixels: sphereChanged });

    await page.getByRole("button", { name: "Exit A/B" }).click();
    await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: "PASS", geometry: "30 mm disc and product-local sphere", lighting: "Balanced shared neutral studio", fixedInputs: ["owner Age coverage", "F0", "metal roughness", "camera", "exposure"], results, browserErrors: errors, evidence }, null, 2));
} finally {
  await browser.close();
}
