import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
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
  await page.getByRole("button", { name: "Front view" }).click();
  await page.getByRole("button", { name: "Advanced" }).click();

  const setNumber = async (label, value) => {
    const input = page.getByLabel(label, { exact: true });
    await input.evaluate(element => { const group = element.closest("details"); if (group) group.open = true; });
    await input.fill(String(value));
    await input.blur();
  };
  const readMaterial = async () => {
    await page.waitForFunction(() => {
      const view = document.querySelector('[data-testid="coupon-B"]');
      const canvas = view?.querySelector("canvas");
      return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState;
    });
    return page.locator('[data-testid="coupon-B"] canvas').evaluate(canvas => {
      const sample = document.createElement("canvas");
      sample.width = canvas.width;
      sample.height = canvas.height;
      const context = sample.getContext("2d", { willReadFrequently: true });
      context.drawImage(canvas, 0, 0);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      const centre = (Math.floor(canvas.height / 2) * canvas.width + Math.floor(canvas.width / 2)) * 4;
      const centreRgb = Array.from(data.slice(centre, centre + 3));
      const luminance = [];
      let nearWhite = 0, pixels = 0;
      for (let index = 0; index < data.length; index += 4) {
        const [red, green, blue] = data.slice(index, index + 3);
        if (Math.abs(red - 36) + Math.abs(green - 36) + Math.abs(blue - 38) < 12) continue;
        const value = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
        luminance.push(value);
        if (value >= 245) nearWhite += 1;
        pixels += 1;
      }
      luminance.sort((a, b) => a - b);
      return {
        centreRgb,
        centreLuminance: Number((0.2126 * centreRgb[0] + 0.7152 * centreRgb[1] + 0.0722 * centreRgb[2]).toFixed(1)),
        medianLuminance: Number(luminance[Math.floor(pixels / 2)].toFixed(1)),
        nearWhitePercent: Number((100 * nearWhite / pixels).toFixed(1)),
      };
    });
  };

  const results = [];
  for (const lighting of ["balanced", "studio"]) {
    await page.getByLabel("Lighting", { exact: true }).selectOption(lighting);
    for (const geometry of ["disc", "sphere"]) {
      await page.getByLabel("Preview geometry", { exact: true }).selectOption(geometry);

      // Neutral dielectric response target: #808080, metalness 0, roughness 0.3.
      await page.locator('[data-testid="calibration-finish"][data-code="WINC-MATT-BLACK"]').click();
      await page.getByLabel("Base colour", { exact: true }).fill("#808080");
      await setNumber("Metalness", 0);
      await setNumber("Roughness", 0.3);
      await page.waitForFunction(() => {
        const recipe = JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).recipe;
        return recipe.baseColour === "#808080" && recipe.metalness === 0 && recipe.roughness === 0.3;
      });
      const dielectric = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe;
      assert.equal(dielectric.baseColour, "#808080");
      assert.equal(dielectric.metalness, 0);
      assert.equal(dielectric.roughness, 0.3);
      results.push({ fixture: "neutral-gray-dielectric", geometry, lighting, baseColour: dielectric.baseColour, metalness: dielectric.metalness, roughness: dielectric.roughness, ...await readMaterial() });

      // High-F0 silver proxy: the actual shared silver F0, with patina and brush removed.
      await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-SILVER"]').click();
      await setNumber("Oxidation coverage", 0);
      await page.getByLabel("Brush mode", { exact: true }).selectOption("off");
      await setNumber("Roughness", 0.1);
      await setNumber("Tone", 0);
      await page.waitForFunction(() => {
        const recipe = JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).recipe;
        return recipe.oxideCoverage === 0 && recipe.brushMode === "off" && recipe.roughness === 0.1 && recipe.tone === 0;
      });
      const silver = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe;
      assert.deepEqual(silver.conductorF0, [0.972, 0.96, 0.915]);
      results.push({ fixture: "high-F0-polished-silver-proxy", geometry, lighting, conductorF0: silver.conductorF0, roughness: silver.roughness, ...await readMaterial() });
    }
  }
  assert.equal(results.length, 8);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ results, browserErrors: errors }, null, 2));
} finally {
  await browser.close();
}
