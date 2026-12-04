import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { stageAppearance } from "../lib/appearance.mjs";
import { sharp } from "../lib/calibration.mjs";

const OUT = process.env.SELECTION_OUT || "/tmp/wincyc-outline-evidence";

async function countBlue(canvas) {
  const { data, info } = await sharp(canvas).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let count = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    const [r, g, b] = data.subarray(i, i + 3);
    if (b > 135 && r > 20 && r < 125 && g > 55 && g < 180 && b > r * 1.5) count++;
  }
  return count;
}

async function sampleDelta(first, second) {
  const a = await sharp(first).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const b = await sharp(second).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual(a.info, b.info, "canvas dimensions stay fixed when selection guides toggle");
  const points = [[400, 400], [430, 400], [450, 350], [450, 500], [650, 300], [100, 100], [650, 700]];
  let maxDelta = 0;
  for (const [x, y] of points) {
    const offset = (y * a.info.width + x) * a.info.channels;
    maxDelta = Math.max(maxDelta, Math.abs(a.data[offset] - b.data[offset]), Math.abs(a.data[offset + 1] - b.data[offset + 1]), Math.abs(a.data[offset + 2] - b.data[offset + 2]));
  }
  return maxDelta;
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
      const screenshotCanvas = async () => page.screenshot({
        clip: { x: canvasBounds.x, y: canvasBounds.y, width: Math.min(700, canvasBounds.width), height: canvasBounds.height },
      });
      let on;
      let blueOn = 0;
      const candidateCount = model === "polo" ? Math.min(24, await rows.count()) : 1;
      const candidates = [];
      for (let index = 0; index < candidateCount; index++) {
        const row = rows.nth(index);
        await row.getByTestId("part-select").click();
        await page.waitForTimeout(180);
        const candidate = await screenshotCanvas();
        const visibleBlue = await countBlue(candidate);
        candidates.push({ index, visibleBlue });
        if (visibleBlue > blueOn) {
          on = candidate;
          blueOn = visibleBlue;
        }
        if (visibleBlue > 20) break;
      }
      assert.ok(on, "selection candidate should be captured");
      await writeFile(`${OUT}/${suffix}-canvas-guides-on.png`, on);
      await page.screenshot({ path: `${OUT}/${suffix}-guides-on.png` });
      assert.ok(blueOn > 20, `${suffix}: expected visible blue screen-space selection contour, candidates ${JSON.stringify(candidates)}`);
      await page.getByTestId("view-editing-guides").click();
      await page.waitForTimeout(500);
      const off = await screenshotCanvas();
      const blueOff = await countBlue(off);
      await writeFile(`${OUT}/${suffix}-canvas-guides-off.png`, off);
      await page.screenshot({ path: `${OUT}/${suffix}-guides-off.png` });
      assert.ok(blueOff < blueOn / 3, `${suffix}: guide toggle should remove most contour pixels (${blueOn} on, ${blueOff} off)`);
      const materialPixelDelta = await sampleDelta(on, off);
      assert.ok(materialPixelDelta <= 3, `${suffix}: representative material/background samples should remain visually stable, max channel delta ${materialPixelDelta}`);
      assert.equal(await page.locator('[data-testid="part-row"][data-selected="true"]').count(), 1, "hiding guides preserves selected part state");
      results.push({ model, blueOn, blueOff, materialPixelDelta, selectionPreserved: true });
    } finally {
      await restore();
    }
  }
  return results;
}
