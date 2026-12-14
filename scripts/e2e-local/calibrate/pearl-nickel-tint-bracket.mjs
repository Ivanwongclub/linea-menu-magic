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
  page.on("console", message => { if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text()); });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString(),
  })));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin || url.hostname === "croft.co.uk" ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-PEARL-NICKEL"]').click();
  await page.getByTestId("load-curated-reference").click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0;
  });
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("sphere");
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const colour = page.getByRole("textbox", { name: "Reflectance tint", exact: true });
  const colours = [
    { name: "cool", hex: "#F5F8FF" },
    { name: "standard", hex: "#FFFFFF" },
    { name: "warm", hex: "#FFF8EC" },
  ];
  const results = [];
  const readFrame = async () => {
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      return root?.querySelector("canvas")?.dataset.calibrationFrame === root?.dataset.calibrationState;
    });
    return page.locator('[data-testid="coupon-B"] canvas').evaluate(canvas => {
      const sample = document.createElement("canvas"); sample.width = canvas.width; sample.height = canvas.height;
      const context = sample.getContext("2d", { willReadFrequently: true }); context.drawImage(canvas, 0, 0);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      let count = 0; const rgb = [0, 0, 0];
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = data.slice(i, i + 3);
        if (Math.abs(r - 36) + Math.abs(g - 36) + Math.abs(b - 38) < 12) continue;
        rgb[0] += r; rgb[1] += g; rgb[2] += b; count++;
      }
      return { meanRgb: rgb.map(value => Number((value / count).toFixed(2))), pixels: count };
    });
  };
  for (const { name, hex } of colours) {
    await colour.fill(hex); await colour.blur();
    const recipe = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe;
    assert.equal(recipe.baseColour, hex);
    assert.equal(recipe.conductorF0[0], 0.66);
    assert.equal(recipe.pearlAmount, 0, "no unsupported interference effect is introduced");
    const metrics = await readFrame();
    const screenshot = path.join(evidence, `pearl-nickel-${name}-tint-sphere-1440x900.png`);
    await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });
    results.push({ name, hex, metrics, screenshot });
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: "PASS", finish: "Pearl Nickel", reference: "Croft 6410 selected digital appearance target", geometry: "sphere", lighting: "Neutral finish-match studio", exposure: 0.92, recipeIdentity: "owner conductor F0 and pearl response unchanged", results, browserErrors: errors }, null, 2));
} finally {
  await browser.close();
}
