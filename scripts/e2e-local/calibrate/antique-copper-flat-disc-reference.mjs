import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/08/winc-10-recipes-curved-effects/public-reference-comparisons";
const sourcePage = "https://ahbrass.co.uk/products/finish-sample";
const imageUrl = "https://ahbrass.co.uk/cdn/shop/files/antique-copper.jpg?v=14361632507052705279";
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
    return url.origin === new URL(base).origin || (url.hostname === "ahbrass.co.uk" && url.pathname.endsWith("/antique-copper.jpg"))
      ? route.continue()
      : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  await page.getByTestId("load-alternate-reference-0").click();
  await page.waitForFunction(expected => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth === 879 && image.naturalHeight === 879 && image.src === expected;
  }, imageUrl);
  assert.equal(await page.getByLabel("Source page URL").inputValue(), sourcePage);
  assert.equal(await page.getByTestId("curated-reference-link").getAttribute("href"), sourcePage);
  assert.match(await page.getByTestId("active-reference-context").innerText(), /pure copper plating.*satin-finished brass.*hand distressed and lacquered.*tight crop.*not a full-disc view.*local patina\/burnished contrast.*not a WINC sample/i);
  assert.match(await page.locator(".fl-reference-disclaimer").innerText(), /Owner-selected digital appearance target.*not a WINC physical sample/i);
  assert.equal(await page.locator('[data-testid="calibration-reference-pane"] img').getAttribute("alt"), "Antique Copper patina edge detail · A&H Brass · third-party digital appearance reference");
  await page.locator(".fl-stage").evaluate(stage => { stage.scrollTop = 0; });
  const screenshot = `${evidence}/WINC-ANTIQUE-COPPER-AH-BRASS-patina-edge-detail-workspace-1440x900.png`;
  await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });
  assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({ finish: "WINC-ANTIQUE-COPPER", supplementaryReference: sourcePage, imageUrl, imageNaturalSize: "879×879", imageFraming: "tight edge crop; not a whole-disc reference", use: "local patina/burnished contrast only, not overall tone or geometry", processDisclosure: "different from WINC; qualitative digital comparator only", browserErrors: 0, screenshot }, null, 2));
} finally {
  await browser.close();
}
