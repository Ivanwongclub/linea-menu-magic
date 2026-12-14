import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString(),
  })));
  await page.route("**/*", route => route.request().url().startsWith(base) ? route.continue() : route.abort());
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  const selectFinish = async id => page.locator(`[data-testid="calibration-finish"][data-code="${id}"]`).click();
  await selectFinish("WINC-BRUSHED-NICKEL");
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  await page.getByLabel("Reflectance tint", { exact: true }).fill("#A0A8B0");
  await page.getByLabel("Reflectance tint", { exact: true }).press("Enter");
  await page.getByLabel("Tone", { exact: true }).fill("-0.4");
  await page.getByLabel("Tone", { exact: true }).press("Enter");
  const state = page.locator('[data-testid="coupon-B"]');
  await page.waitForFunction(() => {
    try {
      const data = JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState);
      const profiles = JSON.parse(localStorage.getItem("winc-material-calibration-profiles-v1"));
      return data.recipe.baseColour === "#A0A8B0" && data.recipe.tone === -0.4
        && profiles?.version === 1 && profiles.finishes["WINC-BRUSHED-NICKEL"]?.recipe?.tone === -0.4;
    } catch { return false; }
  });
  const f0BeforeSwitch = JSON.parse(await state.getAttribute("data-calibration-state")).recipe.conductorF0;
  await selectFinish("WINC-SHINY-LIGHT-GOLD");
  await selectFinish("WINC-BRUSHED-NICKEL");
  let recipe = JSON.parse(await state.getAttribute("data-calibration-state")).recipe;
  assert.equal(recipe.baseColour, "#A0A8B0");
  assert.equal(recipe.tone, -0.4);
  assert.deepEqual(recipe.conductorF0, f0BeforeSwitch, "Lab appearance tuning preserves the source conductor F0");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  recipe = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe;
  assert.equal(recipe.baseColour, "#A0A8B0", "saved Lab tune reloads in this browser");
  assert.equal(recipe.tone, -0.4);
  await page.getByRole("button", { name: "Reset recipe" }).click();
  await page.waitForFunction(() => {
    const state = JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState);
    const profiles = JSON.parse(localStorage.getItem("winc-material-calibration-profiles-v1"));
    return state.recipe.baseColour === "#FFFFFF" && state.recipe.tone === 0
      && !profiles.finishes["WINC-BRUSHED-NICKEL"];
  });
  assert.deepEqual(errors, [], "browser runs without uncaught application errors");
  console.log(JSON.stringify({ status: "PASS", finish: "WINC-BRUSHED-NICKEL", browserSaveReloadReset: true, browserErrors: errors }, null, 2));
} finally {
  await browser.close();
}
