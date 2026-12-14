import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const expectedIds = [
  "WINC-SHINY-LIGHT-GOLD", "WINC-BRIGHT-NICKEL", "WINC-GUNMETAL", "WINC-ROSE-GOLD",
  "WINC-ANTIQUE-BRASS", "WINC-ANTIQUE-COPPER", "WINC-ANTIQUE-SILVER", "WINC-BRUSHED-NICKEL",
  "WINC-MATT-BLACK", "WINC-PEARL-NICKEL",
];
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
  assert.deepEqual(await page.getByTestId("calibration-finish").evaluateAll(items => items.map(item => item.dataset.code)), expectedIds);
  assert.match(await page.getByTestId("calibration-profile-status").innerText(), /editable here and saved per finish in this browser/i);
  for (const id of expectedIds) {
    await page.locator(`[data-testid="calibration-finish"][data-code="${id}"]`).click();
    const preview = page.locator('[data-testid="coupon-B"]');
    let recipe = JSON.parse(await preview.getAttribute("data-calibration-state")).recipe;
    assert.equal(recipe.tone, 0, `${id} starts at the common Lab tone value`);
    const startingRecipe = structuredClone(recipe);
    await page.getByRole("button", { name: "Simple", exact: true }).click();
    await page.getByRole("button", { name: "Slightly darker tone" }).click();
    await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).recipe.tone === -0.05);
    await page.getByRole("button", { name: "Slightly lighter tone" }).click();
    await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).recipe.tone === 0.05);
    await page.getByRole("button", { name: "Standard tone" }).click();
    await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).recipe.tone === 0);
    assert.deepEqual(JSON.parse(await preview.getAttribute("data-calibration-state")).recipe, startingRecipe,
      `${id} Standard restores the starting tone without changing other recipe values`);
    await page.getByRole("button", { name: "Advanced", exact: true }).click();
    const tone = page.getByLabel("Tone", { exact: true });
    await tone.fill("0.2");
    await tone.press("Enter");
    await page.waitForFunction(finishId => {
      try {
        const recipe = JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).recipe;
        const profiles = JSON.parse(localStorage.getItem("winc-material-calibration-profiles-v1"));
        return recipe.tone === 0.2 && profiles?.finishes?.[finishId]?.recipe?.tone === 0.2 && profiles?.finishes?.[finishId]?.standardTone === 0.2;
      } catch { return false; }
    }, id);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).recipe.tone === 0);
    await page.getByRole("button", { name: "Redo", exact: true }).click();
    await page.waitForFunction(finishId => {
      try {
        const recipe = JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).recipe;
        const profiles = JSON.parse(localStorage.getItem("winc-material-calibration-profiles-v1"));
        return recipe.tone === 0.2 && profiles?.finishes?.[finishId]?.standardTone === 0.2;
      } catch { return false; }
    }, id);
    await page.getByRole("button", { name: "Simple", exact: true }).click();
    await page.getByRole("button", { name: "Slightly lighter tone" }).click();
    await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).recipe.tone === 0.25);
    await page.getByRole("button", { name: "Slightly darker tone" }).click();
    await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).recipe.tone === 0.15);
    await page.getByRole("button", { name: "Standard tone" }).click();
    await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="coupon-B"]').dataset.calibrationState).recipe.tone === 0.2);
    await page.getByRole("button", { name: "Reset recipe" }).click();
    recipe = JSON.parse(await preview.getAttribute("data-calibration-state")).recipe;
    assert.equal(recipe.tone, 0, `${id} reset restores its owner starting recipe`);
  }
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  assert.equal(await page.getByTestId("calibration-assignment-identity").getAttribute("data-winc-id"), expectedIds.at(-1), "the last selected finish is restored on reload");
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: "PASS", selectableFinishes: expectedIds.length, threeToneChoicesPerFinish: true, labToneStandardPersistsPerFinish: true, toneUndoRedoRestoresStandard: true, standardRestoresOnlyTone: true, labEditSaveResetPerFinish: true, selectedFinishReload: true, browserErrors: errors }, null, 2));
} finally {
  await browser.close();
}
