/** Read-only calibration checks. Run the controlled planar comparison first. */
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";

const origin = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const output = process.env.G1_EVIDENCE_DIR;
const parityDirectory = process.env.G1_PLANAR_PARITY_DIR;
assert.ok(output, "Provide an evidence output directory");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--enable-webgl"] });
const report = { browser: browser.version(), pitch: [], grain: {}, light: {}, copper: {}, errors: [] };
const file = name => path.join(output, name);
const background = [36, 36, 38];

async function decoded(png) {
  return sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
}

function difference(a, b) {
  assert.deepEqual(a.info, b.info);
  let count = 0;
  let max = 0;
  for (let i = 0; i < a.data.length; i += 3) {
    const delta = Math.max(...[0, 1, 2].map(k => Math.abs(a.data[i + k] - b.data[i + k])));
    if (delta > 0) count++;
    max = Math.max(max, delta);
  }
  return { count, max, total: a.info.width * a.info.height };
}

const luma = (data, index) => .2126 * data[index] + .7152 * data[index + 1] + .0722 * data[index + 2];

function measure(frame, base) {
  const { data, info: { width, height } } = frame;
  const levels = [];
  let x = 0, y = 0, xx = 0, yy = 0, xy = 0, weight = 0;
  for (let i = 0; i < data.length; i += 3) {
    if ([0, 1, 2].every(k => data[i + k] === background[k])) continue;
    const value = luma(data, i);
    levels.push(value);
    const delta = base && Math.max(0, value - luma(base.data, i) - 1);
    if (!delta) continue;
    const px = i / 3 % width, py = Math.floor(i / 3 / width);
    x += delta * px; y += delta * py;
    xx += delta * px * px; yy += delta * py * py; xy += delta * px * py;
    weight += delta;
  }
  levels.sort((a, b) => a - b);
  const quantile = q => +levels[Math.floor((levels.length - 1) * q)].toFixed(2);
  const radians = weight > 0 ? Math.atan2(2 * (xy / weight - x * y / weight ** 2),
    xx / weight - yy / weight - (x * x - y * y) / weight ** 2) / 2 : null;
  return { size: [width, height], samples: levels.length, luma05: quantile(.05), median: quantile(.5),
    luma95: quantile(.95), contrast90: +(quantile(.95) - quantile(.05)).toFixed(2),
    highlightDirectionDegrees: radians === null ? null : +(radians * 180 / Math.PI).toFixed(1) };
}

function grooveDirections(withGrooves, withoutGrooves) {
  const { width, height } = withGrooves.info;
  const residue = (x, y) => {
    const offset = (y * width + x) * 3;
    return luma(withGrooves.data, offset) - luma(withoutGrooves.data, offset);
  };
  const seam = width / 2;
  const halfHeight = Math.floor(height / 2);
  let across = 0, along = 0, seamJump = 0, largestCrossGrooveJump = 0;
  for (let y = halfHeight - 60; y < halfHeight + 60; y++) {
    for (let x = seam - 110; x < seam + 110; x++) {
      const sample = residue(x, y);
      const dx = Math.abs(sample - residue(x - 1, y));
      across += dx;
      along += Math.abs(sample - residue(x, y - 1));
      if (x === seam) seamJump = Math.max(seamJump, dx);
      else largestCrossGrooveJump = Math.max(largestCrossGrooveJump, dx);
    }
  }
  return { across, along, seamJump, largestCrossGrooveJump };
}

