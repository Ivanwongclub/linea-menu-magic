/** Run against local Vite with the sample catalogue product available. */
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR;
const localDatabase = process.env.G1_CATALOGUE_URL ?? "http://127.0.0.1:54321";
const shankModel = process.env.G1_SHANK_MODEL;
if (evidence) await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--enable-webgl"] });
const report = { fixtures: [], checks: [] };

try {
  async function open(options = {}) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, ...options });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
      if (/THREE[.]WebGLProgram|shader error|WebGL: INVALID/i.test(message.text())) errors.push(message.text());
    });
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
      if (shankModel && url.pathname === "/rest/v1/products" &&
          url.searchParams.get("slug") === "eq.20mm-shank-button-stl") {
        if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
        assert.equal(route.request().method(), "GET");
        return route.fulfill({ headers, json: [{
          id: "shank-fixture",
          slug: "20mm-shank-button-stl",
          name: "20 mm Shank Button",
          model_storage_path: "g1-shank-fixture.stl",
          model_scale_status: "confirmed",
          model_scale_factor: 1,
        }] });
      }
      if (shankModel && url.pathname === "/storage/v1/object/public/product-models/g1-shank-fixture.stl") {
        return route.fulfill({ path: shankModel, headers, contentType: "application/octet-stream" });
      }
      const localRead = url.origin === new URL(localDatabase).origin && ["GET", "HEAD", "OPTIONS"].includes(route.request().method());
      if (url.origin === new URL(base).origin || (!shankModel && localRead) || ["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname))
        return route.continue();
      return route.abort();
    });
    await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
    const consent = page.getByRole("button", { name: "Reject All" });
    if (await consent.isVisible()) {
      await consent.click();
      await consent.waitFor({ state: "detached" });
    }
    await page.evaluate(() => document.fonts.ready);
    return { page, errors };
  }

  const button = (page, name) => page.getByRole("button", { name, exact: true });
  const view = (page, side = "B") => page.getByTestId("coupon-" + side);
  const canvas = (page, side = "B") => view(page, side).locator("canvas");
  const state = (page, side = "B") => view(page, side).evaluate(node => JSON.parse(node.dataset.calibrationState));
  const pose = (page, side = "B") => canvas(page, side).evaluate(node => JSON.parse(node.dataset.cameraPose));

  async function frame(page, sides = ["B"]) {
    await page.waitForFunction(sides => sides.every(side => {
      const w = document.querySelector('[data-testid="coupon-' + side + '"]');
      const c = w?.querySelector("canvas");
      return c?.width > 50 && c.height > 50 && c.dataset.calibrationFrame === w.dataset.calibrationState;
    }), sides, { timeout: 15000 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
  }

  async function screenshot(page, name) {
    if (evidence) await page.screenshot({ path: path.join(evidence, name + ".png"), animations: "disabled" });
  }

  async function couponPixels(page) {
    return canvas(page).evaluate(c => {
      const read = document.createElement("canvas"); read.width = c.width; read.height = c.height;
      const ctx = read.getContext("2d"); ctx.drawImage(c, 0, 0);
      const pixels = ctx.getImageData(0, 0, read.width, read.height).data;
      let copper = 0;
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > pixels[i + 2] + 15) copper++;
      return copper;
    });
  }

  const { page, errors } = await open();
  await frame(page);
  assert.equal((await state(page)).shape, "disc");
  const home = await pose(page);
  assert.ok(home.position[0] > 0 && home.position[1] > 0 && home.position[2] > 0);
  assert.equal(await button(page, "Undo").isDisabled(), true);
  assert.equal(await button(page, "Redo").isDisabled(), true);

  for (const [shape, mapped] of [["disc", 1], ["plate", 1], ["sphere", 0], ["product", 0], ["coupon", 1]]) {
    await page.getByLabel("Preview geometry", { exact: true }).selectOption(shape);
    await frame(page);
    assert.equal((await state(page)).shape, shape);
    assert.equal(Number(await view(page).getAttribute("data-mapped-parts")), mapped);
    const oblique = await couponPixels(page);
    assert.ok(oblique > 200, shape + " did not render");
    await screenshot(page, shape + "-oblique");
    await button(page, "Front view").click();
    await frame(page);
    const front = await couponPixels(page);
    assert.ok(front > 200, shape + " did not render from the front");
    await screenshot(page, shape + "-front");
    report.fixtures.push({ shape, mapped, obliqueCopperPixels: oblique, frontCopperPixels: front, sizeMm: (await state(page)).sizeMm });
  }
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("disc");
  await frame(page);
  await page.getByLabel("Orbit yaw", { exact: true }).fill("160");
  await page.getByLabel("Orbit yaw", { exact: true }).blur();
  await frame(page);
  assert.ok((await pose(page)).position[2] < 0);
  assert.ok(await couponPixels(page) > 200, "Rear surface did not render");
  await screenshot(page, "disc-rear");
  await button(page, "Reset camera").click();

  const box = await canvas(page).boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 95, y + 36, { steps: 9 });
  await page.mouse.up();
  await frame(page);
  const dragged = await pose(page);
  assert.notDeepEqual(dragged.position, home.position);
  await page.mouse.wheel(0, -170);
  await frame(page);
  const zoomed = await pose(page);
  assert.ok(Math.hypot(...zoomed.position) < Math.hypot(...dragged.position));

  const beforeMacro = (await state(page)).pose;
  await button(page, "Macro 8×").click();
  await frame(page);
  assert.equal((await state(page)).pose.zoom, beforeMacro.zoom * 8);
  await screenshot(page, "disc-macro");
  await button(page, "Exit Macro").click();
  await frame(page);
  assert.deepEqual((await state(page)).pose, beforeMacro);
  assert.deepEqual(await pose(page), zoomed);
  report.checks.push("Mouse orbit, wheel zoom, and exact macro camera restoration.");

  const roughness = page.getByLabel("Roughness", { exact: true });
  const roughSlider = page.getByRole("slider", { name: "Roughness slider", exact: true });
  const rough = async value => { await roughness.fill(String(value)); await roughness.blur(); await frame(page); };
  const currentRough = async () => (await state(page)).recipe.roughness;
  const shift = await roughSlider.boundingBox();
  await page.mouse.move(shift.x + shift.width * .38, shift.y + shift.height / 2);
  await page.mouse.down();
  await page.mouse.move(shift.x + shift.width * .66, shift.y + shift.height / 2, { steps: 10 });
  await page.mouse.up();
  await frame(page);
  const afterDrag = await currentRough();
  assert.ok(afterDrag > .5 && afterDrag < .8);
  await button(page, "Undo").click();
  assert.equal(await currentRough(), .4);
  assert.equal(await button(page, "Undo").isDisabled(), true, "One drag must make one entry");
  await page.keyboard.press("Control+y");
  assert.equal(await currentRough(), afterDrag);
  await page.keyboard.press("Meta+z");
  assert.equal(await currentRough(), .4);
  await page.keyboard.press("Meta+Shift+z");
  assert.equal(await currentRough(), afterDrag);
  await rough(.62);
  await page.getByText("Reflectance tint", { exact: true }).locator("input").fill("#cfcfcf");
  assert.equal((await state(page)).recipe.baseColour.toLowerCase(), "#cfcfcf");
  await button(page, "Undo").click();
  assert.equal((await state(page)).recipe.baseColour.toUpperCase(), "#FFFFFF");
  await button(page, "Redo").click();
  assert.equal((await state(page)).recipe.baseColour.toLowerCase(), "#cfcfcf");
  const search = page.getByRole("textbox", { name: "Search finishes" });
  await search.fill("CYC-0031");
  await page.keyboard.press("Control+z");
  assert.equal((await state(page)).recipe.baseColour.toLowerCase(), "#cfcfcf", "Text editing shortcut changed material");
  await search.fill("");
  report.checks.push("Undo, redo, slider coalescing, colour changes and text-editing shortcut isolation.");

  await button(page, "Save A baseline").click();
  await frame(page, ["A", "B"]);
  assert.equal((await state(page, "A")).recipe.roughness, .62);
  const aBox = await canvas(page, "A").boundingBox();
  const ax = aBox.x + aBox.width / 2, ay = aBox.y + aBox.height / 2;
  await page.mouse.move(ax, ay);
  await page.mouse.down();
  await page.mouse.move(ax - 60, ay + 20, { steps: 8 });
  await page.mouse.up();
  await frame(page, ["A", "B"]);
  assert.deepEqual((await state(page, "A")).pose, (await state(page, "B")).pose);
  assert.deepEqual(await pose(page, "A"), await pose(page, "B"));
  await rough(.8);
  await button(page, "Overwrite A baseline").click();
  assert.equal((await state(page, "A")).recipe.roughness, .8);
  await button(page, "Undo").click();
  assert.equal((await state(page, "A")).recipe.roughness, .62);
  await button(page, "Redo").click();
  assert.equal((await state(page, "A")).recipe.roughness, .8);
  await button(page, "Undo").click();
  assert.equal((await state(page, "A")).recipe.roughness, .62);

  await button(page, "Restore A").click();
  assert.equal(await currentRough(), .62);
  await button(page, "Undo").click();
  assert.equal(await currentRough(), .8);
  await button(page, "Clear baseline").click();
  assert.equal(await button(page, "Restore A").isDisabled(), true);
  await button(page, "Undo").click();
  assert.equal(await button(page, "Restore A").isEnabled(), true);
  assert.equal((await state(page, "A")).recipe.roughness, .62);
  await screenshot(page, "disc-ab");
  await button(page, "Exit A/B").click();
  assert.equal(await view(page, "A").count(), 0);
  assert.equal(await currentRough(), .8);
  await button(page, "Reset camera").click();
  await frame(page);
  assert.deepEqual(await pose(page), home);
  assert.equal(await currentRough(), .8);

  await button(page, "Reset recipe").click();
  assert.equal(await currentRough(), .4);
  await button(page, "Undo").click();
  assert.equal(await currentRough(), .8);
  await page.locator(".fl-library-list button.fl-active").click();
  assert.equal(await currentRough(), .4);
  await button(page, "Undo").click();
  assert.equal(await currentRough(), .8);
  await page.getByLabel("Preview geometry", { exact: true }).selectOption("plate");
  await frame(page);
  assert.equal(await currentRough(), .8);
  await button(page, "Compare A/B").click();
  await frame(page, ["A", "B"]);
  assert.equal((await state(page, "A")).shape, "plate");
  assert.equal((await state(page)).shape, "plate");
  report.checks.push("A/B pose and geometry synchronization, explicit mode exit, baseline save/overwrite/restore/clear history, camera and recipe resets, preset selection and recipe preservation.");
  assert.deepEqual(errors, []);

  const mobile = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await frame(mobile.page);
  await canvas(mobile.page).scrollIntoViewIfNeeded();
  const touchBox = await canvas(mobile.page).boundingBox();
  const mx = Math.round(touchBox.x + touchBox.width / 2), my = Math.round(touchBox.y + touchBox.height / 2);
  const cdp = await mobile.page.context().newCDPSession(mobile.page);
  const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  const start = await pose(mobile.page);
  await touch("touchStart", { x: mx, y: my, id: 1 });
  await touch("touchMove", { x: mx + 55, y: my + 25, id: 1 });
  await touch("touchEnd");
  await frame(mobile.page);
  const orbit = await pose(mobile.page);
  assert.notDeepEqual(orbit.position, start.position);
  await touch("touchStart", { x: mx - 25, y: my, id: 1 }, { x: mx + 25, y: my, id: 2 });
  await touch("touchMove", { x: mx - 65, y: my, id: 1 }, { x: mx + 65, y: my, id: 2 });
  await touch("touchEnd");
  await frame(mobile.page);
  assert.ok(Math.hypot(...(await pose(mobile.page)).position) < Math.hypot(...orbit.position));
  await screenshot(mobile.page, "disc-mobile-orbit");
  assert.equal(await mobile.page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(mobile.errors, []);
  report.checks.push("Mobile touch orbit and two-finger pinch zoom at 390 × 844.");

  report.renderer = await canvas(page).evaluate(c => {
    const gl = c.getContext("webgl2"), debug = gl.getExtension("WEBGL_debug_renderer_info");
    return debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  if (evidence) await writeFile(path.join(evidence, "browser-verification.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
