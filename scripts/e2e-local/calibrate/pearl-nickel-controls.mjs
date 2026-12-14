import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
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
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-PEARL-NICKEL"]').click();
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const group = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Coating" }) });
  await group.evaluate(element => { element.open = true; });
  const pearlAmount = page.getByRole("spinbutton", { name: "Pearl response (experimental)", exact: true });
  const filmIor = page.getByRole("spinbutton", { name: "Film IOR", exact: true });
  const filmThickness = page.getByRole("spinbutton", { name: "Film thickness (nm)", exact: true });
  await pearlAmount.waitFor();
  assert.equal(await filmIor.count(), 0, "film IOR is hidden while pearl response is zero");
  assert.equal(await filmThickness.count(), 0, "film thickness is hidden while pearl response is zero");
  const before = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe;
  assert.equal(before.pearlAmount, 0);
  await pearlAmount.fill("0.2"); await pearlAmount.blur();
  await page.waitForFunction(() => {
    const root = document.querySelector('[data-testid="coupon-B"]');
    return root?.querySelector("canvas")?.dataset.calibrationFrame === root?.dataset.calibrationState
      && JSON.parse(root.dataset.calibrationState).recipe.pearlAmount === 0.2;
  });
  assert.equal(await filmIor.count(), 1, "film IOR appears once response is enabled");
  assert.equal(await filmThickness.count(), 1, "film thickness appears once response is enabled");
  assert.equal(await filmIor.inputValue(), "1.3");
  assert.equal(await filmThickness.inputValue(), "500");
  const enabled = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe;
  assert.equal(enabled.pearlAmount, 0.2);
  await page.screenshot({ path: `${evidence}/pearl-nickel-optical-controls-enabled-1440x900.png`, fullPage: true, animations: "disabled" });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({
    status: "PASS", finish: "Pearl Nickel", zeroResponse: { pearlAmountVisible: true, filmIorVisible: false, filmThicknessVisible: false },
    enabledResponse: { pearlAmount: enabled.pearlAmount, filmIor: enabled.pearlIor, filmThickness: enabled.pearlThickness },
    browserErrors: errors, screenshot: `${evidence}/pearl-nickel-optical-controls-enabled-1440x900.png`,
  }, null, 2));
} finally {
  await browser.close();
}
