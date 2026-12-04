import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { stageAppearance } from "../lib/appearance.mjs";
import { sharp } from "../lib/calibration.mjs";

const OUT = process.env.SELECTION_OUT || "/tmp/wincyc-outline-evidence";

async function compareOutlinePixels(withOutline, withoutOutline) {
  const a = await sharp(withOutline).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const b = await sharp(withoutOutline).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual(a.info, b.info, "outline comparison dimensions match");
  let changedPixels = 0;
  let maxChannelDelta = 0;
  let totalChangedDelta = 0;
  for (let i = 0; i < a.data.length; i += a.info.channels) {
    const delta = Math.max(
      Math.abs(a.data[i] - b.data[i]),
      Math.abs(a.data[i + 1] - b.data[i + 1]),
      Math.abs(a.data[i + 2] - b.data[i + 2]),
    );
    if (delta > 1) {
      changedPixels++;
      totalChangedDelta += delta;
      maxChannelDelta = Math.max(maxChannelDelta, delta);
    }
  }
  return {
    changedPixels,
    maxChannelDelta,
    meanChangedChannelDelta: changedPixels ? totalChangedDelta / changedPixels : 0,
  };
}

async function captureWithoutOutline(page, guideToggle, capture) {
  assert.equal(await guideToggle.getAttribute("aria-pressed"), "true", "selection guides are enabled before baseline capture");
  await guideToggle.click();
  await page.waitForTimeout(250);
  const image = await capture();
  await guideToggle.click();
  await page.waitForTimeout(250);
  return image;
}

async function screenshotCanvasClip(page, clip) {
  const panel = page.locator('[data-testid="selection-appearance-panel"]');
  if (await panel.count() === 0) return page.screenshot({ clip });
  const previousVisibility = await panel.evaluate((element) => element.style.visibility);
  await panel.evaluate((element) => { element.style.visibility = "hidden"; });
  try {
    return await page.screenshot({ clip });
  } finally {
    await panel.evaluate((element, visibility) => { element.style.visibility = visibility; }, previousVisibility);
  }
}

async function sampleDelta(first, second) {
  const a = await sharp(first).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const b = await sharp(second).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual(a.info, b.info, "canvas dimensions stay fixed when selection guides toggle");
  const points = [[600, 400], [550, 430], [600, 480], [650, 450], [100, 100], [650, 700]];
  let maxDelta = 0;
  for (const [x, y] of points) {
    const offset = (y * a.info.width + x) * a.info.channels;
    maxDelta = Math.max(maxDelta, Math.abs(a.data[offset] - b.data[offset]), Math.abs(a.data[offset + 1] - b.data[offset + 1]), Math.abs(a.data[offset + 2] - b.data[offset + 2]));
  }
  return maxDelta;
}

