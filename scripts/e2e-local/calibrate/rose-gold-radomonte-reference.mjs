import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.ROSE_GOLD_RADOMONTE_EVIDENCE_DIR;
if (!evidence) throw new Error("Set ROSE_GOLD_RADOMONTE_EVIDENCE_DIR to the evidence output directory");
await mkdir(evidence, { recursive: true });
const imageUrl = "https://www.radomonte.it/img/public/FINITURE_PVD_393x393_Rosee.png";
const sourceUrl = "https://www.radomonte.it/en/brand/finishes-tapware-steel";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGNsaGhgYGBgYgADABIqAYQKPxU1AAAAAElFTkSuQmCC", "base64");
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
    if (url.origin === new URL(base).origin) return route.continue();
    if (route.request().resourceType() === "image" && url.href === imageUrl) return route.continue();
    if (route.request().resourceType() === "image" && url.protocol === "https:") return route.fulfill({ status: 200, contentType: "image/png", body: png });
    return route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ROSE-GOLD"]').click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0;
  });
  await page.getByRole("button", { name: "Save A baseline" }).click();
  await page.getByRole("button", { name: "Exit A/B" }).waitFor();
  await page.waitForFunction(() => ["coupon-A", "coupon-B"].every(id => {
    const view = document.querySelector(`[data-testid="${id}"]`);
    return view?.querySelector("canvas")?.dataset.calibrationFrame === view.dataset.calibrationState;
  }));
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const brushGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Surface brushing" }) });
  await brushGroup.locator("summary").click();
  await page.getByLabel("Brush mode", { exact: true }).selectOption("radial");
  await page.waitForFunction(() => {
    const view = document.querySelector('[data-testid="coupon-B"]');
    return JSON.parse(view?.dataset.calibrationState ?? "{}").recipe?.brushMode === "radial" && view?.querySelector("canvas")?.dataset.calibrationFrame === view.dataset.calibrationState;
  });
  await page.getByTestId("alternate-reference-option").filter({ hasText: "Radomonte" }).getByRole("button", { name: "Load alternate image" }).click();
  await page.waitForFunction(expectedUrl => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 1 && image.src === expectedUrl;
  }, imageUrl);
  const image = await page.locator('[data-testid="calibration-reference-pane"] img').evaluate(element => ({ width: element.naturalWidth, height: element.naturalHeight, src: element.src }));
  assert.deepEqual(image, { width: 393, height: 393, src: imageUrl });
  assert.equal(await page.getByRole("link", { name: "Open cited source page" }).getAttribute("href"), sourceUrl);
  assert.match(await page.locator(".fl-reference-disclaimer").innerText(), /Supplementary digital comparator.*not the selected target or a WINC physical sample/i);
  await page.waitForFunction(() => {
    const view = document.querySelector('[data-testid="coupon-B"]');
    return view?.querySelector("canvas")?.dataset.calibrationFrame === view.dataset.calibrationState;
  });
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    for (const element of document.querySelectorAll("*")) {
      if (element.scrollHeight > element.clientHeight + 20) element.scrollTop = 0;
    }
  });
  await page.screenshot({ path: path.join(evidence, "rose-gold-radomonte-reference-1440x900.png") });
  const viewA = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state"));
  const viewB = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state"));
  assert.notEqual(viewA.recipe.brushMode, viewB.recipe.brushMode);
  assert.equal(viewB.recipe.brushMode, "radial");
  assert.equal(viewA.recipe.conductorF0.join(","), viewB.recipe.conductorF0.join(","));
  assert.match(await page.getByTestId("camera-navigation-help").innerText(), /right-drag or two-finger drag to pan/i);
  const homePose = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).pose;
  await page.getByRole("button", { name: "Macro 8×", exact: true }).click();
  await page.getByRole("button", { name: "Exit Macro", exact: true }).waitFor();
  await page.waitForFunction(() => ["coupon-A", "coupon-B"].every(id => {
    const view = document.querySelector(`[data-testid="${id}"]`);
    return view?.querySelector("canvas")?.dataset.calibrationFrame === view.dataset.calibrationState;
  }));
  const macroCanvas = page.locator('[data-testid="coupon-B"] canvas');
  const bounds = await macroCanvas.boundingBox();
  assert.ok(bounds);
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(bounds.x + bounds.width / 2 + 90, bounds.y + bounds.height / 2 + 45, { steps: 8 });
  await page.mouse.up({ button: "right" });
  await page.waitForFunction(() => {
    const a = JSON.parse(document.querySelector('[data-testid="coupon-A"]')?.dataset.calibrationState ?? "{}").pose;
    const b = JSON.parse(document.querySelector('[data-testid="coupon-B"]')?.dataset.calibrationState ?? "{}").pose;
    return a?.target?.some(value => Math.abs(value) > 0.01) && b?.target?.some(value => Math.abs(value) > 0.01);
  });
  const macroPoseA = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).pose;
  const macroPoseB = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).pose;
  assert.deepEqual(macroPoseA, macroPoseB, "panning View B must synchronize the A/B camera target and framing");
  await page.waitForFunction(() => ["A", "B"].every(side => {
    const view = document.querySelector(`[data-testid="coupon-${side}"]`);
    return view?.querySelector("canvas")?.dataset.calibrationFrame === view.dataset.calibrationState;
  }));
  await page.screenshot({ path: path.join(evidence, "rose-gold-radomonte-radial-offcentre-macro8-1440x900.png") });
  await page.getByRole("button", { name: "Exit Macro", exact: true }).click();
  await page.waitForFunction(expectedPose => ["coupon-A", "coupon-B"].every(id => {
    const view = document.querySelector(`[data-testid="${id}"]`);
    const state = JSON.parse(view?.dataset.calibrationState ?? "{}");
    return JSON.stringify(state.pose) === JSON.stringify(expectedPose)
      && view?.querySelector("canvas")?.dataset.calibrationFrame === view.dataset.calibrationState;
  }), homePose);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ image, sourceUrl, primaryUnchanged: true, viewAOwnerRecipe: viewA.recipe, viewBRadialRecipe: viewB.recipe, disclaimer: "pass", preview: "synced", offCentreMacroPan: { viewATarget: macroPoseA.target, viewBTarget: macroPoseB.target, synchronized: true }, macroExitRestored: true, browserErrors: errors.length, screenshots: ["rose-gold-radomonte-reference-1440x900.png", "rose-gold-radomonte-radial-macro8-1440x900.png", "rose-gold-radomonte-radial-offcentre-macro8-1440x900.png"].map(name => path.join(evidence, name)) }, null, 2));
} finally {
  await browser.close();
}
