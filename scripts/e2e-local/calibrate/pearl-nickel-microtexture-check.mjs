import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.PEARL_NICKEL_MICROTEXTURE_EVIDENCE_DIR;
if (!evidence) throw new Error("Set PEARL_NICKEL_MICROTEXTURE_EVIDENCE_DIR to the evidence output directory");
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
    return url.origin === new URL(base).origin || url.hostname === "croft.co.uk" ? route.continue() : route.abort();
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-PEARL-NICKEL"]').click();
  await page.getByTestId("load-curated-reference").click();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="calibration-reference-pane"] img');
    return image?.complete && image.naturalWidth === 1033;
  });
  await page.getByRole("button", { name: "Save A baseline" }).click();
  await page.getByRole("button", { name: "Exit A/B" }).waitFor();
  const view = id => page.locator(`[data-testid="coupon-${id}"]`);
  const getState = async id => JSON.parse(await view(id).getAttribute("data-calibration-state"));
  const waitFrames = () => page.waitForFunction(() => ["A", "B"].every(id => {
    const root = document.querySelector(`[data-testid="coupon-${id}"]`);
    return root?.querySelector("canvas")?.dataset.calibrationFrame === root.dataset.calibrationState;
  }));
  const baseline = await getState("A");
  assert.equal(baseline.recipe.pearlAmount, 0, "owner-start pearl response remains off");
  assert.equal(baseline.recipe.microRoughness, 0);
  const initialPose = baseline.pose;
  const advanced = page.getByRole("button", { name: "Advanced", exact: true });
  await advanced.click();
  const group = page.locator("details.fl-group").filter({ has: page.locator("summary", { hasText: "Microtexture" }) });
  await group.locator("summary").click();
  await page.getByRole("spinbutton", { name: "Micro-roughness variation", exact: true }).fill("0.035");
  await page.getByRole("spinbutton", { name: "Micro-roughness variation", exact: true }).blur();
  await page.waitForFunction(() => {
    const root = document.querySelector('[data-testid="coupon-B"]');
    return JSON.parse(root?.dataset.calibrationState ?? "{}").recipe?.microRoughness === 0.035
      && root?.querySelector("canvas")?.dataset.calibrationFrame === root.dataset.calibrationState;
  });
  const readPixels = async id => view(id).locator("canvas").evaluate(canvas => {
    const sample = document.createElement("canvas"); sample.width = canvas.width; sample.height = canvas.height;
    const context = sample.getContext("2d", { willReadFrequently: true }); context.drawImage(canvas, 0, 0);
    return Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data);
  });
  const comparePixels = async () => {
    const [a, b] = await Promise.all([readPixels("A"), readPixels("B")]);
    assert.equal(a.length, b.length);
    let changedPixels = 0, maxChannelDelta = 0, totalDelta = 0;
    for (let i = 0; i < a.length; i += 4) {
      let changed = false;
      for (let c = 0; c < 3; c++) {
        const delta = Math.abs(a[i + c] - b[i + c]); maxChannelDelta = Math.max(maxChannelDelta, delta); totalDelta += delta;
        if (delta > 2) changed = true;
      }
      if (changed) changedPixels++;
    }
    return { changedPixels, maxChannelDelta, meanAbsoluteChannelDelta: Number((totalDelta / (a.length / 4 * 3)).toFixed(5)) };
  };
  const normalDelta = await comparePixels();
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    for (const element of document.querySelectorAll("*")) if (element.scrollHeight > element.clientHeight + 20) element.scrollTop = 0;
  });
  const normalScreenshot = path.join(evidence, "pearl-nickel-owner-vs-micro-roughness-0035-disc-1440x900.png");
  await page.screenshot({ path: normalScreenshot });
  await page.getByRole("button", { name: "Macro 8×", exact: true }).click();
  await page.getByRole("button", { name: "Exit Macro", exact: true }).waitFor();
  await waitFrames();
  const macroDelta = await comparePixels();
  const macroScreenshot = path.join(evidence, "pearl-nickel-owner-vs-micro-roughness-0035-macro8-1440x900.png");
  await page.screenshot({ path: macroScreenshot });
  assert.deepEqual((await getState("B")).recipe, { ...baseline.recipe, microRoughness: 0.035 });
  await page.getByRole("button", { name: "Exit Macro", exact: true }).click();
  await page.waitForFunction(expected => ["A", "B"].every(id => {
    const root = document.querySelector(`[data-testid="coupon-${id}"]`);
    return JSON.stringify(JSON.parse(root?.dataset.calibrationState ?? "{}").pose) === JSON.stringify(expected)
      && root?.querySelector("canvas")?.dataset.calibrationFrame === root.dataset.calibrationState;
  }), initialPose);
  assert.deepEqual(await getState("A"), baseline, "View A and owner recipe must remain unchanged after macro exits");
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({
    status: "PASS", finish: "WINC-PEARL-NICKEL", geometry: "30 mm disc", lighting: "neutral finish-match studio", exposure: 0.92,
    reference: "Croft 6410, owner-selected online digital comparator", referenceDimensions: { width: 1033, height: 1033 },
    viewA: { recipe: baseline.recipe, unchanged: true }, viewBChange: { microRoughness: 0.035 }, normalDelta, macroDelta,
    macroExitRestoredCamera: true, browserShaderErrors: errors.length, profilePersisted: false, screenshots: [normalScreenshot, macroScreenshot],
  }, null, 2));
} finally {
  await browser.close();
}
