import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/08/winc-10-recipes-curved-effects/public-reference-comparisons";
const officialImage = "https://croft.co.uk/assets/media/products/6410_s.jpg";
const officialPage = "https://croft.co.uk/products/oval-cabinet-knob";
await mkdir(evidence, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all",
    consent: { necessary: true, analytics: false, marketing: false, functional: false },
    savedAt: new Date().toISOString(),
  })));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin || (url.hostname === "croft.co.uk" && url.pathname.endsWith("/assets/media/products/6410_s.jpg"))
      ? route.continue()
      : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-PEARL-NICKEL"]').click();
  await page.getByTestId("load-curated-reference").click();
  await page.waitForFunction(expected => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth === 1033 && image.naturalHeight === 1033 && image.currentSrc === expected;
  }, officialImage);
  assert.equal(await page.getByLabel("Source page URL").inputValue(), officialPage);
  assert.equal(await page.getByTestId("curated-reference-link").getAttribute("href"), officialPage);
  assert.match(await page.getByTestId("active-reference-context").innerText(), /Croft identifies product 6410 as Pearl Nickel.*dull matte nickel plating over brass with a hint of yellow pearls.*not strong angle-dependent iridescence/i);
  assert.match(await page.locator(".fl-reference-disclaimer").innerText(), /Owner-selected digital appearance target.*not a WINC physical sample/i);
  const image = await page.locator('[data-testid="calibration-reference-pane"] img').evaluate(img => ({
    width: img.naturalWidth,
    height: img.naturalHeight,
    objectFit: getComputedStyle(img).objectFit,
  }));
  assert.deepEqual(image, { width: 1033, height: 1033, objectFit: "contain" });
  await page.locator(".fl-stage").evaluate(stage => { stage.scrollTop = 0; });
  const screenshot = `${evidence}/WINC-PEARL-NICKEL-CROFT-official-6410-workspace-1440x900.png`;
  await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });
  const referenceContext = page.getByTestId("active-reference-context");
  await referenceContext.scrollIntoViewIfNeeded();
  assert.equal(await referenceContext.isVisible(), true, "manufacturer interpretation must be visible in the Lab reference panel");
  const contextScreenshot = `${evidence}/WINC-PEARL-NICKEL-CROFT-reference-note-1440x900.png`;
  await page.screenshot({ path: contextScreenshot, fullPage: false, animations: "disabled" });
  assert.deepEqual(errors, [], `browser page errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({ finish: "WINC-PEARL-NICKEL", sourcePage: officialPage, directImage: officialImage, image, acceptanceMeaning: "owner-designated finish appearance acceptance standard", publisher: "Croft", browserErrors: errors.length, screenshot, contextScreenshot }, null, 2));
} finally {
  await browser.close();
}