async function sampleAnimationFrames(page) {
  return page.evaluate(() => new Promise((resolve) => {
    let frames = 0;
    const start = performance.now();
    const tick = (now) => {
      frames++;
      if (now - start >= 500) resolve(frames * 2);
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
}

export default async function ({ page, base, admin, editor, h }) {
  await mkdir(OUT, { recursive: true });
  const results = [];
  for (const model of ["polo", "dome"]) {
    const suffix = model === "polo" ? "flat-product" : "curved-dome";
    const { product, restore } = await stageAppearance(admin, "sample-buckles-cord-locks", `e2e-outline-${suffix}.obj`, { model });
    try {
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(`${base}/designer-studio/editor/new?product=${product.slug}`, { waitUntil: "networkidle" });
      await h.dismissCookies();
      const viewport = page.getByTestId("editor-viewport");
      await viewport.locator("canvas").first().waitFor({ timeout: 40000 });
      const canvas = viewport.locator("canvas").first();
      const partToggle = page.getByTestId("parts-toggle");
      if (await partToggle.getAttribute("aria-expanded") !== "true") await partToggle.click();
      await page.waitForFunction(() => document.querySelector('[data-testid="parts-toggle"]')?.getAttribute("aria-expanded") === "true");
      const rows = page.getByTestId("part-row");
      await rows.first().waitFor({ timeout: 30000 }).catch(async () => {
        const report = await viewport.getAttribute("data-parts");
        throw new Error(`part row absent after opening parts; open=${await partToggle.getAttribute("aria-expanded")}, parts=${report}`);
      });
      const canvasBounds = await canvas.boundingBox();
      assert.ok(canvasBounds);
      const desktopClip = { x: canvasBounds.x, y: canvasBounds.y, width: Math.min(700, canvasBounds.width), height: canvasBounds.height };
      const desktopModelClip = {
        x: canvasBounds.x + 120,
        y: canvasBounds.y + 100,
        width: Math.min(600, canvasBounds.width - 160),
        height: Math.min(600, canvasBounds.height - 150),
      };
      const screenshotCanvas = async () => screenshotCanvasClip(page, desktopClip);
      const screenshotDesktopModel = async () => screenshotCanvasClip(page, desktopModelClip);
      const guideToggle = page.getByTestId("view-editing-guides");
      assert.equal(await guideToggle.getAttribute("aria-pressed"), "true", "selection guides are enabled by default");
      let on;
      let desktopOnModel;
      const candidateCount = model === "polo" ? Math.min(24, await rows.count()) : 1;
      const candidates = [];
      for (let index = 0; index < candidateCount; index++) {
        const row = rows.nth(index);
        await row.getByTestId("part-select").click();
        await page.waitForTimeout(180);
        const candidate = await screenshotCanvas();
        const candidateModel = await screenshotDesktopModel();
        const withoutContour = await captureWithoutOutline(page, guideToggle, screenshotDesktopModel);
        const contrast = await compareOutlinePixels(candidateModel, withoutContour);
        candidates.push({ index, changedPixels: contrast.changedPixels });
        if (contrast.changedPixels > 20) {
          on = candidate;
          desktopOnModel = candidateModel;
          break;
        }
      }
      assert.ok(on, "selection candidate should be captured");
      await writeFile(`${OUT}/${suffix}-canvas-guides-on.png`, on);
      await page.screenshot({ path: `${OUT}/${suffix}-guides-on.png` });
      const desktopOutline = await compareOutlinePixels(desktopOnModel, await captureWithoutOutline(page, guideToggle, screenshotDesktopModel));
      assert.ok(desktopOutline.changedPixels > 20, `${suffix}: expected a visible subtle screen-space selection contour, candidates ${JSON.stringify(candidates)}`);
      assert.ok(desktopOutline.meanChangedChannelDelta < 50, `${suffix}: contour should remain visually subtle (mean changed channel delta ${desktopOutline.meanChangedChannelDelta})`);
      await page.getByTestId("view-editing-guides").click();
      await page.waitForTimeout(500);
      const off = await screenshotCanvas();
      await writeFile(`${OUT}/${suffix}-canvas-guides-off.png`, off);
      await page.screenshot({ path: `${OUT}/${suffix}-guides-off.png` });
      const materialPixelDelta = await sampleDelta(on, off);
      assert.ok(materialPixelDelta <= 3, `${suffix}: representative material/background samples should remain visually stable, max channel delta ${materialPixelDelta}`);
      assert.equal(await page.locator('[data-testid="part-row"][data-selected="true"]').count(), 1, "hiding guides preserves selected part state");

      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(700);
      await canvas.scrollIntoViewIfNeeded();
      assert.equal(await guideToggle.getAttribute("aria-pressed"), "false", "desktop guide toggle left guides disabled");
      await guideToggle.click();
      await page.waitForTimeout(300);
      const mobileBounds = await canvas.boundingBox();
      assert.ok(mobileBounds);
      const mobileClip = {
        x: Math.max(0, mobileBounds.x),
        y: Math.max(0, mobileBounds.y),
        width: Math.max(1, Math.min(mobileBounds.width, 390 - Math.max(0, mobileBounds.x))),
        height: Math.max(1, Math.min(mobileBounds.height, 844 - Math.max(0, mobileBounds.y))),
      };
      const mobileModelClip = {
        x: Math.max(0, mobileBounds.x + 40),
        y: Math.max(0, mobileBounds.y + 70),
        width: Math.max(1, Math.min(270, 390 - Math.max(0, mobileBounds.x + 40))),
        height: Math.max(1, Math.min(200, 844 - Math.max(0, mobileBounds.y + 70))),
      };
      const screenshotMobileModel = async () => screenshotCanvasClip(page, mobileModelClip);
      const mobileOn = await screenshotCanvasClip(page, mobileClip);
      const mobileOnModel = await screenshotMobileModel();
      await writeFile(`${OUT}/${suffix}-mobile-canvas-guides-on.png`, mobileOn);
      await page.screenshot({ path: `${OUT}/${suffix}-mobile-guides-on-390x844.png` });
      const mobileFramesOn = await sampleAnimationFrames(page);
      await guideToggle.click();
      await page.waitForTimeout(300);
      const mobileOff = await screenshotCanvasClip(page, mobileClip);
      await writeFile(`${OUT}/${suffix}-mobile-canvas-guides-off.png`, mobileOff);
      await page.screenshot({ path: `${OUT}/${suffix}-mobile-guides-off-390x844.png` });
      const mobileFramesOff = await sampleAnimationFrames(page);
      const mobileOffModel = await screenshotMobileModel();
      await writeFile(`${OUT}/${suffix}-mobile-model-guides-on.png`, mobileOnModel);
      await writeFile(`${OUT}/${suffix}-mobile-model-guides-off.png`, mobileOffModel);
      const mobileOutline = await compareOutlinePixels(mobileOnModel, mobileOffModel);
      assert.equal(await page.locator('[data-testid="part-row"][data-selected="true"]').count(), 1, "mobile guide toggle preserves selected part state");
      results.push({ model, desktopOutline, materialPixelDelta, mobileOutline, mobileContourDetected: mobileOutline.changedPixels > 0, mobileFramesOn, mobileFramesOff, selectionPreserved: true });
    } finally {
      await restore();
    }
  }
  return results;
}
