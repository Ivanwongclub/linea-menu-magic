/** Compare pre-R4B and current copper framebuffers with the same Chromium process. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";

const baseline = process.env.G1_BASELINE_URL;
assert.ok(baseline, "Set G1_BASELINE_URL to the dev server for the exported pre-R4B source");
const candidate = process.env.G1_BASE_URL ?? "http://127.0.0.1:4185";
const out = process.env.G1_EVIDENCE_DIR;
const earlier = process.env.G1_R4B_BEFORE_DIR;
const pinFramebuffer = process.env.G1_PIN_FRAMEBUFFER === "1";
if (out) await mkdir(out, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--enable-webgl"] });
const fixtures = (process.env.G1_COPPER_FIXTURES ?? "disc,coupon,sphere").split(",");
assert.ok(fixtures.every(shape => ["disc", "coupon", "sphere"].includes(shape)), "Unknown copper parity fixture");
const comparison = { browser: browser.version(), pinFramebuffer, samples: [], fixtures: {} };
const samples = { baseline: {}, candidate: {} };
const recorded = new Set();

async function pixels(buffer) {
  return sharp(buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
}

function difference(a, b) {
  assert.deepEqual(a.info, b.info);
  let pixels = 0;
  let maxChannelDelta = 0;
  for (let i = 0; i < a.data.length; i += 3) {
    const max = Math.max(
      Math.abs(a.data[i] - b.data[i]),
      Math.abs(a.data[i + 1] - b.data[i + 1]),
      Math.abs(a.data[i + 2] - b.data[i + 2]),
    );
    if (max) pixels++;
    maxChannelDelta = Math.max(maxChannelDelta, max);
  }
  return { differingPixels: pixels, maxChannelDelta, totalPixels: a.info.width * a.info.height };
}

async function capture(origin, variant, trial) {
  const viewport = { width: 1440, height: 900 };
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => {
      if (/THREE[.]WebGLProgram|shader error|WebGL: INVALID/i.test(m.text())) errors.push(m.text());
    });
    await page.route("**/*", route =>
      [new URL(origin).origin, "https://fonts.googleapis.com", "https://fonts.gstatic.com"].includes(new URL(route.request().url()).origin)
        ? route.continue() : route.abort(),
    );
    await page.goto(new URL("/designer-studio/calibration/g1", origin).href, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "Material & Finish Lab" }).waitFor();
    const consent = page.getByRole("button", { name: "Reject All", exact: true });
    if (await consent.isVisible()) {
      await consent.click();
      await consent.waitFor({ state: "detached" });
    }
    await page.evaluate(() => document.fonts.ready);
    if (pinFramebuffer) {
      // Fix the measurement box at whole CSS pixels to prevent viewport
      // rounding at a half-pixel. This style applies only to the test page.
      await page.addStyleTag({ content: '[data-testid="coupon-B"] { position: fixed !important; top: 0; left: 0; width: 884px !important; height: 445px !important; min-height: 445px !important; max-height: 445px !important; }' });
    }
    for (const shape of fixtures) {
      await page.getByLabel("Preview geometry", { exact: true }).selectOption(shape);
      await page.waitForFunction(async ({ shape, pinFramebuffer }) => {
        const w = document.querySelector('[data-testid="coupon-B"]');
        const c = w?.querySelector("canvas");
        if (!c || c.dataset.calibrationFrame !== w.dataset.calibrationState ||
          JSON.parse(w.dataset.calibrationState).shape !== shape) return false;
        if (!pinFramebuffer) return true;
        const resource = performance.getEntriesByType("resource")
          .find(entry => /(?:@react-three_fiber|react-three-fiber\.esm)\.js(?:\?|$)/.test(entry.name));
        if (!resource) return false;
        const { _roots } = await import(resource.name);
        const current = _roots.get(c)?.store.getState();
        return current?.size.width === 884 && current.size.height === 445 && Boolean(current.scene.environment);
      }, { shape, pinFramebuffer });
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      const view = page.getByTestId("coupon-B").locator("canvas");
      for (let read = 1; read <= 2; read++) {
        const { image, actualProjection, ...settings } = await view.evaluate(async (c, pinFramebuffer) => {
          const gl = c.getContext("webgl2");
          const ext = gl.getExtension("WEBGL_debug_renderer_info");
          const resource = performance.getEntriesByType("resource")
            .find(entry => /(?:@react-three_fiber|react-three-fiber\.esm)\.js(?:\?|$)/.test(entry.name));
          if (!resource) throw new Error("Cannot locate the R3F development module for projection verification");
          const { _roots } = await import(resource.name);
          const store = _roots.get(c)?.store;
          if (pinFramebuffer) {
            // ResizeObserver can deliver a queued measurement between reads.
            // Read pixels in the same task as the matching viewport check.
            for (let attempt = 0; attempt < 60; attempt++) {
              const current = store?.getState();
              const viewport = gl.getParameter(gl.VIEWPORT);
              if (current?.size.width === 884 && current.size.height === 445 &&
                viewport[2] === 884 && viewport[3] === 445 && current.scene.environment) break;
              await new Promise(resolve => requestAnimationFrame(resolve));
            }
          }
          const sceneState = store?.getState();
          if (!sceneState) throw new Error("Cannot read the calibration canvas projection");
          // Render the measured camera and existing scene before the controlled
          // read. An on-demand frame can still contain pre-resize pixels.
          if (pinFramebuffer) sceneState.gl.render(sceneState.scene, sceneState.camera);
          return {
            image: c.toDataURL("image/png").split(",")[1],
            state: JSON.parse(c.dataset.calibrationFrame),
            pose: JSON.parse(c.dataset.cameraPose),
            size: [c.width, c.height],
            gpu: gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
            attributes: gl.getContextAttributes(),
            actualProjection: {
              matrix: sceneState.camera.projectionMatrix.toArray(),
              size: [sceneState.size.width, sceneState.size.height],
              viewport: Array.from(gl.getParameter(gl.VIEWPORT)),
              hasEnvironment: sceneState.scene.environment !== null,
            },
          };
        }, pinFramebuffer);
        if (pinFramebuffer) {
          assert.deepEqual(actualProjection.size, [884, 445]);
          assert.deepEqual(actualProjection.viewport, [0, 0, 884, 445]);
          assert.equal(actualProjection.hasEnvironment, true);
        }
        const sample = Buffer.from(image, "base64");
        const id = variant + "-" + trial + "-" + read;
        const decoded = await pixels(sample);
        const hash = createHash("sha256").update(decoded.data).digest("hex");
        const artifact = "repeatability-" + shape + "-" + hash.slice(0, 12) + ".png";
        (samples[variant][shape] ??= []).push({ id, settings, actualProjection, image: decoded });
        comparison.samples.push({ shape, id, viewport, exposure: .92, pixelRatio: 1, hash, artifact, actualProjection, ...settings });
        if (out && !recorded.has(artifact)) await writeFile(path.join(out, artifact), sample);
        recorded.add(artifact);
        await page.evaluate(() => new Promise(r => requestAnimationFrame(r)));
      }
    }
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

