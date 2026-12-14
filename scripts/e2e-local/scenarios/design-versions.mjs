// Phase 7a — named saves, the snapshot they freeze, reload, and the design list.
//
//   1. An anonymous /new has no socket at all: nothing to version, nothing to
//      save (E2 U8, standing ruling 1).
//   2. A named save writes one `design_versions` row — version 1, the recipe as
//      it stands, and a snapshot of everything it points at (Phase 1 R2,
//      Phase 4a R3) — and the design points at it.
//   3. A second save takes version 2, not 1: the number comes from the table,
//      and `unique (design_id, version_number)` is what keeps it honest.
//   4. Reload puts version 1's recipe back as the working draft, autosave
//      writes it to `draft_recipe`, and undo takes the buyer back — reloading
//      is an edit, not a new session.
//   5. A version is immutable: the buyer is offered no rename and no delete,
//      and `authenticated` is granted neither.
//   6. The design list shows the design, its version count, and opens it.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { addSampleText, LAYER_PAINT, openEditorFor, pickLayerFinish, readRecipe, setMode, stageAppearance, waitForRecipe } from "../lib/appearance.mjs";

/** Opens the Versions body inside the Output dock. */
async function openVersions(page) {
  if ((await page.getByTestId("output-body").count()) === 0) {
    await page.getByTestId("output-toggle").click();
    await page.getByTestId("output-body").waitFor({ timeout: 20000 });
  }
  await page.getByTestId("versions-section").waitFor({ timeout: 20000 });
  // An empty list and a list not yet read look the same on screen.
  await page.waitForFunction(() => document.querySelector('[data-testid="versions-section"]')?.getAttribute("data-loading") === "false", null, {
    timeout: 30000,
  });
}

async function saveVersion(page, label) {
  const before = await page.getByTestId("version-row").count();
  await page.getByTestId("version-label-input").fill(label);
  await page.getByTestId("version-save").click();
  await page.waitForFunction((n) => document.querySelectorAll('[data-testid="version-row"]').length === n + 1, before, { timeout: 30000 });
}

const rowsOf = (page) =>
  page.locator('[data-testid="version-row"]').evaluateAll((els) =>
    els.map((el) => ({
      number: Number(el.getAttribute("data-version-number")),
      name: el.querySelector('[data-testid="version-name"]').textContent.trim(),
      current: el.getAttribute("data-current") === "true",
      loaded: el.getAttribute("data-loaded") === "true",
    })),
  );

