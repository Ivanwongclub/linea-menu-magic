/** Run against the local calibration route. Set G1_EVIDENCE_DIR for captures and G1_R4B_BEFORE_DIR for pre-patch framebuffers. */
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";

const origin = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR;
const before = process.env.G1_R4B_BEFORE_DIR;
const primers = [
  ["CYC-0013", "gold", [1, .782, .344]],
  ["CYC-0002", "nickel", [.66, .609, .526]],
  ["CYC-0012", "brass", [.91, .778, .423]],
  ["CYC-0031", "copper", [.955, .638, .538]],
  ["CYC-0004", "gun-metal", [.10608, .1105, .11934]],
  ["CYC-0106", "enamel", null],
  ["CYC-0109", "pearl", null],
  ["CYC-0108", "rubber", null],
];

if (evidence) await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--enable-webgl"] });
const report = { captures: [], optics: {}, regressions: [], issues: [] };
const errors = [];

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (/THREE[.]WebGLProgram|shader error|WebGL: INVALID/i.test(message.text())) errors.push(message.text());
  });
  await page.route("**/*", route =>
    [new URL(origin).origin, "https://fonts.googleapis.com", "https://fonts.gstatic.com"].includes(new URL(route.request().url()).origin)
      ? route.continue() : route.abort(),
  );

  function button(name) { return page.getByRole("button", { name, exact: true }); }
  function field(name) { return page.getByLabel(name, { exact: true }); }
  function view(side = "B") { return page.getByTestId("coupon-" + side); }
  const headline = page.locator(".fl-header p").first();
  const activePreset = page.locator(".fl-library-list .fl-active strong");
  const frame = async (sides = ["B"]) => {
    await page.waitForFunction(sides => sides.every(side => {
      const w = document.querySelector('[data-testid="coupon-' + side + '"]');
      const canvas = w?.querySelector("canvas");
      return canvas?.width > 100 && canvas.dataset.calibrationFrame === w.dataset.calibrationState;
    }), sides, { timeout: 10000 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.deepEqual(errors, [], "WebGL shader or page error");
  };
  const state = side => view(side).evaluate(node => JSON.parse(node.dataset.calibrationState));
  const selectFinish = async code => {
    await field("Search finishes").fill(code);
    await page.locator(".fl-library-list button").filter({ hasText: code }).click();
    await frame();
    assert.equal(await activePreset.textContent(), code);
    assert.match(await headline.textContent(), new RegExp("^" + code));
  };
  const fill = async (label, value) => {
    await field(label).fill(String(value));
    await field(label).blur();
    await frame();
  };
  const openCoating = async () => {
    const group = page.locator(".fl-inspector details").filter({ has: page.locator("summary", { hasText: /^Coating$/ }) });
    if (!(await group.evaluate(element => element.open))) await group.locator("summary").click();
  };
  const getFrame = async (side = "B") => {
    return view(side).locator("canvas").evaluate(c => {
      const gl = c.getContext("webgl2");
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      return {
        png: c.toDataURL("image/png").split(",")[1],
        pixels: [c.width, c.height],
        gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        settings: JSON.parse(c.dataset.calibrationFrame),
      };
    });
  };
  const capture = async (name, side = "B") => {
    await frame([side]);
    const { png, ...settings } = await getFrame(side);
    const buffer = Buffer.from(png, "base64");
    if (evidence) await writeFile(path.join(evidence, name + ".png"), buffer);
    report.captures.push({ name, side, ...settings });
    return buffer;
  };
  const difference = async (a, b) => {
    const [x, y] = await Promise.all([a, b].map(png => sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })));
    assert.deepEqual(x.info, y.info);
    let changed = 0;
    for (let i = 0; i < x.data.length; i += 3) {
      if (x.data[i] !== y.data[i] || x.data[i + 1] !== y.data[i + 1] || x.data[i + 2] !== y.data[i + 2]) changed++;
    }
    return changed;
  };
  const buffers = {};
  await page.goto(new URL("/designer-studio/calibration/g1", origin).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  const consent = button("Reject All");
  if (await consent.isVisible()) {
    await consent.click();
    await consent.waitFor({ state: "detached" });
  }
  await page.evaluate(() => document.fonts.ready);
  await frame();
  assert.equal(await page.locator(".fl-library-list button").count(), 135);
  assert.equal(await page.locator(".fl-library-list button:enabled").count(), 8);
  const defaultPose = (await state()).pose;
  for (const shape of ["disc", "sphere"]) {
    await field("Preview geometry").selectOption(shape);
    await frame();
    for (const [code, name, optical] of primers) {
      await selectFinish(code);
      const entry = await state();
      assert.equal(entry.shape, shape);
      assert.equal(entry.lighting, "studio");
      assert.deepEqual(entry.pose, defaultPose);
      assert.equal(entry.recipe.metalness, optical ? 1 : 0);
      assert.deepEqual(entry.recipe.conductorF0 ?? null, optical);
      assert.equal(await field("Dielectric IOR").count(), optical ? 0 : 1);
      assert.equal(await view().getAttribute("data-mapped-parts"), shape === "sphere" ? "0" : "1");
      if (shape === "sphere") assert.ok(await page.getByText("directional brushing and oxidation remain unsupported.", { exact: false }).isVisible());
      if (code !== "CYC-0031") assert.equal(await field("View B").locator('option[value="legacy"]').count(), 0);
      buffers[name + "-" + shape] = await capture(name + "-" + shape);
      const original = entry.recipe.roughness;
      const changed = original >= .8 ? .65 : original + .03;
      if (shape === "disc") {
        await fill("Roughness", changed);
        assert.match(await headline.textContent(), /^Custom calibration/);
        assert.equal((await state()).recipe.roughness, changed);
        await button("Reset recipe").click();
        await frame();
        assert.match(await headline.textContent(), new RegExp("^" + code));
        assert.equal((await state()).recipe.roughness, original);
      }
    }
  }

  if (before) {
    const couponBefore = await readFile(path.join(before, "before-copper-coupon.png"));
    for (const shape of ["disc", "sphere"]) {
      const baseline = await readFile(path.join(before, "before-copper-" + shape + ".png"));
      assert.equal(await difference(baseline, buffers["copper-" + shape]), 0, "Copper changed: " + shape);
    }
    await field("Preview geometry").selectOption("coupon");
    await selectFinish("CYC-0031");
    assert.equal(await difference(couponBefore, await capture("copper-coupon-parity")), 0);
    report.regressions.push("Identical copper framebuffers on disc, sphere and original coupon.");
  }

  await field("Preview geometry").selectOption("disc");
  await selectFinish("CYC-0002");
  await field("Lighting").selectOption("direction");
  await capture("nickel-inspection-light");
  await field("Lighting").selectOption("studio");
  await selectFinish("CYC-0031");
  await button("Macro 8×").click();
  await capture("copper-macro-8x");
  await button("Exit Macro").click();
  await frame();
  assert.deepEqual((await state()).pose, defaultPose);

  await selectFinish("CYC-0106");
  const enamel = await capture("enamel-ior-default");
  await fill("Dielectric IOR", 2.1);
  const changedIor = await capture("enamel-ior-2.1");
  report.optics.iorPixelsChanged = await difference(enamel, changedIor);
  assert.ok(report.optics.iorPixelsChanged > 100);
  await button("Reset recipe").click();
  await selectFinish("CYC-0109");
  await openCoating();
  const pearl = await capture("pearl-default");
  await fill("Film thickness (nm)", 430);
  const thickerFilm = await capture("pearl-film-430nm");
  report.optics.filmThicknessPixelsChanged = await difference(pearl, thickerFilm);
  assert.ok(report.optics.filmThicknessPixelsChanged > 100);
  await fill("Film IOR", 1.72);
  const higherFilmIor = await capture("pearl-film-ior-1.72");
  report.optics.filmIorPixelsChanged = await difference(thickerFilm, higherFilmIor);
  assert.ok(report.optics.filmIorPixelsChanged > 100);
  await fill("Pearl response (experimental)", 0);
  assert.equal(await field("Film thickness (nm)").count(), 0);
  assert.equal(await field("Film IOR").count(), 0);
  report.optics.pearlResponsePixelsChanged = await difference(higherFilmIor, await capture("pearl-response-off"));
  assert.ok(report.optics.pearlResponsePixelsChanged > 100);
  await button("Reset recipe").click();
  await button("Front view").click();
  await capture("pearl-angle-front");
  await button("Reset camera").click();
  await capture("pearl-angle-oblique");
  await fill("Orbit yaw", 68);
  await capture("pearl-angle-grazing");
  await button("Reset camera").click();

  await selectFinish("CYC-0106");
  await button("Save A baseline").click();
  await frame(["A", "B"]);
  await selectFinish("CYC-0108");
  assert.equal((await state("A")).recipe.baseColour, "#C1BFC6");
  assert.equal((await state()).recipe.baseColour, "#C8CCD3");
  await frame(["A", "B"]);
  if (evidence) await page.screenshot({ path: path.join(evidence, "enamel-vs-rubber.png"), animations: "disabled" });
  await button("Restore A").click();
  await frame(["A", "B"]);
  assert.match(await headline.textContent(), /^CYC-0106/);
  await button("Undo").click();
  await frame();
  assert.match(await headline.textContent(), /^CYC-0108/);
  await button("Redo").click();
  await frame();
  assert.match(await headline.textContent(), /^CYC-0106/);
  await fill("Roughness", .28);
  assert.match(await headline.textContent(), /^Custom calibration · source: WHITE ENAMEL/);
  await button("Overwrite A baseline").click();
  await frame(["A", "B"]);
  await selectFinish("CYC-0002");
  await button("Restore A").click();
  await frame();
  assert.match(await headline.textContent(), /^Custom calibration · source: WHITE ENAMEL/);
  await field("Search finishes").fill("");
  assert.equal(await activePreset.textContent(), "CYC-0106");
  assert.equal((await state()).recipe.roughness, .28);
  await button("Reset recipe").click();
  await frame();
  assert.match(await headline.textContent(), /^CYC-0106/);
  report.regressions.push("Eight editable recipes, cross-finish reset and undo/redo, standard and custom baseline restoration, and fallback labels.");

  const selectorA = field("View A");
  const checkRendererA = async (renderer, label, available, locked) => {
    await frame(["A", "B"]);
    assert.equal((await state("A")).renderer, renderer);
    assert.equal(await selectorA.inputValue(), renderer);
    assert.equal(await selectorA.locator("option:checked").textContent(), label);
    assert.deepEqual(await selectorA.locator("option").evaluateAll(options => options.map(option => option.value)), available);
    assert.equal(await selectorA.isDisabled(), locked);
  };
  const checkSharedA = () => checkRendererA("shared", "G1 calibration renderer", ["shared"], true);
  const checkLegacyA = () => checkRendererA("legacy", "Legacy renderer", ["legacy", "shared"], false);
  const screenshot = async name => {
    if (!evidence) return;
    await field("Search finishes").fill("");
    await page.screenshot({ path: path.join(evidence, name + ".png"), animations: "disabled" });
  };

  await selectFinish("CYC-0031");
  await checkSharedA();
  assert.equal((await state("A")).recipe.roughness, .28);
  await button("Clear baseline").click();
  await checkLegacyA();
  await button("Undo").click();
  await checkSharedA();
  assert.equal((await state("A")).recipe.roughness, .28);
  await button("Redo").click();
  await checkLegacyA();
  await selectorA.selectOption("shared");
  await checkRendererA("shared", "G1 calibration renderer", ["legacy", "shared"], false);
  await selectorA.selectOption("legacy");
  await checkLegacyA();
  await screenshot("ab-legacy-copper");

  for (const [codeA, codeB, name] of [
    ["CYC-0106", "CYC-0031", "ab-saved-enamel-vs-copper"],
    ["CYC-0013", "CYC-0002", "ab-saved-gold-vs-nickel"],
    ["CYC-0031", "CYC-0106", "ab-saved-copper-vs-enamel"],
  ]) {
    await selectFinish(codeA);
    const savedRecipe = (await state()).recipe;
    await button("Save A baseline").click();
    await selectFinish(codeB);
    await checkSharedA();
    assert.deepEqual((await state("A")).recipe, savedRecipe);
    assert.notDeepEqual((await state()).recipe, savedRecipe);
    await screenshot(name);
    await button("Restore A").click();
    await checkSharedA();
    assert.ok((await headline.textContent()).startsWith(codeA));
    assert.deepEqual((await state()).recipe, savedRecipe);
    await button("Undo").click();
    await checkSharedA();
    assert.ok((await headline.textContent()).startsWith(codeB));
    await button("Redo").click();
    await checkSharedA();
    assert.ok((await headline.textContent()).startsWith(codeA));
    await button("Clear baseline").click();
  }
  await checkLegacyA();
  await selectFinish("CYC-0106");
  await checkSharedA();
  report.regressions.push("View A selector value, label, options and availability match the rendered path for saved enamel/copper, gold/nickel, copper/enamel and live legacy copper. Preset switches preserve each saved recipe and factory identity. Restore and clear support Undo and Redo.");

  await button("Exit A/B").click();
  await field("Search finishes").fill("");
  if (evidence) await page.screenshot({ path: path.join(evidence, "workspace-1440x900.png"), animations: "disabled" });
  assert.deepEqual(errors, []);
} catch (error) {
  if (errors.length) report.issues.push(...errors);
  throw error;
} finally {
  if (evidence) await writeFile(path.join(evidence, "browser-verification.json"), JSON.stringify(report, null, 2) + "\n");
  await browser.close();
}
console.log(JSON.stringify({ captures: report.captures.length, optics: report.optics, regressions: report.regressions, issues: report.issues }, null, 2));
