import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const environmentVariant = process.env.G1_ENV_VARIANT ?? "current";
const environmentOverrides = {
  "narrow-low": [
    ["surround: 0.32", "surround: 0.12"], ["widthDeg: 95", "widthDeg: 55"], ["heightDeg: 78", "heightDeg: 38"],
    ["widthDeg: 110", "widthDeg: 70"], ["heightDeg: 105", "heightDeg: 55"],
    ["widthDeg: 110", "widthDeg: 75"], ["heightDeg: 18", "heightDeg: 12"],
  ],
  "mid-neutral": [
    ["surround: 0.32", "surround: 0.2"], ["widthDeg: 95", "widthDeg: 75"], ["heightDeg: 78", "heightDeg: 60"],
    ["widthDeg: 110", "widthDeg: 90"], ["heightDeg: 105", "heightDeg: 82"],
    ["widthDeg: 110", "widthDeg: 95"], ["heightDeg: 18", "heightDeg: 14"],
  ],
};
if (environmentVariant !== "current" && !environmentOverrides[environmentVariant]) {
  throw new Error(`Unknown G1_ENV_VARIANT: ${environmentVariant}`);
}
const codes = [
  "WINC-SHINY-LIGHT-GOLD", "WINC-BRIGHT-NICKEL", "WINC-GUNMETAL", "WINC-ROSE-GOLD",
  "WINC-ANTIQUE-BRASS", "WINC-ANTIQUE-COPPER", "WINC-ANTIQUE-SILVER", "WINC-BRUSHED-NICKEL",
  "WINC-MATT-BLACK", "WINC-PEARL-NICKEL",
];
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
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (environmentVariant !== "current" && url.pathname.endsWith("/src/features/editor/lib/studioEnvironment.ts")) {
      const response = await route.fetch();
      let body = await response.text();
      for (const [from, to] of environmentOverrides[environmentVariant]) {
        if (!body.includes(from)) throw new Error(`PMREM test override could not find: ${from}`);
        body = body.replace(from, to);
      }
      await route.fulfill({ response, body });
      return;
    }
    if (url.origin === new URL(base).origin) return route.continue();
    return route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();

  const results = [];
  for (const geometry of ["disc", "sphere"]) {
    await page.getByLabel("Preview geometry", { exact: true }).selectOption(geometry);
    for (const lighting of ["balanced", "studio"]) {
      await page.getByLabel("Lighting", { exact: true }).selectOption(lighting);
      for (const code of codes) {
        await page.locator(`[data-testid="calibration-finish"][data-code="${code}"]`).click();
        await page.waitForFunction(() => {
          const view = document.querySelector('[data-testid="coupon-B"]');
          const canvas = view?.querySelector("canvas");
          return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState;
        });
        const metrics = await page.locator('[data-testid="coupon-B"] canvas').evaluate(canvas => {
          const sample = document.createElement("canvas");
          sample.width = canvas.width;
          sample.height = canvas.height;
          const context = sample.getContext("2d", { willReadFrequently: true });
          context.drawImage(canvas, 0, 0);
          const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
          const luminance = [];
          const rgb = [0, 0, 0];
          let count = 0, nearWhite = 0, nearBlack = 0;
          for (let index = 0; index < data.length; index += 4) {
            const [red, green, blue] = data.slice(index, index + 3);
            if (Math.abs(red - 36) + Math.abs(green - 36) + Math.abs(blue - 38) < 12) continue;
            const value = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
            luminance.push(value);
            rgb[0] += red; rgb[1] += green; rgb[2] += blue;
            count += 1;
            if (value >= 245) nearWhite += 1;
            if (value <= 24) nearBlack += 1;
          }
          luminance.sort((a, b) => a - b);
          return {
            meanRgb: rgb.map(value => Number((value / count).toFixed(1))),
            medianLuminance: Number(luminance[Math.floor(count / 2)].toFixed(1)),
            nearWhitePercent: Number((100 * nearWhite / count).toFixed(1)),
            nearBlackPercent: Number((100 * nearBlack / count).toFixed(1)),
          };
        });
        results.push({ geometry, lighting, code, ...metrics });
      }
    }
  }
  assert.equal(results.length, codes.length * 2 * 2, "all ten finishes must render on both geometries under both common environments");
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ environmentVariant, frames: results.length, results, browserErrors: errors }, null, 2));
} finally {
  await browser.close();
}
