import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-reference-detail-bracket";
const referenceImage = "https://metaloffcuts.co.uk/wp-content/uploads/2025/03/Antique-Copper-1.png";
await mkdir(evidence, { recursive: true });

const candidates = [
  { name: "owner-start", detail: 0, morphology: 0, frequency: 1 },
  { name: "fine-field", detail: 1, morphology: 0, frequency: 1 },
  { name: "organic-1x", detail: 1, morphology: 1, frequency: 1 },
  { name: "organic-2x", detail: 1, morphology: 1, frequency: 2 },
  { name: "organic-3x", detail: 1, morphology: 1, frequency: 3 },
  { name: "fine-organic-8x", detail: 1, morphology: 1, frequency: 8 },
  { name: "mixed-organic-8x", detail: 0.75, morphology: 0.5, frequency: 8 },
];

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
    return url.origin === new URL(base).origin || url.hostname === "metaloffcuts.co.uk" ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.getByLabel("Lighting", { exact: true }).selectOption("balanced");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  await page.getByTestId("load-curated-reference").click();
  await page.waitForFunction(expected => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth === 1024 && image.naturalHeight === 980 && image.src === expected;
  }, referenceImage);
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const ownerState = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state"));
  const ownerRecipe = ownerState.recipe;
  assert.equal(ownerRecipe.oxideCoverage, 0.44);
  assert.equal(ownerRecipe.patinaDetail, 0);
  assert.equal(ownerRecipe.patinaMorphology, 0);
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const oxideGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });
  await oxideGroup.locator("summary").click();
  const inputs = {
    detail: page.getByRole("spinbutton", { name: "Oxidation detail", exact: true }),
    morphology: page.getByRole("spinbutton", { name: "Oxidation morphology", exact: true }),
    frequency: page.getByRole("spinbutton", { name: "Organic pattern frequency (×)", exact: true }),
  };
  const results = [];
  for (const candidate of candidates) {
    for (const [key, value] of Object.entries({ detail: candidate.detail, morphology: candidate.morphology, frequency: candidate.frequency })) {
      if (key === "frequency" && candidate.morphology === 0) continue;
      await inputs[key].fill(String(value));
      await inputs[key].blur();
    }
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try {
        const recipe = JSON.parse(root.dataset.calibrationState).recipe;
        return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState
          && recipe.patinaDetail === expected.detail
          && recipe.patinaMorphology === expected.morphology
          && recipe.patinaMorphologyScale === expected.frequency;
      } catch { return false; }
    }, candidate);
    assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, ownerRecipe);
    await page.locator(".fl-stage").evaluate(stage => { stage.scrollTop = 0; });
    const screenshot = path.join(evidence, `WINC-ANTIQUE-COPPER-${candidate.name}-1440x900.png`);
    await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });
    results.push({ ...candidate, screenshot, baselinePreserved: true });
  }
  assert.deepEqual(errors, [], `browser/shader errors: ${errors.join(" | ")}`);
  console.log(JSON.stringify({
    status: "PASS", finish: "WINC-ANTIQUE-COPPER", selectedDigitalTarget: "Metal Offcuts full-disc image",
    fixed: { ownerRecipe: "View A saved unchanged", geometry: "30 mm disc", renderer: "shared G1", lighting: "Neutral finish-match studio", exposure: 0.92, camera: "fixed default oblique" },
    results, browserAndShaderErrors: errors.length, profileSaved: false,
    note: "A/B control-binding and visual comparison only; no candidate was promoted or written to a Lab profile.",
  }, null, 2));
} finally {
  await browser.close();
}
