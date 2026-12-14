import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.CURVED_BRUSH_EVIDENCE_DIR;
if (evidence) await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const pixels = async canvas => canvas.evaluate(element => {
  const copy = document.createElement("canvas");
  copy.width = element.width;
  copy.height = element.height;
  const context = copy.getContext("2d", { willReadFrequently: true });
  context.drawImage(element, 0, 0);
  return Array.from(context.getImageData(0, 0, copy.width, copy.height).data);
});
const compare = (before, after) => {
  let changed = 0, maxDelta = 0, totalDelta = 0;
  for (let index = 0; index < before.length; index += 4) {
    const delta = Math.max(Math.abs(before[index] - after[index]), Math.abs(before[index + 1] - after[index + 1]), Math.abs(before[index + 2] - after[index + 2]));
    if (delta) changed += 1;
    maxDelta = Math.max(maxDelta, delta);
    totalDelta += delta;
  }
  return { changedPixels: changed, maxChannelDelta: maxDelta, meanChannelDelta: Number((totalDelta / (before.length / 4 * 3)).toFixed(3)) };
};

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  const preview = page.locator('[data-testid="coupon-B"] canvas');
  const waitForRender = () => page.waitForFunction(() => {
    const root = document.querySelector('[data-testid="coupon-B"]');
    return root?.querySelector("canvas")?.dataset.calibrationFrame === root.dataset.calibrationState;
  });
  const setRecipeValue = async (label, key, value, groupTitle = "Surface brushing") => {
    const group = page.locator(".fl-group").filter({ has: page.locator("summary", { hasText: groupTitle }) });
    if (!await group.evaluate(element => element.open)) await group.locator("summary").click();
    const input = group.locator(".fl-number").filter({ hasText: label }).locator('input[type="number"]');
    await input.fill(String(value));
    await input.blur();
    await page.waitForFunction(({ key: currentKey, value: currentValue }) => {
      const root = document.querySelector('[data-testid="coupon-B"]');
      if (!root || root.querySelector("canvas")?.dataset.calibrationFrame !== root.dataset.calibrationState) return false;
      try { return JSON.parse(root.dataset.calibrationState).recipe[currentKey] === currentValue; }
      catch { return false; }
    }, { key, value });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    return input;
  };

  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (/shader error|WebGL: INVALID|THREE\.WebGLProgram/i.test(message.text())) errors.push(message.text()); });
  await page.addInitScript(() => localStorage.setItem("wincyc_cookie_consent", JSON.stringify({
    status: "rejected_all", consent: { necessary: true, analytics: false, marketing: false, functional: false }, savedAt: new Date().toISOString(),
  })));
  await page.route("**/*", route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  await page.addStyleTag({ content: ".fl-display-grid{flex:none!important;height:480px!important;min-height:480px!important}.fl-display-grid>.fl-views,.fl-views{flex:none!important;height:480px!important;min-height:480px!important}.fl-view{min-height:0!important}.fl-canvas{height:420px!important;min-height:0!important;flex:none!important}" });
  await preview.waitFor();
  await page.locator('[data-testid="calibration-finish"][data-code="WINC-BRUSHED-NICKEL"]').click();
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("sphere");
  await page.getByLabel("View B", { exact: true }).selectOption("shared");
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const brushGroup = page.locator(".fl-group").filter({ has: page.locator("summary", { hasText: "Surface brushing" }) });
  await brushGroup.locator("summary").click();
  assert.equal(await page.getByLabel("Brush mode", { exact: true }).inputValue(), "linear");
  assert.equal(await page.getByLabel("Ring direction (°)", { exact: true }).inputValue(), "180");
  assert.match(await page.locator(".fl-stage").innerText(), /projected from the product-local XY frame/);
  await waitForRender();
  const normalOn = await pixels(preview);
  if (evidence) await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, "brushed-nickel-sphere-normal.png") });

  await page.getByLabel("Brush mode", { exact: true }).selectOption("off");
  await waitForRender();
  const normalOff = await pixels(preview);
  const onOffDiff = compare(normalOn, normalOff);
  assert.ok(onOffDiff.changedPixels > 1000 && onOffDiff.maxChannelDelta > 5, `linear brushing has no meaningful effect: ${JSON.stringify(onOffDiff)}; errors=${JSON.stringify(errors)}; state=${await page.locator('[data-testid="coupon-B"]').getAttribute("data-calibration-state")}`);

  await page.getByLabel("Brush mode", { exact: true }).selectOption("linear");
  await page.waitForFunction(() => document.querySelector('[data-testid="coupon-B"] canvas')?.dataset.calibrationFrame === document.querySelector('[data-testid="coupon-B"]')?.dataset.calibrationState);
  const angleInput = await setRecipeValue("Ring direction (°)", "brushAngle", 90);
  const changedAngle = await pixels(preview);
  const angleDiff = compare(normalOn, changedAngle);
  assert.ok(angleDiff.changedPixels > 1000 && angleDiff.maxChannelDelta > 5, `brush direction has no meaningful effect: ${JSON.stringify(angleDiff)}`);
  if (evidence) await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, "brushed-nickel-sphere-angle-90.png") });

  await page.getByLabel("Brush mode", { exact: true }).selectOption("linear");
  await setRecipeValue("Groove depth, peak-to-valley (mm)", "grooveDepth", 0);
  const grooveOff = await pixels(preview);
  const grooveDiff = compare(changedAngle, grooveOff);
  assert.ok(grooveDiff.changedPixels > 1000 && grooveDiff.maxChannelDelta > 3, `groove depth has no visible effect: ${JSON.stringify(grooveDiff)}`);

  await setRecipeValue("Groove depth, peak-to-valley (mm)", "grooveDepth", 0.045);
  await setRecipeValue("Groove pitch (mm)", "groovePitch", 0.16);
  const changedPitch = await pixels(preview);
  const pitchDiff = compare(changedAngle, changedPitch);
  assert.ok(pitchDiff.changedPixels > 1000 && pitchDiff.maxChannelDelta > 5, `groove pitch has no visible effect: ${JSON.stringify(pitchDiff)}`);
  await setRecipeValue("Groove pitch (mm)", "groovePitch", 0.08);
  const anisotropy = await setRecipeValue("Anisotropy", "anisotropy", 0, "Colour and reflection");
  const anisotropyOff = await pixels(preview);
  await anisotropy.fill("0.75");
  await anisotropy.blur();
  await waitForRender();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const anisotropyOn = await pixels(preview);
  const anisotropyDiff = compare(anisotropyOff, anisotropyOn);
  assert.ok(anisotropyDiff.changedPixels > 500 && anisotropyDiff.maxChannelDelta > 3, `volume anisotropy has no visible effect: ${JSON.stringify(anisotropyDiff)}`);

  const orbitPoses = [];
  for (let index = 0; index < 3; index += 1) {
    const before = JSON.parse(await preview.getAttribute("data-camera-pose"));
    const box = await preview.boundingBox();
    assert.ok(box);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 72, box.y + box.height / 2 + 20, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(100);
    await waitForRender();
    const pose = JSON.parse(await preview.getAttribute("data-camera-pose"));
    assert.notDeepEqual(pose.position, before.position, "drag rotation should change the inspection view");
    orbitPoses.push(pose);
    if (evidence) await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, `brushed-nickel-sphere-orbit-${index + 1}.png`) });
  }

  const restoredPose = JSON.parse(await preview.getAttribute("data-camera-pose"));
  await page.getByRole("button", { name: "Macro 8×" }).click();
  await page.getByRole("button", { name: "Exit Macro", exact: true }).waitFor();
  await waitForRender();
  const pose = JSON.parse(await preview.getAttribute("data-camera-pose"));
  assert.equal(pose.zoom, 8);
  const macro = await pixels(preview);
  assert.ok(compare(anisotropyOn, macro).changedPixels > 500, "macro framing should change the visible sampled surface");
  if (evidence) await page.locator('[data-testid="coupon-B"]').screenshot({ path: path.join(evidence, "brushed-nickel-sphere-8x-macro.png") });
  await page.getByRole("button", { name: "Exit Macro" }).click();
  await waitForRender();
  assert.deepEqual(JSON.parse(await preview.getAttribute("data-camera-pose")), restoredPose, "exiting macro must restore the exact pre-macro view");
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ geometry: "Material Sphere", finish: "WINC Brushed Nickel", linearOnVsOff: onOffDiff, directionChange: angleDiff, grooveDepthOnVsOff: grooveDiff, groovePitch008Vs016: pitchDiff, anisotropyZeroVs075: anisotropyDiff, orbitViews: orbitPoses.length, macroZoom: pose.zoom, exactCameraRestoration: true, browserErrors: errors, evidence: evidence ?? null }, null, 2));
} finally {
  await browser.close();
}
