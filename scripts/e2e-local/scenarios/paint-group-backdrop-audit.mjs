// Q01: confirm the Paint Group panel leaves the live Editor undimmed.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { sharp } from "../lib/calibration.mjs";
import { openEditorFor, stageAppearance } from "../lib/appearance.mjs";

async function meanViewportLuminance(png, viewport, dialog) {
  const left = Math.max(0, Math.floor(viewport.x));
  const top = Math.max(0, Math.floor(viewport.y));
  const width = Math.floor(viewport.width);
  const height = Math.floor(viewport.height);
  const { data, info } = await sharp(png).extract({ left, top, width, height }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let total = 0;
  let count = 0;
  for (let y = 0; y < info.height; y += 2) {
    const screenY = top + y;
    for (let x = 0; x < info.width; x += 2) {
      const screenX = left + x;
      if (dialog && screenX >= dialog.x && screenX < dialog.x + dialog.width && screenY >= dialog.y && screenY < dialog.y + dialog.height) continue;
      const offset = (y * info.width + x) * info.channels;
      total += 0.2126 * data[offset] + 0.7152 * data[offset + 1] + 0.0722 * data[offset + 2];
      count++;
    }
  }
  return { mean: total / count, samples: count };
}

export default async function ({ page, base, admin, editor, h }) {
  const { product, restore } = await stageAppearance(admin, "sample-eyelets-rivets", "e2e-paint-group-backdrop-audit.obj");
  let designId;
  try {
    await admin.from("designs").delete().eq("product_id", product.id).eq("owner_id", editor.userId);
    await h.login(editor);
    await page.setViewportSize({ width: 1440, height: 900 });
    designId = await openEditorFor(page, base, product, "freezeCamera=1");
    await h.dismissCookies();
    await page.getByTestId("add-paint-group").waitFor({ timeout: 20000 });
    const viewport = page.getByTestId("editor-viewport");
    const viewportBounds = await viewport.boundingBox();
    assert.ok(viewportBounds);
    const before = await page.screenshot();
    const dialog = page.getByTestId("paint-group-dialog");
    await page.getByTestId("add-paint-group").click();
    await dialog.waitFor({ timeout: 10000 });
    await page.waitForTimeout(350);
    const dialogBounds = await dialog.boundingBox();
    assert.ok(dialogBounds);
    const overlayStyle = await page.evaluate(() => {
      const overlay = [...document.querySelectorAll("div")].find(element => {
        const style = getComputedStyle(element);
        return style.position === "fixed" && style.backgroundColor === "rgba(0, 0, 0, 0.8)";
      });
      if (!overlay) return null;
      const style = getComputedStyle(overlay);
      return { backgroundColor: style.backgroundColor, backdropFilter: style.backdropFilter, opacity: style.opacity };
    });
    const after = await page.screenshot();
    const beforeLuminance = await meanViewportLuminance(before, viewportBounds, null);
    const afterLuminance = await meanViewportLuminance(after, viewportBounds, dialogBounds);
    assert.equal(overlayStyle, null, "the non-modal panel must not mount the shared page overlay");
    assert.ok(afterLuminance.mean > beforeLuminance.mean * 0.9 && afterLuminance.mean < beforeLuminance.mean * 1.1, `the live viewport outside the panel should retain its luminance: before=${beforeLuminance.mean.toFixed(1)}, after=${afterLuminance.mean.toFixed(1)}`);
    const dialogSemantics = { role: await dialog.getAttribute("role"), ariaModal: await dialog.getAttribute("aria-modal") };
    assert.equal(dialogSemantics.role, "dialog", "Paint Group editor is exposed as a labelled panel");
    assert.equal(dialogSemantics.ariaModal, "false", "the panel does not trap or obscure the rest of the editor");
    const output = process.env.PAINT_GROUP_AUDIT_OUT;
    if (output) {
      await mkdir(output, { recursive: true });
      await writeFile(`${output}/paint-group-panel-closed.png`, before);
      await writeFile(`${output}/paint-group-panel-open.png`, after);
    }
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached", timeout: 10000 });
    const remainingOverlay = await page.evaluate(() => [...document.querySelectorAll("div")].some(element => {
      const style = getComputedStyle(element);
      return style.position === "fixed" && style.backgroundColor === "rgba(0, 0, 0, 0.8)";
    }));
    assert.equal(remainingOverlay, false, "no full-page overlay remains after Escape");
    return { overlayStyle, dialogSemantics, beforeLuminance, afterLuminance, luminanceRatio: Number((afterLuminance.mean / beforeLuminance.mean).toFixed(3)), escapeClosesPanel: true };
  } finally {
    if (designId) await admin.from("designs").delete().eq("id", designId);
    await restore();
  }
}
