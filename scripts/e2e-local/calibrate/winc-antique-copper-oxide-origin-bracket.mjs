import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR ?? "/Users/a1234/.codex/visualizations/2026/12/12/winc-antique-copper-oxide-origin-bracket";
const imageUrl = "https://metaloffcuts.co.uk/wp-content/uploads/2025/03/Antique-Copper-1.png";
const candidates = [
  { name: "owner-origin", x: 0, y: 0 },
  { name: "offset-positive", x: 4, y: 4 },
  { name: "offset-upper", x: -6, y: 2 },
  { name: "offset-right", x: 8, y: -6 },
];
await mkdir(evidence, { recursive: true });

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
  }, imageUrl);
  await page.getByRole("button", { name: "Save A baseline" }).click();
  const baseline = JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe;
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const oxideGroup = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Oxidation and ageing" }) });
  await oxideGroup.locator("summary").click();
  const results = [];
  for (const candidate of candidates) {
    for (const [label, value] of [["Oxide X (mm)", candidate.x], ["Oxide Y (mm)", candidate.y]]) {
      const input = page.getByRole("spinbutton", { name: label, exact: true });
      await input.fill(String(value));
      await input.blur();
    }
    await page.waitForFunction(expected => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      try {
        const recipe = JSON.parse(root.dataset.calibrationState).recipe;
        return root.querySelector("canvas").dataset.calibrationFrame === root.dataset.calibrationState
          && recipe.oxideOrigin[0] === expected.x && recipe.oxideOrigin[1] === expected.y;
      } catch { return false; }
    }, candidate);
    assert.deepEqual(JSON.parse(await page.locator('[data-testid="coupon-A"]').getAttribute("data-calibration-state")).recipe, baseline);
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
    note: "Only oxide origin varies in View B; no profile or owner starting recipe was changed.",
  }, null, 2));
} finally {
  await browser.close();
}
