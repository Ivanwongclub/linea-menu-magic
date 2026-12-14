import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.WINC_EVIDENCE_DIR;
if (!evidence) throw new Error("Set WINC_EVIDENCE_DIR to the evidence output directory");
await mkdir(evidence, { recursive: true });

const fixtures = [
  ["WINC-ANTIQUE-SILVER", 0.60],
  ["WINC-ANTIQUE-COPPER", 0.44],
];
const geometries = ["disc", "cylinder"];
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });

const pixels = locator => locator.evaluate(canvas => {
  const sample = document.createElement("canvas");
  sample.width = canvas.width;
  sample.height = canvas.height;
  const context = sample.getContext("2d", { willReadFrequently: true });
  context.drawImage(canvas, 0, 0);
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
  return { rgba: Array.from(data), width, height };
});
const compare = (a, b) => {
  assert.deepEqual([a.width, a.height], [b.width, b.height]);
  let changedPixels = 0;
  let maxChannelDelta = 0;
  for (let i = 0; i < a.rgba.length; i += 4) {
    let delta = 0;
    for (let channel = 0; channel < 3; channel += 1) delta = Math.max(delta, Math.abs(a.rgba[i + channel] - b.rgba[i + channel]));
    if (delta > 1) changedPixels += 1;
    maxChannelDelta = Math.max(maxChannelDelta, delta);
  }
  return { changedPixels, maxChannelDelta };
};

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text());
  });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all",
    consent: { necessary: true, analytics: false, marketing: false, functional: false },
    savedAt: new Date().toISOString(),
  })));
  await page.route("**/*", route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const preview = page.locator('[data-testid="coupon-B"]');
  const canvas = preview.locator("canvas");
  const waitForFrame = () => page.waitForFunction(() => {
    const root = document.querySelector('[data-testid="coupon-B"]');
    return root?.querySelector("canvas")?.dataset.calibrationFrame === root.dataset.calibrationState;
  });
  const setMask = async mask => {
    await page.getByLabel("Patina distribution", { exact: true }).selectOption(mask);
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      if (!root || root.querySelector("canvas")?.dataset.calibrationFrame !== root.dataset.calibrationState) return false;
      return JSON.parse(root.dataset.calibrationState).recipe.patinaMask === expected;
    }, mask);
  };

  const result = [];
  for (const [id, age] of fixtures) {
    await page.locator(`[data-testid="calibration-finish"][data-code="${id}"]`).click();
    const recipe = JSON.parse(await preview.getAttribute("data-calibration-state")).recipe;
    assert.equal(recipe.oxideCoverage, age);
    for (const geometry of geometries) {
      await page.getByLabel("Preview geometry", { exact: true }).selectOption(geometry);
      await setMask("uniform");
      const uniform = await pixels(canvas);
      await setMask("edge");
      const edge = await pixels(canvas);
      const response = compare(uniform, edge);
      assert.ok(response.changedPixels > 1000 && response.maxChannelDelta > 5,
        `${id} edge mask should reach ${geometry}: ${JSON.stringify(response)}`);
      if (geometry === "cylinder") {
        await preview.screenshot({ path: path.join(evidence, `${id}-edge-mask-cylinder.png`) });
      }
      const item = { id, geometry, age, uniformVsEdge: response };
      result.push(item);
      console.log(JSON.stringify(item));
    }
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ fixtures: fixtures.length, geometries, result, browserErrors: errors, evidence }, null, 2));
} finally {
  await browser.close();
}
