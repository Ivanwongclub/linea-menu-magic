// Whole-model opacity persists, affects the rendered model, and participates in history.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { sharp } from "../lib/calibration.mjs";
import { openEditorFor, stageAppearance, waitForRecipe } from "../lib/appearance.mjs";

const OUT = process.env.MODEL_OPACITY_OUT || "/Users/a1234/.codex/visualizations/2026/12/05/wincyc-base-opacity";

async function pixelDelta(left, right) {
  const a = await sharp(left).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const b = await sharp(right).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual(a.info, b.info);
  let changedPixels = 0;
  let maxChannelDelta = 0;
  for (let i = 0; i < a.data.length; i += a.info.channels) {
    const delta = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
    if (delta > 2) changedPixels++;
    maxChannelDelta = Math.max(maxChannelDelta, delta);
  }
  return { changedPixels, maxChannelDelta };
}

export default async function ({ page, base, admin, editor, h }) {
  await mkdir(OUT, { recursive: true });
  const { product, restore } = await stageAppearance(admin, "sample-metal-pendants-brand-badges", "e2e-model-opacity.obj");
  let designId;
  try {
    await admin.from("designs").delete().eq("product_id", product.id).eq("owner_id", editor.userId);
    await h.login(editor);
    await page.setViewportSize({ width: 1440, height: 1000 });
    designId = await openEditorFor(page, base, product, "freezeCamera=1");
    const canvas = page.getByTestId("editor-viewport").locator("canvas").first();
    await page.getByTestId("model-opacity-input").waitFor();
    assert.equal(await page.getByTestId("model-opacity-input").inputValue(), "100");
    const opaque = await canvas.screenshot();
    await writeFile(`${OUT}/model-opacity-100.png`, opaque);
    await page.evaluate(() => document.fonts.ready);

    const opacity = page.getByTestId("model-opacity-input");
    await opacity.fill("45");
    await opacity.press("Tab");
    await waitForRecipe(page, admin, designId, recipe => recipe.base_opacity === 0.45, "whole-model opacity autosave");
    await page.waitForTimeout(500);
    const translucent = await canvas.screenshot();
    await writeFile(`${OUT}/model-opacity-45.png`, translucent);
    const delta = await pixelDelta(opaque, translucent);
    assert.ok(delta.changedPixels > 500, `opacity should visibly affect the actual model; ${JSON.stringify(delta)}`);
    await page.screenshot({ path: `${OUT}/workspace-model-opacity-45.png`, fullPage: true });
    await page.getByTestId("undo").click();
    await page.waitForFunction(() => document.querySelector('[data-testid="model-opacity-input"]')?.value === "100");
    await page.getByTestId("redo").click();
    await page.waitForFunction(() => document.querySelector('[data-testid="model-opacity-input"]')?.value === "45");
    await page.reload({ waitUntil: "networkidle" });
    await page.getByTestId("model-opacity-input").waitFor();
    assert.equal(await page.getByTestId("model-opacity-input").inputValue(), "45", "saved design restores the edited model opacity");
    const persisted = await admin.from("designs").select("draft_recipe").eq("id", designId).single();
    if (persisted.error) throw persisted.error;
    assert.equal(persisted.data.draft_recipe.base_opacity, 0.45);
    await page.screenshot({ path: `${OUT}/workspace-model-opacity-reloaded.png`, fullPage: true });
    return { product: product.slug, designId, opacity: 0.45, delta, screenshots: OUT };
  } finally {
    if (designId) await admin.from("designs").delete().eq("id", designId);
    await restore();
  }
}
