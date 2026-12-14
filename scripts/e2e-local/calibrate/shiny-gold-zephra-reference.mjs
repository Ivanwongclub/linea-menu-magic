import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.SHINY_GOLD_ZEPHRA_EVIDENCE_DIR;
if (!evidence) throw new Error("Set SHINY_GOLD_ZEPHRA_EVIDENCE_DIR to the evidence output directory");
await mkdir(evidence, { recursive: true });
const imageUrl = "https://zephra.com.au/cdn/shop/files/brushed-gold-colour-sample-zephra-sample-bg-6740070.png?v=1751776094&width=900";
const sourceUrl = "https://zephra.com.au/products/brushed-gold-colour-sample";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGNsaGhgYGBgYgADABIqAYQKPxU1AAAAAElFTkSuQmCC", "base64");
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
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
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-SHINY-LIGHT-GOLD"]').click();
  await page.getByRole("button", { name: "Save A baseline" }).click();
  await page.getByRole("button", { name: "Exit A/B" }).waitFor();
  const view = id => page.locator(`[data-testid="coupon-${id}"]`);
  const state = async id => JSON.parse(await view(id).getAttribute("data-calibration-state"));
  const waitFrames = () => page.waitForFunction(() => ["A", "B"].every(id => {
    const root = document.querySelector(`[data-testid="coupon-${id}"]`);
    return root?.querySelector("canvas")?.dataset.calibrationFrame === root.dataset.calibrationState;
  }));
  const baseline = await state("A");
  assert.equal(baseline.recipe.baseColour, "#FFFFFF");
  assert.deepEqual(baseline.recipe.conductorF0, [0.9902, 0.8443, 0.54385]);
  assert.equal(baseline.recipe.tone, 0);
  assert.equal(baseline.recipe.roughness, 0.15);
  assert.equal(baseline.recipe.anisotropy, 0.1);
  assert.equal(baseline.recipe.groovePitch, 0.08);
  assert.ok(Math.abs(baseline.recipe.grooveDepth - 0.005) < 1e-9);
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const group = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Microtexture" }) });
  await group.locator("summary").click();
  await page.getByRole("spinbutton", { name: "Micro-roughness variation", exact: true }).fill("0.04");
  await page.getByRole("spinbutton", { name: "Micro-roughness variation", exact: true }).blur();
  const brushing = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Surface brushing" }) });
  await brushing.locator("summary").click();
  await page.getByRole("spinbutton", { name: "Ring direction (°)", exact: true }).fill("90");
  await page.getByRole("spinbutton", { name: "Ring direction (°)", exact: true }).blur();
  await page.getByTestId("alternate-reference-option").filter({ hasText: "Zephra" }).getByRole("button", { name: "Load alternate image" }).click();
  await page.waitForFunction(expectedUrl => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth === 900 && image.naturalHeight === 900 && image.src === expectedUrl;
  }, imageUrl);
  assert.equal(await page.getByRole("link", { name: "Open cited source page" }).getAttribute("href"), sourceUrl);
  assert.match(await page.locator(".fl-reference-disclaimer").innerText(), /Supplementary digital comparator.*not the selected target or a WINC physical sample/i);
  const results = [];
  for (const [tint, label] of [["#FFF7EB", "subtle-warm"], ["#FFF0D8", "warm"]]) {
    const tintInput = page.getByLabel("Reflectance tint", { exact: true });
    await tintInput.fill(tint);
    await tintInput.blur();
    await waitFrames();
    assert.deepEqual((await state("B")).recipe, { ...baseline.recipe, baseColour: tint, microRoughness: 0.04, brushAngle: 90 });
    assert.deepEqual(await state("A"), baseline);
    await page.evaluate(() => {
      window.scrollTo(0, 0);
      for (const element of document.querySelectorAll("*")) if (element.scrollHeight > element.clientHeight + 20) element.scrollTop = 0;
    });
    const screenshot = path.join(evidence, `shiny-gold-owner-vs-${label}-reflectance-tint-zephra-1440x900.png`);
    await page.screenshot({ path: screenshot });
    results.push({ tint, label, screenshot });
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: "PASS", image: { width: 900, height: 900, url: imageUrl }, sourceUrl, primaryUnchanged: true, viewA: "owner-start", fixedCandidateFields: { microRoughness: 0.04, brushAngle: 90 }, results, disclaimer: "pass", browserShaderErrors: errors.length, profilePersisted: false }, null, 2));
} finally {
  await browser.close();
}
