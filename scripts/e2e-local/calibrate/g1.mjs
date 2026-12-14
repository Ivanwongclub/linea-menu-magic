/** Run against Vite dev: G1_EVIDENCE_DIR=/absolute/path node scripts/e2e-local/calibrate/g1.mjs */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const evidence = process.env.G1_EVIDENCE_DIR;
if (evidence) await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1540, height: 1050 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (/THREE\.|shader error|WebGL: INVALID/i.test(message.text()) && message.type() !== "info") errors.push(message.text());
  });
  await page.route("**/*", (route) => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
  // The regular Lab library now opens on the first WINC recipe. This
  // regression compares the retained CYC-0031 compatibility fixture, so
  // select that existing fixture in this isolated dev test response only.
  await page.route(/\/src\/features\/editor\/pages\/MaterialCalibration\.tsx(?:\?|$)/, async (route) => {
    const response = await route.fetch();
    let source = await response.text();
    const initialSelection = "const initialCode = loadLastSelectedWincFinish() ?? WINC_FINISHES[0].id;";
    assert.ok(source.includes(initialSelection), "MaterialCalibration initial selection changed; update this fixture hook");
    source = source.replace(initialSelection, 'const initialCode = "CYC-0031";');
    const initialAssignment = "const initialAssignment = wincFinishAssignment(initialFinish);";
    assert.ok(source.includes(initialAssignment), "MaterialCalibration assignment initialization changed; update this fixture hook");
    source = source.replace(initialAssignment, "const initialAssignment = REPRESENTATIVE_PRESETS[initialCode] ?? wincFinishAssignment(initialFinish);");
    const initialIdentity = "selectedCode: initialFinish.id";
    assert.ok(source.includes(initialIdentity), "MaterialCalibration identity initialization changed; update this fixture hook");
    source = source.replace(initialIdentity, "selectedCode: initialCode");
    await route.fulfill({ response, body: source });
  });
  await page.goto(new URL("/designer-studio/calibration/g1", base).href, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
  const consent = page.getByRole("button", { name: "Reject All" });
  if (await consent.isVisible()) await consent.click();
  const select = (label, value) => page.getByLabel(label, { exact: true }).selectOption(value);
  await select("Preview geometry", "coupon");
  // Keep renderer buffers at one resolution while preview controls expand and
  // collapse; pixel comparisons must not include responsive canvas resizing.
  await page.addStyleTag({ content: ".fl-views{flex:none!important;height:630px!important}.fl-view{min-height:0!important}.fl-canvas{height:600px!important;min-height:0!important;flex:none!important}" });
  await page.waitForFunction(() => document.querySelector('[data-testid="coupon-B"] canvas')?.height === 600);
  await page.getByRole("button", { name: "Compare A/B" }).click();
  async function fill(label, value) {
    const control = page.getByLabel(label, { exact: true });
    await control.evaluate((element) => {
      const group = element.closest("details");
      if (group) group.open = true;
    });
    await control.fill(String(value));
    await control.blur();
  }
  async function reset() {
    await page.getByRole("button", { name: "Reset recipe" }).click();
    await page.getByRole("heading", { name: "CYC-0031 reference" }).waitFor();
  }
  const canvas = (side) => page.getByTestId(`coupon-${side}`).locator("canvas");
  async function waitForFrame() {
    await page.waitForFunction(() => ["A", "B"].every((side) => {
      const view = document.querySelector(`[data-testid="coupon-${side}"]`);
      return view && view.querySelector("canvas")?.dataset.calibrationFrame === view.dataset.calibrationState;
    }));
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  }
  const shot = async (file, side) => {
    if (!evidence) return;
    await waitForFrame();
    await (side ? page.getByTestId(`coupon-${side}`) : page).screenshot({ path: path.join(evidence, file) });
  };

  // Capture decoded canvas pixels in-browser, avoiding PNG compression and
  // comparisons against CSS, layout, or hover-state artefacts.
  async function capture(key, side = "B") {
    await waitForFrame();
    await canvas(side).evaluate((source, name) => {
      const scratch = document.createElement("canvas");
      scratch.width = source.width;
      scratch.height = source.height;
      const ctx = scratch.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(source, 0, 0);
      window.g1Frames ??= {};
      const frame = ctx.getImageData(0, 0, source.width, source.height);
      frame.cameraPose = source.dataset.cameraPose;
      window.g1Frames[name] = frame;
    }, key);
  }

  function compare(a, b) {
    return page.evaluate(([a, b]) => {
      const first = window.g1Frames[a];
      const second = window.g1Frames[b];
      if (first.width !== second.width || first.height !== second.height) throw new Error("Cannot compare different canvas sizes");
      let sum = 0;
      let changed = 0;
      for (let i = 0; i < first.data.length; i += 4) {
        const delta = Math.abs(first.data[i] - second.data[i]) + Math.abs(first.data[i + 1] - second.data[i + 1])
          + Math.abs(first.data[i + 2] - second.data[i + 2]);
        sum += delta;
        if (delta > 3) changed++;
      }
      return { mean: sum / (first.width * first.height * 3), changed };
    }, [a, b]);
  }

  await capture("legacy", "A");
  await capture("editor");
  await shot("01-before-legacy.png", "A");
  await shot("02-after-g1-editor.png", "B");
  await shot("03-cyc-0031-comparison.png");
  // Compare both render paths sequentially in one WebGL canvas. Independent
  // contexts have small, repeatable PMREM raster differences even when both
  // use the same compiler, which should not be mistaken for material drift.
  await select("View B", "shared");
  await capture("shared");
  const shared = await compare("shared", "editor");
  assert.ok(shared.mean < 0.06, `Shared/compiler mismatch: ${JSON.stringify(shared)}`);
  assert.ok((await compare("legacy", "editor")).changed > 1000, "G1 output should differ from the compatibility render");
  console.log("Shared calibration and actual editor model pixel comparison", shared);
  await select("View B", "editor");
  await select("View A", "shared");
  await shot("04-shared-editor-parity.png");

  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  await fill("Groove pitch (mm)", 0.75);
  await fill("Groove depth, peak-to-valley (mm)", 0.035);
  const controls = [
    ["Reflectance tint", "#5391b4"], ["Oxide colour", "#b6f561"], ["Tone", 0.6], ["Metalness", 0.7],
    ["Roughness", 0.63], ["Anisotropy", 0.3], ["Groove pitch (mm)", 1.15], ["Groove depth, peak-to-valley (mm)", 0.095],
    ["Grain size (mm)", 0.4], ["Grain strength", 0.8], ["Oxidation coverage", 0.75], ["Patina spread", 0.9],
    ["Clearcoat", 0.78], ["Texture seed", 77], ["Brush X (mm)", 4], ["Brush Y (mm)", -2],
    ["Oxide X (mm)", 3], ["Oxide Y (mm)", -2],
  ];
  for (const [name, value] of controls) {
    await capture("before");
    const initial = await page.getByLabel(name, { exact: true }).inputValue();
    await fill(name, value);
    await capture("after");
    const change = await compare("before", "after");
    assert.ok(change.changed > 20, `Control did not alter rendered pixels: ${name} ${JSON.stringify(change)}`);
    await fill(name, initial);
  }
  await capture("before");
  await select("Patina distribution", "uniform");
  await capture("after");
  assert.ok((await compare("before", "after")).changed > 100);
  await fill("Clearcoat", 0.9);
  await capture("before");
  await fill("Clearcoat roughness", 0.7);
  await capture("after");
  assert.ok((await compare("before", "after")).changed > 100);
  await select("Brush mode", "linear");
  await capture("before");
  await fill("Groove offset (mm)", 0.27);
  await capture("after");
  assert.ok((await compare("before", "after")).changed > 100);

  // Brush origin cannot move grain or patina when groove depth and anisotropy are zero.
  await reset();
  await fill("Brush X (mm)", 4);
  await fill("Groove depth, peak-to-valley (mm)", 0);
  await fill("Anisotropy", 0);
  await capture("offset");
  await reset();
  await fill("Groove depth, peak-to-valley (mm)", 0);
  await fill("Anisotropy", 0);
  await capture("unshifted");
  const independent = await compare("offset", "unshifted");
  assert.equal(independent.changed, 0, JSON.stringify(independent));

  // Isolate the anisotropic BRDF from grooves, texture noise, and the environment.
  await select("Lighting", "direction");
  await select("Brush mode", "linear");
  await fill("Reflectance tint", "#d0d0d0");
  await fill("Oxidation coverage", 0);
  await fill("Grain strength", 0);
  await fill("Groove depth, peak-to-valley (mm)", 0);
  await fill("Roughness", 0.22);
  await fill("Anisotropy", 0.75);
  await capture("horizontal-grooves");
  await shot("05-linear-grooves-0-deg.png");
  await fill("Groove angle (°)", 90);
  await capture("vertical-grooves");
  await shot("06-linear-grooves-90-deg.png");
  const directionResponse = await compare("horizontal-grooves", "vertical-grooves");
  assert.ok(directionResponse.changed > 1000, `Rotating the linear brush did not rotate its highlight: ${JSON.stringify(directionResponse)}`);
  await select("Brush mode", "off");
  await capture("off");
  assert.ok((await compare("off", "vertical-grooves")).changed > 100);
  console.log("All 23 editable recipe and projected brush-offset controls changed rendered pixels");
  console.log("Fixed-light same-canvas brush-angle response", directionResponse);

  // Extreme subpixel circular grooves should converge to the zero-depth render.
  await reset();
  await select("Brush mode", "circular");
  await select("Coupon width", "60");
  await fill("Grain strength", 0);
  await fill("Oxidation coverage", 0);
  await fill("Groove pitch (mm)", 0.005);
  await fill("Groove depth, peak-to-valley (mm)", 0.1);
  await capture("subpixel");
  await fill("Groove depth, peak-to-valley (mm)", 0);
  await capture("flat");
  const alias = await compare("subpixel", "flat");
  assert.ok(alias.changed < 5, `Subpixel grooves alias: ${JSON.stringify(alias)}`);
  console.log("Subpixel circular grooves against zero depth", alias);

  // Recover the rendered circular groove period from the centre row in physical mm.
  await fill("Anisotropy", 0);
  await fill("Roughness", 0.35);
  await fill("Groove depth, peak-to-valley (mm)", 0.06);
  await fill("Groove pitch (mm)", 0.8);
  await capture("size-60");
  await select("Coupon width", "30");
  await capture("size-30");
  const periods = await page.evaluate(() => [30, 60].map((size) => {
    const { width, height, data } = window.g1Frames[`size-${size}`];
    const pose = JSON.parse(window.g1Frames[`size-${size}`].cameraPose);
    const position = pose.position;
    const target = pose.target;
    const normalize = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n); };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const forward = normalize(target.map((x, i) => x - position[i]));
    const right = normalize(cross(forward, [0, 1, 0]));
    const cameraUp = cross(right, forward);
    const aspect = width / height;
    const tanHalfFov = Math.tan(35 * Math.PI / 360) / pose.zoom;
    const physicalRadius = (pixelX) => {
      const ndcX = 2 * pixelX / width - 1;
      const ray = forward.map((x, i) => x + right[i] * ndcX * tanHalfFov * aspect);
      const distance = -position[2] / ray[2];
      const point = position.map((x, i) => x + ray[i] * distance);
      return Math.hypot(point[0] - target[0], point[1] - target[1]);
    };
    const centre = Math.floor(height / 2) * width + Math.floor(width / 2);
    let best = { mm: 0, power: 0 };
    for (let mm = 0.6; mm < 1; mm += 0.002) {
      let re = 0;
      let im = 0;
      for (let dx = 35; dx < 185; dx++) {
        const response = data[(centre + dx + 1) * 4] - data[(centre + dx) * 4];
        const phase = physicalRadius(width / 2 + dx) * 2 * Math.PI / mm;
        re += response * Math.cos(phase);
        im += response * Math.sin(phase);
      }
      const power = re * re + im * im;
      if (power > best.power) best = { mm, power };
    }
    return best;
  }));
  assert.ok(periods.every(({ mm, power }) => Math.abs(mm - 0.8) < 0.03 && power > 1000), `Pitch drift: ${JSON.stringify(periods)}`);
  await shot("07-circular-grooves-resolved.png");
  console.log("Recovered circular pitch in mm, at 30 mm and 60 mm coupon widths", periods);

  await reset();
  await select("Lighting", "balanced");
  await page.locator("details").evaluateAll((groups) => groups.forEach((group) => {
    group.open = group.querySelector("summary")?.textContent?.includes("Colour and reflection") ?? false;
  }));
  await capture("reset");
  assert.ok((await compare("editor", "reset")).mean < 0.06, "Returning to the original recipe changed render output");
  assert.deepEqual(errors, []);
  console.log("G1 calibration browser checks passed");
} finally {
  await browser.close();
}