export default async function ({ page, base, admin, editor, status, h }) {
  const { product, restore } = await stageAppearance(admin, "sample-horn-shell-buttons", "e2e-design-versions.obj");
  const out = {};
  try {
    await admin.from("designs").delete().eq("product_id", product.id).eq("owner_id", editor.userId);

    /* ---- 1. anonymous: no design, so no socket ---- */
    await page.goto(`${base}/designer-studio/editor/new?product=${product.slug}`, { waitUntil: "networkidle" });
    await page.getByTestId("editor-viewport").locator("canvas").first().waitFor({ timeout: 40000 });
    assert.equal(await page.getByTestId("output-dock").count(), 0, "an empty socket is not rendered (U8, standing ruling 1)");
    out.anonymous = "no Versions / Output socket";
    await page.evaluate(() => window.sessionStorage.clear());

    /* ---- 2. a named save ---- */
    await h.login(editor);
    await page.setViewportSize({ width: 1280, height: 900 });
    const designId = await openEditorFor(page, base, product, "freezeCamera=1");
    // This scenario exercises controls and save rows that move as the page
    // grows. Disable only the CSS animation so Playwright can scroll and click
    // deterministically; application interactions and resulting state stay real.
    await page.addStyleTag({ content: "html { scroll-behavior: auto !important; }" });
    await addSampleText(page, "V1");
    await addSampleText(page, "V1b");

    /* E03: custom colour removes active CYC identity but keeps its paint BRDF source. */
    const firstTextRow = page.locator('[data-testid="text-layer-row"]').first();
    await firstTextRow.getByTestId("text-layer-select").click();
    await setMode(page, "Paint colour");
    await pickLayerFinish(page, LAYER_PAINT);
    const sourceFinish = await admin.from("finishes").select("id, metalness").eq("cyc_code", LAYER_PAINT).single();
    if (sourceFinish.error) throw new Error(sourceFinish.error.message);
    assert.ok(sourceFinish.data.metalness < 1, "the selected paint finish is a dielectric and supports IOR");
    await waitForRecipe(page, admin, designId, (r) => r.layers?.[0]?.appearance?.finish_id === sourceFinish.data.id, "the official source paint finish");
    await page.getByTestId("appearance-custom-open").click();
    await page.getByTestId("custom-pantone").fill("185 C");
    await page.getByTestId("custom-apply").click();
    await waitForRecipe(page, admin, designId, (r) =>
      r.layers?.[0]?.appearance?.finish_id === null &&
      r.layers[0].appearance.source_finish_id === sourceFinish.data.id &&
      r.layers[0].appearance.source_finish_mode === "paint" &&
      r.layers[0].appearance.custom?.pantone === "185 C",
    "the custom paint identity and source provenance");

    const secondTextRow = page.getByTestId("text-layer-row").last();
    await secondTextRow.getByTestId("text-layer-select").click();
    await setMode(page, "Paint colour");
    await pickLayerFinish(page, LAYER_PAINT);
    await waitForRecipe(page, admin, designId, (r) => r.layers?.[1]?.appearance?.finish_id === sourceFinish.data.id, "a second material-bearing layer for the multi-parameter gradient");

    /* E03: save exact discrete member colours and opacity with the revision. */
    const layerRows = page.getByTestId("text-layer-row");
    await layerRows.first().getByTestId("text-layer-select").click();
    await layerRows.last().getByTestId("text-layer-select").click({ modifiers: ["Shift"] });
    const bulk = page.getByTestId("bulk-selection-panel");
    assert.equal(await bulk.getAttribute("data-count"), "2", "both ordered layers are selected");
    await page.getByTestId("bulk-layer-colour-from-hex").fill("#FF0000");
    await page.getByTestId("bulk-layer-colour-to-hex").fill("#0000FF");
    await page.getByTestId("bulk-layer-gradient-include-opacity").check();
    await page.getByTestId("bulk-layer-gradient-opacity-from").fill("20");
    await page.getByTestId("bulk-layer-gradient-opacity-to").fill("80");
    await page.getByTestId("bulk-layer-gradient-include-roughness").check();
    await page.getByTestId("bulk-layer-gradient-roughness-from").fill("15");
    await page.getByTestId("bulk-layer-gradient-roughness-to").fill("85");
    await page.getByTestId("bulk-layer-gradient-include-metalness").check();
    await page.getByTestId("bulk-layer-gradient-metalness-from").fill("25");
    await page.getByTestId("bulk-layer-gradient-metalness-to").fill("75");
    await page.getByTestId("bulk-layer-gradient-include-ior").check();
    await page.getByTestId("bulk-layer-gradient-ior-from").fill("1.3");
    await page.getByTestId("bulk-layer-gradient-ior-to").fill("1.7");
    await page.getByTestId("bulk-layer-gradient-include-clearcoat").check();
    await page.getByTestId("bulk-layer-gradient-clearcoat-from").fill("20");
    await page.getByTestId("bulk-layer-gradient-clearcoat-to").fill("80");
    await page.getByTestId("bulk-layer-gradient-include-clearcoat-roughness").check();
    await page.getByTestId("bulk-layer-gradient-clearcoat-roughness-from").fill("10");
    await page.getByTestId("bulk-layer-gradient-clearcoat-roughness-to").fill("90");
    await page.getByTestId("bulk-preview-layer-colour-gradient").click();
    assert.equal(await page.getByTestId("bulk-layer-colour-gradient-review").getAttribute("data-eligible"), "2");
    assert.match(await page.getByTestId("bulk-layer-colour-gradient-review").innerText(), /15% Layer roughness/i);
    assert.match(await page.getByTestId("bulk-layer-colour-gradient-review").innerText(), /85% Layer roughness/i);
    assert.match(await page.getByTestId("bulk-layer-colour-gradient-review").innerText(), /25% Layer metalness/i);
    assert.match(await page.getByTestId("bulk-layer-colour-gradient-review").innerText(), /75% Layer metalness/i);
    assert.match(await page.getByTestId("bulk-layer-colour-gradient-review").innerText(), /1.30 Dielectric IOR/i);
    assert.match(await page.getByTestId("bulk-layer-colour-gradient-review").innerText(), /1.70 Dielectric IOR/i);
    assert.match(await page.getByTestId("bulk-layer-colour-gradient-review").innerText(), /20% Clearcoat/i);
    assert.match(await page.getByTestId("bulk-layer-colour-gradient-review").innerText(), /80% Clearcoat/i);
    assert.match(await page.getByTestId("bulk-layer-colour-gradient-review").innerText(), /10% Clearcoat roughness/i);
    assert.match(await page.getByTestId("bulk-layer-colour-gradient-review").innerText(), /90% Clearcoat roughness/i);
    await page.getByTestId("bulk-apply-layer-colour-gradient").click();
    const exactAssignments = [
      { colour: "#FF0000", opacity: 0.2, roughness: 0.15, metalness: 0.25, ior: 1.3, clearcoat: 0.2, clearcoatRoughness: 0.1 },
      { colour: "#0000FF", opacity: 0.8, roughness: 0.85, metalness: 0.75, ior: 1.7, clearcoat: 0.8, clearcoatRoughness: 0.9 },
    ];
    await waitForRecipe(page, admin, designId, (r) =>
      r.layers?.length === 2 && r.layers.every((layer, index) =>
        layer.appearance?.colour_hex === exactAssignments[index].colour && layer.opacity === exactAssignments[index].opacity && layer.appearance.roughness_override === exactAssignments[index].roughness && layer.appearance.metalness_override === exactAssignments[index].metalness && layer.appearance.ior_override === exactAssignments[index].ior && layer.appearance.clearcoat_override === exactAssignments[index].clearcoat && layer.appearance.clearcoat_roughness_override === exactAssignments[index].clearcoatRoughness),
    "the assigned colour, opacity, roughness, metalness, IOR and clearcoat layer gradients");
    const gradientRecipe = await readRecipe(admin, designId);
    assert.deepEqual(gradientRecipe.layers.map((layer) => ({ colour: layer.appearance.colour_hex, opacity: layer.opacity, roughness: layer.appearance.roughness_override, metalness: layer.appearance.metalness_override, ior: layer.appearance.ior_override, clearcoat: layer.appearance.clearcoat_override, clearcoatRoughness: layer.appearance.clearcoat_roughness_override })), exactAssignments);
    assert.deepEqual(gradientRecipe.layers.map((layer) => layer.appearance.finish_id), [null, null], "custom layer tints have no active official finish");
    assert.equal(gradientRecipe.layers[0].appearance.source_finish_id, sourceFinish.data.id, "the edited layer keeps the source material identity as provenance");
    assert.equal(gradientRecipe.layers[0].appearance.source_finish_mode, "paint");
    assert.equal(gradientRecipe.layers[1].appearance.source_finish_id, sourceFinish.data.id, "the second edited layer also keeps its source material provenance");
    assert.equal(gradientRecipe.layers[1].appearance.source_finish_mode, "paint");

    const canvas = page.getByTestId("editor-viewport").locator("canvas").first();
    await page.waitForTimeout(250);
    const lowClearcoatView = await canvas.screenshot({ type: "png" });
    await page.getByTestId("bulk-layer-gradient-clearcoat-from").fill("95");
    await page.getByTestId("bulk-layer-gradient-clearcoat-to").fill("100");
    await page.getByTestId("bulk-preview-layer-colour-gradient").click();
    await page.getByTestId("bulk-apply-layer-colour-gradient").click();
    await waitForRecipe(page, admin, designId, (r) => r.layers?.[0]?.appearance?.clearcoat_override === 0.95 && r.layers?.[1]?.appearance?.clearcoat_override === 1, "the high clearcoat rendering state");
    await page.waitForTimeout(250);
    const highClearcoatView = await canvas.screenshot({ type: "png" });
    const [lowClearcoatPixels, highClearcoatPixels] = await Promise.all([
      sharp(lowClearcoatView).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
      sharp(highClearcoatView).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
    ]);
    assert.deepEqual([lowClearcoatPixels.info.width, lowClearcoatPixels.info.height, lowClearcoatPixels.info.channels], [highClearcoatPixels.info.width, highClearcoatPixels.info.height, highClearcoatPixels.info.channels], "the clearcoat canvas captures share identical dimensions");
    let clearcoatChangedPixels = 0;
    let clearcoatMaxDelta = 0;
    for (let offset = 0; offset < lowClearcoatPixels.data.length; offset += lowClearcoatPixels.info.channels) {
      let delta = 0;
      for (let channel = 0; channel < 3; channel++) delta = Math.max(delta, Math.abs(lowClearcoatPixels.data[offset + channel] - highClearcoatPixels.data[offset + channel]));
      if (delta > 0) { clearcoatChangedPixels++; clearcoatMaxDelta = Math.max(clearcoatMaxDelta, delta); }
    }
    assert.ok(clearcoatChangedPixels > 0, "changing only the clearcoat gradient changes actual Editor WebGL pixels");
    if (process.env.E2E_EVIDENCE_DIR) {
      const evidenceDir = path.resolve(process.env.E2E_EVIDENCE_DIR);
      mkdirSync(evidenceDir, { recursive: true });
      writeFileSync(path.join(evidenceDir, "clearcoat-low.png"), lowClearcoatView);
      writeFileSync(path.join(evidenceDir, "clearcoat-high.png"), highClearcoatView);
    }
    out.clearcoatRendering = { changedPixels: clearcoatChangedPixels, maxChannelDelta: clearcoatMaxDelta };
    await page.getByTestId("bulk-layer-gradient-clearcoat-from").fill("20");
    await page.getByTestId("bulk-layer-gradient-clearcoat-to").fill("80");
    await page.getByTestId("bulk-preview-layer-colour-gradient").click();
    await page.getByTestId("bulk-apply-layer-colour-gradient").click();
    await waitForRecipe(page, admin, designId, (r) => r.layers?.[0]?.appearance?.clearcoat_override === 0.2 && r.layers?.[1]?.appearance?.clearcoat_override === 0.8, "the original clearcoat gradient");

    const smoothCoatView = await canvas.screenshot({ type: "png" });
    await page.getByTestId("bulk-layer-gradient-clearcoat-roughness-from").fill("95");
    await page.getByTestId("bulk-layer-gradient-clearcoat-roughness-to").fill("100");
    await page.getByTestId("bulk-preview-layer-colour-gradient").click();
    await page.getByTestId("bulk-apply-layer-colour-gradient").click();
    await waitForRecipe(page, admin, designId, (r) => r.layers?.[0]?.appearance?.clearcoat_roughness_override === 0.95 && r.layers?.[1]?.appearance?.clearcoat_roughness_override === 1, "the high clearcoat roughness rendering state");
    await page.waitForTimeout(250);
    const roughCoatView = await canvas.screenshot({ type: "png" });
    const [smoothCoatPixels, roughCoatPixels] = await Promise.all([
      sharp(smoothCoatView).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
      sharp(roughCoatView).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
    ]);
    let coatRoughnessChangedPixels = 0;
    for (let offset = 0; offset < smoothCoatPixels.data.length; offset += smoothCoatPixels.info.channels) {
      if (smoothCoatPixels.data[offset] !== roughCoatPixels.data[offset] || smoothCoatPixels.data[offset + 1] !== roughCoatPixels.data[offset + 1] || smoothCoatPixels.data[offset + 2] !== roughCoatPixels.data[offset + 2]) coatRoughnessChangedPixels++;
    }
    assert.ok(coatRoughnessChangedPixels > 0, "changing only clearcoat roughness changes actual Editor WebGL pixels");
    if (process.env.E2E_EVIDENCE_DIR) {
      const evidenceDir = path.resolve(process.env.E2E_EVIDENCE_DIR);
      mkdirSync(evidenceDir, { recursive: true });
      writeFileSync(path.join(evidenceDir, "clearcoat-roughness-low.png"), smoothCoatView);
      writeFileSync(path.join(evidenceDir, "clearcoat-roughness-high.png"), roughCoatView);
    }
    out.clearcoatRoughnessRendering = { changedPixels: coatRoughnessChangedPixels };
    await page.getByTestId("bulk-layer-gradient-clearcoat-roughness-from").fill("10");
    await page.getByTestId("bulk-layer-gradient-clearcoat-roughness-to").fill("90");
    await page.getByTestId("bulk-preview-layer-colour-gradient").click();
    await page.getByTestId("bulk-apply-layer-colour-gradient").click();
    await waitForRecipe(page, admin, designId, (r) => r.layers?.[0]?.appearance?.clearcoat_roughness_override === 0.1 && r.layers?.[1]?.appearance?.clearcoat_roughness_override === 0.9, "the original clearcoat roughness gradient");

    const lowRoughnessView = await canvas.screenshot({ type: "png" });
    await page.getByTestId("bulk-layer-gradient-roughness-from").fill("90");
    await page.getByTestId("bulk-layer-gradient-roughness-to").fill("95");
    await page.getByTestId("bulk-preview-layer-colour-gradient").click();
    await page.getByTestId("bulk-apply-layer-colour-gradient").click();
    await waitForRecipe(page, admin, designId, (r) => r.layers?.[0]?.appearance?.roughness_override === 0.9 && r.layers?.[1]?.appearance?.roughness_override === 0.95, "the second roughness rendering state");
    await page.waitForTimeout(250);
    const highRoughnessView = await canvas.screenshot({ type: "png" });
    const [lowPixels, highPixels] = await Promise.all([
      sharp(lowRoughnessView).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
      sharp(highRoughnessView).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
    ]);
    assert.deepEqual([lowPixels.info.width, lowPixels.info.height, lowPixels.info.channels], [highPixels.info.width, highPixels.info.height, highPixels.info.channels], "the A/B canvas captures share identical dimensions");
    let roughnessChangedPixels = 0;
    let roughnessMaxDelta = 0;
    let roughnessDeltaTotal = 0;
    for (let offset = 0; offset < lowPixels.data.length; offset += lowPixels.info.channels) {
      let pixelDelta = 0;
      for (let channel = 0; channel < 3; channel++) pixelDelta = Math.max(pixelDelta, Math.abs(lowPixels.data[offset + channel] - highPixels.data[offset + channel]));
      if (pixelDelta > 0) {
        roughnessChangedPixels++;
        roughnessMaxDelta = Math.max(roughnessMaxDelta, pixelDelta);
        roughnessDeltaTotal += pixelDelta;
      }
    }
    assert.ok(roughnessChangedPixels > 0, "changing only the roughness gradient changes actual Editor WebGL pixels");
    const roughnessRendering = { changedPixels: roughnessChangedPixels, maxChannelDelta: roughnessMaxDelta, meanChangedPixelDelta: roughnessDeltaTotal / roughnessChangedPixels };
    if (process.env.E2E_EVIDENCE_DIR) {
      const evidenceDir = path.resolve(process.env.E2E_EVIDENCE_DIR);
      mkdirSync(evidenceDir, { recursive: true });
      writeFileSync(path.join(evidenceDir, "roughness-low.png"), lowRoughnessView);
      writeFileSync(path.join(evidenceDir, "roughness-high.png"), highRoughnessView);
    }
    out.roughnessRendering = roughnessRendering;
    await page.getByTestId("bulk-layer-gradient-roughness-from").fill("15");
    await page.getByTestId("bulk-layer-gradient-roughness-to").fill("85");
    await page.getByTestId("bulk-preview-layer-colour-gradient").click();
    await page.getByTestId("bulk-apply-layer-colour-gradient").click();
    await waitForRecipe(page, admin, designId, (r) => r.layers?.[0]?.appearance?.roughness_override === 0.15 && r.layers?.[1]?.appearance?.roughness_override === 0.85, "the original saved roughness gradient");

    // IOR gradient is temporarily disabled so the 100% metalness comparison
    // can apply when only one of the two layers remains dielectric.
    await page.getByTestId("bulk-layer-gradient-include-ior").uncheck();
    await page.getByTestId("bulk-layer-gradient-metalness-from").fill("0");
    await page.getByTestId("bulk-layer-gradient-metalness-to").fill("5");
    await page.getByTestId("bulk-preview-layer-colour-gradient").click();
    await page.getByTestId("bulk-apply-layer-colour-gradient").click();
    await waitForRecipe(page, admin, designId, (r) => r.layers?.[0]?.appearance?.metalness_override === 0 && r.layers?.[1]?.appearance?.metalness_override === 0.05, "the low metalness rendering state");
    await page.waitForTimeout(250);
    const lowMetalnessView = await canvas.screenshot({ type: "png" });
    await page.getByTestId("bulk-layer-gradient-metalness-from").fill("95");
    await page.getByTestId("bulk-layer-gradient-metalness-to").fill("100");
    await page.getByTestId("bulk-preview-layer-colour-gradient").click();
    await page.getByTestId("bulk-apply-layer-colour-gradient").click();
    await waitForRecipe(page, admin, designId, (r) => r.layers?.[0]?.appearance?.metalness_override === 0.95 && r.layers?.[1]?.appearance?.metalness_override === 1, "the high metalness rendering state");
    await page.waitForTimeout(250);
    const highMetalnessView = await canvas.screenshot({ type: "png" });
    const [lowMetalnessPixels, highMetalnessPixels] = await Promise.all([
      sharp(lowMetalnessView).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
      sharp(highMetalnessView).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
    ]);
    assert.deepEqual([lowMetalnessPixels.info.width, lowMetalnessPixels.info.height, lowMetalnessPixels.info.channels], [highMetalnessPixels.info.width, highMetalnessPixels.info.height, highMetalnessPixels.info.channels], "the metalness canvas captures share identical dimensions");
    let metalnessChangedPixels = 0;
    let metalnessMaxDelta = 0;
    let metalnessDeltaTotal = 0;
    for (let offset = 0; offset < lowMetalnessPixels.data.length; offset += lowMetalnessPixels.info.channels) {
      let pixelDelta = 0;
      for (let channel = 0; channel < 3; channel++) pixelDelta = Math.max(pixelDelta, Math.abs(lowMetalnessPixels.data[offset + channel] - highMetalnessPixels.data[offset + channel]));
      if (pixelDelta > 0) {
        metalnessChangedPixels++;
        metalnessMaxDelta = Math.max(metalnessMaxDelta, pixelDelta);
        metalnessDeltaTotal += pixelDelta;
      }
    }
    assert.ok(metalnessChangedPixels > 0, "changing only the metalness gradient changes actual Editor WebGL pixels");
    const metalnessRendering = { changedPixels: metalnessChangedPixels, maxChannelDelta: metalnessMaxDelta, meanChangedPixelDelta: metalnessDeltaTotal / metalnessChangedPixels };
    if (process.env.E2E_EVIDENCE_DIR) {
      const evidenceDir = path.resolve(process.env.E2E_EVIDENCE_DIR);
      mkdirSync(evidenceDir, { recursive: true });
      writeFileSync(path.join(evidenceDir, "metalness-low.png"), lowMetalnessView);
      writeFileSync(path.join(evidenceDir, "metalness-high.png"), highMetalnessView);
    }
    out.metalnessRendering = metalnessRendering;
    await page.getByTestId("bulk-layer-gradient-metalness-from").fill("25");
    await page.getByTestId("bulk-layer-gradient-metalness-to").fill("75");
    await page.getByTestId("bulk-preview-layer-colour-gradient").click();
    await page.getByTestId("bulk-apply-layer-colour-gradient").click();
    await waitForRecipe(page, admin, designId, (r) => r.layers?.[0]?.appearance?.metalness_override === 0.25 && r.layers?.[1]?.appearance?.metalness_override === 0.75, "the original saved metalness gradient");

    await page.getByTestId("bulk-layer-gradient-include-ior").check();
    await page.getByTestId("bulk-layer-gradient-ior-from").fill("1.0");
    await page.getByTestId("bulk-layer-gradient-ior-to").fill("1.1");
    await page.getByTestId("bulk-preview-layer-colour-gradient").click();
    await page.getByTestId("bulk-apply-layer-colour-gradient").click();
    await waitForRecipe(page, admin, designId, (r) => r.layers?.[0]?.appearance?.ior_override === 1 && r.layers?.[1]?.appearance?.ior_override === 1.1, "the low IOR rendering state");
    await page.waitForTimeout(250);
    const lowIorView = await canvas.screenshot({ type: "png" });
    await page.getByTestId("bulk-layer-gradient-ior-from").fill("2.2");
    await page.getByTestId("bulk-layer-gradient-ior-to").fill("2.333");
    await page.getByTestId("bulk-preview-layer-colour-gradient").click();
    await page.getByTestId("bulk-apply-layer-colour-gradient").click();
    await waitForRecipe(page, admin, designId, (r) => r.layers?.[0]?.appearance?.ior_override === 2.2 && r.layers?.[1]?.appearance?.ior_override === 2.333, "the high IOR rendering state");
    await page.waitForTimeout(250);
    const highIorView = await canvas.screenshot({ type: "png" });
    const [lowIorPixels, highIorPixels] = await Promise.all([
      sharp(lowIorView).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
      sharp(highIorView).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
    ]);
    assert.deepEqual([lowIorPixels.info.width, lowIorPixels.info.height, lowIorPixels.info.channels], [highIorPixels.info.width, highIorPixels.info.height, highIorPixels.info.channels], "the IOR canvas captures share identical dimensions");
    let iorChangedPixels = 0;
    let iorMaxDelta = 0;
    let iorDeltaTotal = 0;
    for (let offset = 0; offset < lowIorPixels.data.length; offset += lowIorPixels.info.channels) {
      let pixelDelta = 0;
      for (let channel = 0; channel < 3; channel++) pixelDelta = Math.max(pixelDelta, Math.abs(lowIorPixels.data[offset + channel] - highIorPixels.data[offset + channel]));
      if (pixelDelta > 0) {
        iorChangedPixels++;
        iorMaxDelta = Math.max(iorMaxDelta, pixelDelta);
        iorDeltaTotal += pixelDelta;
      }
    }
    assert.ok(iorChangedPixels > 0, "changing only dielectric IOR changes actual Editor WebGL pixels");
    const iorRendering = { changedPixels: iorChangedPixels, maxChannelDelta: iorMaxDelta, meanChangedPixelDelta: iorDeltaTotal / iorChangedPixels };
    if (process.env.E2E_EVIDENCE_DIR) {
      const evidenceDir = path.resolve(process.env.E2E_EVIDENCE_DIR);
      mkdirSync(evidenceDir, { recursive: true });
      writeFileSync(path.join(evidenceDir, "ior-low.png"), lowIorView);
      writeFileSync(path.join(evidenceDir, "ior-high.png"), highIorView);
    }
    out.iorRendering = iorRendering;
    await page.getByTestId("bulk-layer-gradient-ior-from").fill("1.3");
    await page.getByTestId("bulk-layer-gradient-ior-to").fill("1.7");
    await page.getByTestId("bulk-preview-layer-colour-gradient").click();
    await page.getByTestId("bulk-apply-layer-colour-gradient").click();
    await waitForRecipe(page, admin, designId, (r) => r.layers?.[0]?.appearance?.ior_override === 1.3 && r.layers?.[1]?.appearance?.ior_override === 1.7, "the original saved IOR gradient");

    await openVersions(page);
    assert.equal(await page.getByTestId("version-empty").count(), 1, "a design with no versions says so");
    await saveVersion(page, "First idea");

    const { data: v1rows, error: v1error } = await admin
      .from("design_versions")
      .select("id, version_number, label, author_kind, recipe, snapshot, created_by")
      .eq("design_id", designId)
      .order("version_number");
    if (v1error) throw new Error(v1error.message);
    assert.equal(v1rows.length, 1, "one row per save");
    const [v1] = v1rows;
    assert.equal(v1.version_number, 1);
    assert.equal(v1.label, "First idea");
    assert.equal(v1.author_kind, "buyer");
    assert.equal(v1.created_by, editor.userId);
    assert.equal(v1.recipe.layers[0].content.value, "V1", "the recipe is frozen as it stood");
    assert.equal(v1.recipe.layers[1].content.value, "V1b");
    assert.deepEqual(v1.recipe.layers.map((layer) => ({ colour: layer.appearance.colour_hex, opacity: layer.opacity, roughness: layer.appearance.roughness_override, metalness: layer.appearance.metalness_override, ior: layer.appearance.ior_override, clearcoat: layer.appearance.clearcoat_override, clearcoatRoughness: layer.appearance.clearcoat_roughness_override })), exactAssignments,
      "the named version freezes exact per-layer colour, opacity, roughness, metalness, IOR and clearcoat");
    assert.equal(v1.recipe.layers[0].appearance.finish_id, null, "custom appearance does not retain an active CYC code");
    assert.equal(v1.recipe.layers[0].appearance.source_finish_id, sourceFinish.data.id, "the source finish provenance is frozen with the version");
    assert.equal(v1.recipe.layers[0].appearance.source_finish_mode, "paint");
    // The snapshot is the version's own copy of every entity it points at.
    assert.equal(v1.snapshot.product.id, product.id);
    assert.equal(v1.snapshot.product.item_code, product.item_code ?? v1.snapshot.product.item_code);
    assert.ok(v1.snapshot.finish?.material, "the finish's material columns are frozen (Phase 1 R2)");
    assert.equal(typeof v1.snapshot.finish.material.metalness, "number");
    assert.ok(v1.snapshot.model.storage_path.endsWith("e2e-design-versions.obj"), "and the OBJ it renders from");
    assert.equal(v1.snapshot.model.scale_status, "confirmed", "with the scale that was confirmed at the time (4a R3)");
    assert.ok(v1.snapshot.size_variant.size_primary_mm > 0);

    const { data: afterFirst } = await admin.from("designs").select("current_version_id").eq("id", designId).single();
    assert.equal(afterFirst.current_version_id, v1.id, "the design points at its newest version");
    assert.deepEqual(await rowsOf(page), [{ number: 1, name: "First idea", current: true, loaded: true }]);
    out.save = { version: 1, label: v1.label, snapshotKeys: Object.keys(v1.snapshot).sort() };

    /* ---- 3. the second save takes the next number ---- */
    await page.locator('[data-testid="text-layer-row"]').last().getByTestId("text-layer-select").click();
    await page.getByTestId("text-layer-content").fill("V2");
    await page.getByTestId("text-layer-content").blur();
    await waitForRecipe(page, admin, designId, (r) => r.layers?.[1]?.content?.value === "V2", "the second state");
    await page.getByTestId("layer-clearcoat-input").fill("60");
    await page.getByTestId("layer-clearcoat-input").press("Enter");
    await waitForRecipe(page, admin, designId, (r) => r.layers?.[1]?.appearance?.clearcoat_override === 0.6, "the second version's changed clearcoat");
    await saveVersion(page, "");

    const rows = await rowsOf(page);
    assert.deepEqual(
      rows.map((r) => r.number),
      [2, 1],
      "newest first, numbered from the table",
    );
    assert.equal(rows[0].name, "Version 2", "an unnamed save is shown by its number");
    assert.equal(rows[0].current, true, "and is what the design now points at");
    assert.equal(rows[1].current, false);
    const { data: v2, error: v2error } = await admin.from("design_versions").select("recipe").eq("design_id", designId).eq("version_number", 2).single();
    if (v2error) throw new Error(v2error.message);
    assert.equal(v2.recipe.layers[1].appearance.clearcoat_override, 0.6, "version 2 freezes its changed clearcoat independently");
    out.numbering = rows.map((r) => r.number);

    /* E02: the rendered review excludes hidden and colour-locked layers. */
    const firstLayerId = gradientRecipe.layers[0].id;
    const secondLayerId = gradientRecipe.layers[1].id;
    await page.locator('[data-testid="text-layer-row"]').last().getByTestId("text-layer-select").click();
    await page.getByTestId("model-colour-lock").click();
    await waitForRecipe(page, admin, designId, (r) => r.colour_locks?.includes(`layer:${secondLayerId}`), "the locked layer");
    const hiddenDraft = await readRecipe(admin, designId);
    hiddenDraft.layers[0].visible = false;
    const hiddenWrite = await admin.from("designs").update({ draft_recipe: hiddenDraft }).eq("id", designId).select("id").single();
    if (hiddenWrite.error) throw new Error(hiddenWrite.error.message);
    await page.reload({ waitUntil: "networkidle" });
    await page.getByTestId("editor-viewport").locator("canvas").first().waitFor({ timeout: 40000 });
    await openVersions(page);
    const hiddenRow = page.locator(`[data-testid="text-layer-row"][data-layer-id="${firstLayerId}"]`);
    const lockedRow = page.locator(`[data-testid="text-layer-row"][data-layer-id="${secondLayerId}"]`);
    await hiddenRow.getByTestId("text-layer-select").click();
    await lockedRow.getByTestId("text-layer-select").click({ modifiers: ["Shift"] });
    await page.getByTestId("bulk-preview-opacity").click();
    const opacityReview = page.getByTestId("bulk-opacity-review");
    assert.equal(await opacityReview.getAttribute("data-eligible"), "0");
    assert.equal(await opacityReview.getAttribute("data-excluded"), "2");
    const exclusionText = await opacityReview.innerText();
    assert.match(exclusionText, /layer is hidden/i);
    assert.match(exclusionText, /layer is locked/i);
    assert.equal(await page.getByTestId("bulk-apply-opacity").isDisabled(), true, "an all-excluded batch cannot apply");
    await page.getByTestId("bulk-cancel-opacity").click();
    await page.getByTestId("bulk-preview-opacity").click();
    await page.getByTestId("bulk-remove-selected-item").first().click();
    await page.getByTestId("bulk-opacity-review").waitFor({ state: "detached", timeout: 10000 });
    out.exclusions = { hidden: true, locked: true, eligible: 0, applyDisabled: true, changedSelectionClosesReview: true };

    /* ---- 4. reload is an edit: the draft goes back, and undo returns ---- */
    // Asserted through the recipe, never through the layer editor: reloading
    // clears the selection by design, so there is no field on screen to read.
    // The recipe is the contract; the input is presentation.
    await page.locator('[data-testid="version-row"][data-version-number="1"]').getByTestId("version-reload").click();
    await waitForRecipe(page, admin, designId, (r) =>
      r.layers?.[0]?.content?.value === "V1" && r.layers?.[1]?.content?.value === "V1b" &&
      r.layers.every((layer, index) => layer.appearance?.colour_hex === exactAssignments[index].colour && layer.opacity === exactAssignments[index].opacity && layer.appearance.roughness_override === exactAssignments[index].roughness && layer.appearance.metalness_override === exactAssignments[index].metalness && layer.appearance.ior_override === exactAssignments[index].ior && layer.appearance.clearcoat_override === exactAssignments[index].clearcoat && layer.appearance.clearcoat_roughness_override === exactAssignments[index].clearcoatRoughness) &&
      r.layers[0].appearance.finish_id === null && r.layers[0].appearance.source_finish_id === sourceFinish.data.id && r.layers[0].appearance.source_finish_mode === "paint",
    "the reloaded draft and exact gradient values");
    const reloaded = await rowsOf(page);
    assert.equal(reloaded.find((r) => r.number === 1).loaded, true, "the list says which version the draft came from");
    assert.equal(reloaded.find((r) => r.number === 1).current, false, "reloading does not move the design's pointer");

    await page.getByTestId("undo").click();
    await waitForRecipe(page, admin, designId, (r) => r.layers?.[1]?.content?.value === "V2", "the undone reload");
    const undone = await readRecipe(admin, designId);
    assert.equal(undone.layers[1].content.value, "V2", "undo takes the reload back like any other edit");
    assert.equal(undone.layers[1].appearance.clearcoat_override, 0.6, "undo restores version 2's distinct clearcoat value");
    await page.locator('[data-testid="version-row"][data-version-number="1"]').getByTestId("version-reload").click();
    await waitForRecipe(page, admin, designId, (r) => r.layers?.[0]?.content?.value === "V1" && r.layers?.[1]?.content?.value === "V1b" &&
      r.layers.every((layer, index) => layer.appearance?.colour_hex === exactAssignments[index].colour && layer.opacity === exactAssignments[index].opacity && layer.appearance.roughness_override === exactAssignments[index].roughness && layer.appearance.metalness_override === exactAssignments[index].metalness && layer.appearance.ior_override === exactAssignments[index].ior && layer.appearance.clearcoat_override === exactAssignments[index].clearcoat && layer.appearance.clearcoat_roughness_override === exactAssignments[index].clearcoatRoughness) &&
      r.layers[0].appearance.finish_id === null && r.layers[0].appearance.source_finish_id === sourceFinish.data.id && r.layers[0].appearance.source_finish_mode === "paint",
    "reloaded again with exact gradients");
    out.reload = "version 1 restored exact two-layer colour/opacity/roughness/metalness/IOR/clearcoat assignments, undo returned to V2's distinct clearcoat";

    /* ---- 5. a version is immutable ---- */
    assert.equal(await page.getByTestId("version-delete").count(), 0, "no delete is offered");
    assert.equal(await page.getByTestId("version-rename").count(), 0, "and no rename");
    const asEditor = createClient(status.API_URL, status.ANON_KEY, { auth: { persistSession: false } });
    const signIn = await asEditor.auth.signInWithPassword({ email: editor.email, password: editor.password });
    if (signIn.error) throw new Error(signIn.error.message);
    const update = await asEditor.from("design_versions").update({ label: "renamed" }).eq("id", v1.id).select("id");
    const remove = await asEditor.from("design_versions").delete().eq("id", v1.id).select("id");
    assert.deepEqual(
      { updated: update.data?.length ?? 0, removed: remove.data?.length ?? 0 },
      { updated: 0, removed: 0 },
      "and the version's own owner is granted neither (Phase 1: select and insert only)",
    );
    const { data: stillThere } = await admin.from("design_versions").select("id, label").eq("id", v1.id).single();
    assert.equal(stillThere.label, "First idea", "the row is untouched");
    out.immutable = "no rename, no delete, in the UI or the grant";

    /* ---- 6. the design list ---- */
    await page.goto(`${base}/designer-studio/designs`, { waitUntil: "networkidle" });
    const row = page.locator(`[data-testid="design-row"][data-design-id="${designId}"]`);
    await row.waitFor({ timeout: 30000 });
    assert.equal(await row.getByTestId("design-meta").getAttribute("data-versions"), "2", "the list counts the saved versions");
    await row.getByTestId("design-open").click();
    await page.waitForURL((u) => u.pathname === `/designer-studio/editor/${designId}`, { timeout: 30000 });
    await page.getByTestId("editor-viewport").locator("canvas").first().waitFor({ timeout: 40000 });
    out.list = "the design lists with 2 versions and opens from it";

    return out;
  } finally {
    await admin.from("designs").delete().eq("product_id", product.id).eq("owner_id", editor.userId);
    await restore();
  }
}
