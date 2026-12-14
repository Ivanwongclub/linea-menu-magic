import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.WINC_EVIDENCE_DIR;
if (!evidence) throw new Error("Set WINC_EVIDENCE_DIR to the evidence output directory");
await mkdir(evidence, { recursive: true });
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
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin || url.href === "https://metaloffcuts.co.uk/wp-content/uploads/2025/03/Antique-Copper-1.png"
      ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-ANTIQUE-COPPER"]').click();
  const reference = page.locator('[data-testid="calibration-reference-pane"] img');
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth > 0;
  });
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const oxideGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });
  await oxideGroup.locator("summary").click();
  const values = [
    { softness: 0.15, morphology: 0.65, frequency: 2, coverage: 0.32, oxide: "#46291D" },
    { softness: 0.22, morphology: 0.65, frequency: 2, coverage: 0.32, oxide: "#46291D" },
    { softness: 0.30, morphology: 0.65, frequency: 2, coverage: 0.32, oxide: "#46291D" },
  ];
  const setNumber = async (label, value) => {
    const input = page.getByRole("spinbutton", { name: label, exact: true });
    await input.fill(String(value));
    await input.blur();
  };
  const setColour = async (label, value) => {
    const input = page.getByLabel(label, { exact: true });
    await input.fill(value);
    await input.press("Enter");
  };
  const preview = page.locator('[data-testid="coupon-B"]');
  const results = [];
  for (const candidate of values) {
    await setNumber("Tone", -0.75);
    await setColour("Reflectance tint", "#9A9088");
    await setColour("Oxide colour", candidate.oxide);
    await setNumber("Oxidation coverage", candidate.coverage);
    await setNumber("Oxidation morphology", candidate.morphology);
    await setNumber("Organic pattern frequency (×)", candidate.frequency);
    await setNumber("Oxidation boundary softness", candidate.softness);
    const expected = candidate;
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try {
        const state = JSON.parse(root.dataset.calibrationState).recipe;
        return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState
          && state.patinaBoundarySoftness === expected.softness
          && state.patinaMorphology === expected.morphology
          && state.patinaMorphologyScale === expected.frequency
          && state.oxideCoverage === expected.coverage;
      } catch { return false; }
    }, expected);
    const screenshot = path.join(evidence, `antique-copper-softness-${candidate.softness}-candidate.png`);
    await page.screenshot({ path: screenshot, fullPage: true });
    const candidateRecipe = JSON.parse(await preview.getAttribute("data-calibration-state")).recipe;
    const baselineAfter = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
    assert.deepEqual(baselineAfter, baseline, "View A keeps the untouched owner recipe during View B tuning");
    results.push({ ...candidate, screenshot, candidateRecipeTone: candidateRecipe.tone, baselinePreserved: true });
  }
  const imgUrl = await reference.getAttribute("src");
  assert.ok(imgUrl?.startsWith("https://"), "owner-selected online appearance target remains visible beside A/B");
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: "PASS", finish: "WINC-ANTIQUE-COPPER", geometry: "30 mm disc", lighting: "Neutral finish-match studio", exposure: 0.92, baselineIdentity: "owner recipe", referenceLoaded: true, candidates: results, browserErrors: errors, evidence }, null, 2));
} finally {
  await browser.close();
}
