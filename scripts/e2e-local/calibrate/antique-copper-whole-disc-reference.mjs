import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const imageUrl = "https://metaloffcuts.co.uk/wp-content/uploads/2025/03/Antique-Copper-1.png";
const sourceUrl = "https://metaloffcuts.co.uk/metal-finish-visual-guide/";
const evidenceDir = process.env.G1_EVIDENCE_DIR ?? await mkdtemp(path.join(os.tmpdir(), "winc-copper-reference-"));
await mkdir(evidenceDir, { recursive: true });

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
    return url.origin === new URL(base).origin || url.hostname === "metaloffcuts.co.uk"
      ? route.continue()
      : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  await page.getByTestId("load-curated-reference").click();
  await page.waitForFunction(expected => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth === 1024 && image.naturalHeight === 980 && image.src === expected;
  }, imageUrl);
  const recipe = JSON.parse(await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")).recipe;
  assert.equal(recipe.baseColour, "#FFFFFF", "the owner starting recipe remains intact before Lab tuning");
  assert.equal(recipe.tone, 0, "the owner starting tone remains intact before Lab tuning");
  assert.deepEqual(recipe.conductorF0, [0.955, 0.638, 0.538], "the image fit preserves copper F0");
  assert.equal(recipe.patinaMode, "softCoverage", "the mottled acceptance photo uses the shared patch-coverage oxidation mode");
  assert.equal(recipe.patinaSpread, 0.3, "the owner starting spread remains intact before Lab tuning");
  assert.equal(await page.getByRole("link", { name: "Open cited source page" }).getAttribute("href"), sourceUrl);
  assert.match(await page.getByTestId("active-reference-context").innerText(), /Owner-designated digital appearance target.*pre-patinated antique copper.*full circular sample.*not a physical WINC sample/i);
  assert.match(await page.locator(".fl-reference-disclaimer").innerText(), /Owner-selected digital appearance target.*not a WINC physical sample/i);
  await page.locator(".fl-stage").evaluate(stage => { stage.scrollTop = 0; });
  const screenshot = path.join(evidenceDir, "WINC-ANTIQUE-COPPER-Metal-Offcuts-whole-disc-1440x900.png");
  await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });
  assert.deepEqual(errors, [], `browser/shader errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({ finish: "WINC-ANTIQUE-COPPER", reference: "Metal Offcuts Antique Copper", image: { url: imageUrl, width: 1024, height: 980 }, sourceUrl, acceptanceMeaning: "owner-designated online photo appearance target", screenshot, browserAndShaderErrors: errors.length }, null, 2));
} finally {
  await browser.close();
  if (!process.env.G1_EVIDENCE_DIR) await rm(evidenceDir, { recursive: true, force: true });
}