async function sheet(name, frames) {
  const width = 300, height = 174, cols = 3;
  const tiles = await Promise.all(frames.map(async ([label, png], index) => {
    const image = await sharp(png).resize(width, height - 24, { fit: "contain", background: "#242426" }).png().toBuffer();
    const caption = Buffer.from(`<svg width="${width}" height="24"><rect width="100%" height="100%" fill="#121316"/><text x="8" y="17" font-family="sans-serif" font-size="13" fill="#eee">${label}</text></svg>`);
    const left = index % cols * width, top = Math.floor(index / cols) * height;
    return [{ input: image, left, top }, { input: caption, left, top: top + height - 24 }];
  }));
  await sharp({ create: { width: width * cols, height: height * Math.ceil(frames.length / cols), channels: 3, background: "#121316" } })
    .composite(tiles.flat()).png().toFile(file(name + ".png"));
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(10000);
  page.on("pageerror", error => report.errors.push(error.stack ?? error.message));
  page.on("console", message => {
    if (/THREE[.]WebGLProgram|shader error|WebGL: INVALID/i.test(message.text())) report.errors.push(message.text());
  });
  await page.route("**/*", route =>
    [origin, "https://fonts.googleapis.com", "https://fonts.gstatic.com"].includes(new URL(route.request().url()).origin)
      ? route.continue() : route.abort());
  await page.goto(origin + "/designer-studio/calibration/g1", { waitUntil: "domcontentloaded" });
  const field = name => page.getByLabel(name, { exact: true });
  const button = name => page.getByRole("button", { name, exact: true });
  const view = page.getByTestId("coupon-B");
  const canvas = view.locator("canvas");
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  if (await button("Reject All").isVisible()) await button("Reject All").click();
  await page.evaluate(() => document.fonts.ready);
  const state = () => view.evaluate(node => JSON.parse(node.dataset.calibrationState));
  const frame = async () => {
    await page.waitForFunction(() => {
      const view = document.querySelector('[data-testid="coupon-B"]');
      const canvas = view?.querySelector("canvas");
      return canvas?.width > 100 && canvas.dataset.calibrationFrame === view.dataset.calibrationState;
    }, { timeout: 10000 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.deepEqual(report.errors, []);
  };
  const select = async (label, value) => {
    await field(label).selectOption(String(value));
    await frame();
  };
  const number = async (label, value) => {
    await field(label).fill(String(value));
    await field(label).blur();
    await frame();
  };
  const preset = async code => {
    await field("Search finishes").fill(code);
    await page.locator(".fl-library-list button").filter({ hasText: code }).click();
    await frame();
  };
  const open = async title => {
    const details = page.locator("details").filter({ has: page.getByText(title, { exact: true }) });
    if (!(await details.evaluate(node => node.open))) await details.locator("summary").click();
  };
  await frame();
  assert.equal(await page.locator(".fl-workspace > *").count(), 3);
  await page.screenshot({ path: file("workspace-1440x900.png"), animations: "disabled" });
  await page.addStyleTag({ content: `
    [data-testid="coupon-B"] {
      position: fixed !important; top: 0; left: 0; width: 884px !important; height: 445px !important;
      min-height: 445px !important; max-height: 445px !important;
    }
    [data-testid="coupon-B"], [data-testid="coupon-B"] * { pointer-events: none !important; }
  ` });

  const capture = async name => {
    await frame();
    const result = await canvas.evaluate(async element => {
      const resource = performance.getEntriesByType("resource")
        .find(entry => /(?:@react-three_fiber|react-three-fiber\.esm)\.js(?:\?|$)/.test(entry.name));
      const { _roots } = await import(resource.name);
      const store = _roots.get(element)?.store;
      const gl = element.getContext("webgl2");
      for (let attempt = 0; attempt < 60; attempt++) {
        const current = store.getState();
        if (current.size.width === 884 && current.size.height === 445 && current.scene.environment) break;
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
      const { scene, camera, gl: renderer } = store.getState();
      renderer.render(scene, camera);
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const meshes = [];
      scene.traverse(object => {
        if (!object.isMesh) return;
        const position = object.geometry.getAttribute("position");
        const volume = object.geometry.getAttribute("g1ProductMm");
        const mm = object.geometry.getAttribute("g1SurfaceMm");
        object.geometry.computeBoundingBox();
        meshes.push({ volumeMatchesPositions: volume ? volume.array.every((v, i) => v === position.array[i]) : null,
          seam: mm?.count === 514 ? [mm.getX(0), mm.getX(256)] : null,
          diameter: object.geometry.boundingBox.max.x - object.geometry.boundingBox.min.x,
          shader: object.material.customProgramCacheKey(), anisotropy: object.material.anisotropy });
      });
      return {
        png: element.toDataURL("image/png").split(",")[1], meshes,
        exposure: renderer.toneMappingExposure, viewport: Array.from(gl.getParameter(gl.VIEWPORT)),
        gpu: gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
        projection: camera.projectionMatrix.toArray(),
      };
    });
    assert.deepEqual(result.viewport, [0, 0, 884, 445]);
    assert.equal(result.exposure, .92);
    assert.deepEqual(report.errors, []);
    const png = Buffer.from(result.png, "base64");
    if (name) await writeFile(file(name + ".png"), png);
    const { png: unused, ...settings } = result;
    return { png, pixels: await decoded(png), settings };
  };

  const parity = [];
  if (parityDirectory) {
    const planar = JSON.parse(await readFile(path.join(parityDirectory, "copper-repeatability-controlled.json"), "utf8"));
    assert.equal(planar.pinFramebuffer, true);
    for (const shape of ["disc", "coupon"]) {
      const comparisons = planar.fixtures[shape].cross;
      assert.ok(comparisons.length > 0);
      assert.ok(comparisons.every(pair => pair.identicalActualProjection && pair.differingPixels === 0 && pair.maxChannelDelta === 0));
      report.copper[shape] = { comparisons: comparisons.length, differingPixels: 0, maxChannelDelta: 0 };
      for (const [id, label] of [["baseline-1-1", "baseline"], ["candidate-1-1", "R5B-R01"]]) {
        const sample = planar.samples.find(sample => sample.shape === shape && sample.id === id);
        parity.push([shape + " " + label, await readFile(path.join(parityDirectory, sample.artifact))]);
      }
    }
    await sheet("copper-planar-regression", parity);
  } else {
    report.copper = { status: "NOT_VERIFIED", reason: "Controlled pre-R5B planar parity evidence was not supplied to this run" };
  }

  await preset("CYC-0002");
  await select("Preview geometry", "cylinder");
  await open("Surface brushing");
  for (const diameter of [15, 30, 60]) {
    await select("Cylinder diameter", diameter);
    for (const requested of [.005, .08, 2]) {
      await number("Groove pitch (mm)", requested);
      const { effectivePitch, recipe, sizeMm } = await state();
      assert.equal(sizeMm, diameter);
      assert.equal(recipe.groovePitch, requested);
      assert.ok(effectivePitch >= .005 && effectivePitch <= 2);
      const periods = Math.round(Math.PI * diameter / effectivePitch);
      assert.ok(Math.abs(effectivePitch * periods - Math.PI * diameter) < 1e-12);
      assert.ok(await page.getByText(`Pitch requested ${requested} mm · effective ${effectivePitch.toFixed(9)} mm`).isVisible());
      const { settings } = await capture(undefined);
      assert.deepEqual(settings.meshes.map(mesh => mesh.diameter), [diameter]);
      assert.ok(Math.abs(settings.meshes[0].seam[1] - Math.PI * diameter) < .0001);
      assert.equal(settings.meshes[0].anisotropy, .8);
      report.gpu = settings.gpu;
      report.pitch.push({ diameter, requested, effectivePitch, periods, seam: settings.meshes[0].seam });
    }
  }
  await number("Groove pitch (mm)", .08);
  await select("Cylinder diameter", 30);
  await number("Orbit pitch", -28);
  for (let yaw = -180; yaw < 180; yaw += 15) {
    await number("Orbit yaw", yaw);
    await capture(yaw % 90 === 0 ? "nickel-cylinder-orbit-" + (yaw + 360) % 360 : undefined);
  }
  await number("Orbit yaw", 0);
  // View the cylinder's side wall directly; looking down its open Y axis
  // would produce a blank frame after the R5 fixture orientation correction.
  await number("Orbit pitch", 0);
  const beforeMacro = (await state()).pose;
  const normal = await capture(undefined);
  await button("Macro 8×").click();
  const macro = await capture("nickel-cylinder-seam-macro");
  const depth = (await state()).recipe.grooveDepth;
  const depthField = "Groove depth, peak-to-valley (mm)";
  await number(depthField, 0);
  const noGroovesMacro = await capture("nickel-cylinder-seam-macro-zero-depth");
  await button("Exit Macro").click();
  assert.deepEqual((await state()).pose, beforeMacro);
  const noGrooves = await capture(undefined);
  report.cylinderGrooveDepth = { normal: difference(normal.pixels, noGrooves.pixels), macro: difference(macro.pixels, noGroovesMacro.pixels) };
  assert.ok(report.cylinderGrooveDepth.macro.count > report.cylinderGrooveDepth.normal.count);
  report.cylinderGrooveDirection = grooveDirections(macro.pixels, noGroovesMacro.pixels);
  assert.ok(report.cylinderGrooveDirection.across > report.cylinderGrooveDirection.along);
  assert.ok(report.cylinderGrooveDirection.seamJump <= report.cylinderGrooveDirection.largestCrossGrooveJump);
  await number(depthField, depth);
  await button("Reset camera").click();
  await button("Macro 8×").click();
  await capture("nickel-cylinder-macro");
  await button("Exit Macro").click();
  await select("Lighting", "direction");
  await number("Inspection light angle (°)", 225);
  const brushed = await capture("nickel-cylinder-anisotropy-0.8");
  await number("Anisotropy", 0);
  const isotropic = await capture("nickel-cylinder-anisotropy-0");
  report.cylinderAnisotropy = {
    difference: difference(brushed.pixels, isotropic.pixels),
    brushed: measure(brushed.pixels, isotropic.pixels),
  };
  assert.ok(report.cylinderAnisotropy.difference.count > 0);
  await select("Lighting", "studio");
  await preset("CYC-0031");
  assert.equal((await state()).recipe.brushMode, "circular");
  assert.equal(await field("Brush mode").inputValue(), "off");
  assert.ok(await page.getByText("This cylinder supports axial linear brushing only. Its saved circular brush is preserved and rendered as off here.").isVisible());
  assert.equal((await state()).effectivePitch, undefined);
  assert.equal((await capture(undefined)).settings.meshes[0].anisotropy, 0);
  await select("Preview geometry", "sphere");

  for (const [code, name] of [["CYC-0012", "matt-brass"], ["CYC-0108", "rubber"]]) {
    await preset(code);
    await button("Reset camera").click();
    const normal = await capture(name + "-sphere-normal");
    assert.ok(normal.settings.meshes[0].volumeMatchesPositions);
    await button("Macro 8×").click();
    const stateAtMacro = (await state()).pose;
    const macro = await capture(name + "-sphere-macro");
    await number("Orbit yaw", 105);
    const orbit = await capture(name + "-sphere-macro-orbit");
    assert.ok(orbit.settings.meshes[0].volumeMatchesPositions);
    assert.ok(difference(macro.pixels, orbit.pixels).count > 0);
    await button("Reset camera").click();
    await button("Macro 8×").click();
    const repeat = await capture(undefined);
    assert.deepEqual((await state()).pose, stateAtMacro);
    assert.equal(difference(macro.pixels, repeat.pixels).count, 0, "Grain repeats at identical camera");
    await open("Microtexture");
    await number("Grain strength", 0);
    const macroNoGrain = await capture(undefined);
    await button("Exit Macro").click();
    const normalNoGrain = await capture(undefined);
    report.grain[name] = { normal: difference(normal.pixels, normalNoGrain.pixels),
      macro: difference(macro.pixels, macroNoGrain.pixels), repeat: difference(macro.pixels, repeat.pixels) };
    assert.ok(report.grain[name].macro.count > 0);
    await button("Reset recipe").click();
  }

  await select("Preview geometry", "disc");
  await button("Reset camera").click();
  for (const [code, name] of [["CYC-0002", "nickel"], ["CYC-0013", "gold"], ["CYC-0004", "gun-metal"], ["CYC-0109", "pearl"]]) {
    await preset(code);
    await select("Lighting", "studio");
    const reference = await state();
    const studio = await capture(undefined);
    const frames = [["Studio reference", studio.png]];
    report.light[name] = { studio: measure(studio.pixels), sweep: [] };
    await select("Lighting", "direction");
    for (let angle = 0; angle < 360; angle += 45) {
      await number("Inspection light angle (°)", angle);
      const settings = await state();
      assert.equal(settings.lightAngle, angle);
      assert.equal(settings.lightIntensity, 350);
      assert.deepEqual(settings.recipe, reference.recipe);
      assert.deepEqual(settings.pose, reference.pose);
      const current = await capture(undefined);
      assert.deepEqual(current.settings.projection, studio.settings.projection);
      frames.push([`Studio + directional ${angle}°`, current.png]);
      const response = measure(current.pixels, studio.pixels);
      if (name === "nickel") assert.ok(response.median > 30, "Nickel has visible return at every azimuth");
      report.light[name].sweep.push({ angle, ...response, versusStudio: difference(current.pixels, studio.pixels) });
    }
    await sheet("inspection-" + name, frames);
  }
  assert.deepEqual(report.errors, []);
  report.passed = true;
  report.status = parityDirectory ? "PASS" : "PARTIAL";
} finally {
  await writeFile(file("measurements.json"), JSON.stringify(report, null, 2) + "\n");
  await browser.close();
}
console.log(report.status === "PASS"
  ? "R5B fixtures, planar copper parity and studio/directional sweeps verified."
  : "R5B fixtures and studio/directional sweeps verified; overall qualification is PARTIAL because planar copper parity was not supplied.");
