import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { WINC_FINISHES, wincFinishAssignment } from "../../../src/features/editor/pages/wincRecipes.ts";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.WINC_EVIDENCE_DIR;
if (!evidence) throw new Error("Set WINC_EVIDENCE_DIR to the screenshot output directory");
await mkdir(evidence, { recursive: true });

const finish = WINC_FINISHES.find(item => item.name === "Antique Brass");
if (!finish) throw new Error("Antique Brass fixture is unavailable");
const ownerRecipe = wincFinishAssignment(finish).recipe;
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
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();

  const legacyRecipe = { ...ownerRecipe };
  delete legacyRecipe.patinaFieldModel;
  delete legacyRecipe.patinaMode;
  delete legacyRecipe.patinaDetail;
  delete legacyRecipe.patinaMorphology;
  delete legacyRecipe.patinaMorphologyScale;
  await page.evaluate(({ finishId, recipe }) => {
    localStorage.setItem("winc-material-calibration-selected-finish-v1", JSON.stringify({ version: 1, finishId }));
    localStorage.setItem("winc-material-calibration-profiles-v1", JSON.stringify({ version: 1, finishes: { [finishId]: { recipe } } }));
  }, { finishId: finish.id, recipe: legacyRecipe });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.getByRole("button", { name: "Compare A/B" }).click();
  await page.waitForFunction(() => {
    const view = document.querySelector('[data-testid="coupon-A"]');
    const canvas = view?.querySelector("canvas");
    return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState;
  });
  const legacyState = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state"));
  assert.equal(legacyState.recipe.patinaFieldModel, "legacy");
  assert.equal(legacyState.recipe.patinaMode, "linearBlend");
  await page.locator('[data-testid="coupon-A"]').screenshot({ path: path.join(evidence, "antique-brass-legacy-profile.png") });

  const currentRecipe = { ...ownerRecipe };
  delete currentRecipe.patinaFieldModel;
  await page.evaluate(({ finishId, recipe }) => {
    localStorage.setItem("winc-material-calibration-profiles-v1", JSON.stringify({ version: 1, finishes: { [finishId]: { recipe } } }));
  }, { finishId: finish.id, recipe: currentRecipe });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByRole("button", { name: "Compare A/B" }).click();
  await page.waitForFunction(() => {
    const view = document.querySelector('[data-testid="coupon-A"]');
    const canvas = view?.querySelector("canvas");
    return canvas && canvas.dataset.calibrationFrame === view.dataset.calibrationState;
  });
  const migratedState = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state"));
  assert.equal(migratedState.recipe.patinaFieldModel, "organic", "profiles already carrying the Lab organic controls migrate to their former field mode");
  await page.locator('[data-testid="coupon-A"]').screenshot({ path: path.join(evidence, "antique-brass-migrated-organic-profile.png") });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: "PASS", legacyMode: legacyState.recipe.patinaFieldModel, migratedMode: migratedState.recipe.patinaFieldModel, shaderOrBrowserErrors: errors, evidence }, null, 2));
} finally {
  await browser.close();
}