try {
  for (let trial = 1; trial <= 3; trial++) {
    await capture(baseline, "baseline", trial);
    await capture(candidate, "candidate", trial);
  }
  for (const shape of fixtures) {
    const a = samples.baseline[shape];
    const b = samples.candidate[shape];
    const previous = earlier && shape !== "coupon" ? await pixels(await readFile(path.join(earlier, "copper-" + shape + ".png"))) : null;
    const previousBaseline = earlier ? await pixels(await readFile(path.join(earlier, "before-copper-" + shape + ".png"))) : null;
    const stats = (x, y) => {
      assert.deepEqual(x.settings, y.settings, "Different render inputs installed for " + shape);
      return {
        a: x.id, b: y.id,
        identicalActualProjection: JSON.stringify(x.actualProjection) === JSON.stringify(y.actualProjection),
        ...difference(x.image, y.image),
      };
    };
    comparison.fixtures[shape] = {
      withinBaseline: a.flatMap((x, i) => a.slice(i + 1).map(y => stats(x, y))),
      withinCandidate: b.flatMap((x, i) => b.slice(i + 1).map(y => stats(x, y))),
      cross: a.flatMap(x => b.map(y => stats(x, y))),
      ...(previousBaseline ? { againstArchivedBaseline: [...a, ...b].map(x => ({ id: x.id, ...difference(x.image, previousBaseline) })) } : {}),
      ...(previous ? { againstArchivedCandidate: [...a, ...b].map(x => ({ id: x.id, ...difference(x.image, previous) })) } : {}),
    };
  }
  if (out) {
    const filename = pinFramebuffer ? "copper-repeatability-controlled.json" : "copper-repeatability.json";
    await writeFile(path.join(out, filename), JSON.stringify(comparison, null, 2) + "\n");
  }
  const summary = Object.fromEntries(Object.entries(comparison.fixtures).map(([shape, groups]) => [
    shape,
    Object.fromEntries(Object.entries(groups).map(([key, records]) => [key, {
      pairCount: records.length,
      distinctDifferences: [...new Set(records.map(r => r.differingPixels + "/" + r.maxChannelDelta))],
    }])),
  ]));
  console.log(JSON.stringify(summary, null, 2));
  assert.ok(
    Object.values(comparison.fixtures).every(result => result.cross.every(pair =>
      pair.identicalActualProjection && pair.differingPixels === 0)),
    "Strict copper parity failed for a repeated baseline/candidate comparison.",
  );
} finally {
  await browser.close();
}
