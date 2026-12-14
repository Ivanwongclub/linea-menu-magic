// E02: saved catalogue geometry retains part/zone material overrides on reload.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { strToU8, zipSync } from "fflate";
import { parseObjRawBounds, sharp } from "../lib/calibration.mjs";
import { BUTTON_FINISH, openEditorFor, stageAppearance, waitForRecipe } from "../lib/appearance.mjs";

const OUT = process.env.MATERIAL_OVERRIDE_OUT || "/tmp/wincyc-saved-part-zone-overrides";
function makeSphereFixture() {
  const lines = ["mtllib model.mtl"];
  let vertexOffset = 0;
  const add = (name, material, centreX, radius, rings = 24, segments = 48) => {
    lines.push(`o ${name}`, `usemtl ${material}`, "s 1");
    const first = vertexOffset + 1;
    for (let lat = 0; lat <= rings; lat++) {
      const phi = Math.PI * lat / rings;
      for (let lon = 0; lon <= segments; lon++) {
        const theta = 2 * Math.PI * lon / segments;
        const nx = Math.sin(phi) * Math.cos(theta);
        const ny = Math.cos(phi);
        const nz = Math.sin(phi) * Math.sin(theta);
        lines.push(`v ${(centreX + radius * nx).toFixed(6)} ${(radius * ny).toFixed(6)} ${(radius * nz).toFixed(6)}`);
      }
    }
    const index = (lat, lon) => first + lat * (segments + 1) + lon;
    for (let lat = 0; lat < rings; lat++) for (let lon = 0; lon < segments; lon++) {
      const a = index(lat, lon), b = index(lat, lon + 1), c = index(lat + 1, lon + 1), d = index(lat + 1, lon);
      if (lat > 0) lines.push(`f ${a} ${d} ${b}`);
      if (lat < rings - 1) lines.push(`f ${b} ${d} ${c}`);
    }
    vertexOffset += (rings + 1) * (segments + 1);
  };
  add("Body", "Nickel", -5, 4);
  add("Cap", "Brass", 5, 4);
  return lines.join("\n");
}
const OBJ = makeSphereFixture();
const MTL = "newmtl Nickel\nKd 0.65 0.67 0.69\nKs 1 1 1\nNs 80\nnewmtl Brass\nKd 0.72 0.5 0.22\nKs 1 1 1\nNs 30\n";

async function canvasPng(page) {
  // R3F does not preserve the WebGL drawing buffer, so use Chromium's composited
  // screenshot rather than canvas.toDataURL (which can read the cleared buffer).
  return page.getByTestId("editor-viewport").locator("canvas").first().screenshot();
}

async function pixelDelta(left, right) {
  const a = await sharp(left).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const b = await sharp(right).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual(a.info, b.info, "WebGL canvas dimensions remain fixed");
  let changedPixels = 0;
  let maxChannelDelta = 0;
  for (let i = 0; i < a.data.length; i += a.info.channels) {
    const delta = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
    if (delta > 2) changedPixels++;
    maxChannelDelta = Math.max(maxChannelDelta, delta);
  }
  return { changedPixels, maxChannelDelta };
}

async function settle(page) { await page.waitForTimeout(350); return canvasPng(page); }
const modifier = process.platform === "darwin" ? "Meta" : "Control";

async function selectOfficialFinish(page, owner) {
  await owner.getByTestId("appearance-choose").click();
  const swatch = page.locator(`[data-testid="appearance-picker"] [data-testid="finish-swatch"][data-code="${BUTTON_FINISH}"]`);
  await swatch.waitFor({ timeout: 15000 });
  await swatch.click();
  await swatch.waitFor({ state: "detached", timeout: 15000 });
}

export default async function ({ page, base, admin, editor, h }) {
  await mkdir(OUT, { recursive: true });
  const { product, finishes, restore } = await stageAppearance(admin, "sample-metal-pendants-brand-badges", "e2e-saved-part-zone-material-overrides.obj");
  const modelPath = `models/${product.id}/${randomUUID()}/model.obj.zip`;
  let designId;
  try {
    const bounds = parseObjRawBounds(OBJ);
    const archive = zipSync({ "model.obj": strToU8(OBJ), "model.mtl": strToU8(MTL) }, { level: 0 });
    const uploaded = await admin.storage.from("product-models").upload(modelPath, archive, { contentType: "application/zip", upsert: false });
    if (uploaded.error) throw uploaded.error;
    const changedPath = await admin.from("products").update({ model_storage_path: modelPath, model_raw_bounds: bounds }).eq("id", product.id);
    if (changedPath.error) throw changedPath.error;
    const variantResult = await admin.from("product_size_variants").select("id, size_primary_mm").eq("product_id", product.id).eq("is_default", true).single();
    if (variantResult.error) throw variantResult.error;
    const confirmed = await admin.from("products").update({
      model_scale_status: "confirmed",
      model_scale_factor: variantResult.data.size_primary_mm / bounds.primary_raw,
      model_scale_method: "known_dimension",
      model_scale_reference_variant_id: variantResult.data.id,
    }).eq("id", product.id);
    if (confirmed.error) throw confirmed.error;

    await admin.from("designs").delete().eq("product_id", product.id).eq("owner_id", editor.userId);
    await h.login(editor);
    await page.setViewportSize({ width: 1440, height: 1000 });
    designId = await openEditorFor(page, base, product, "freezeCamera=1");
    const viewport = page.getByTestId("editor-viewport");
    await page.waitForFunction(() => JSON.parse(document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-parts") || "[]").length === 2, null, { timeout: 20000 });
    assert.equal(await page.getByTestId("model-format-select").inputValue(), "obj");
    assert.equal(await page.getByTestId("model-format-select").locator("option").first().innerText(), "OBJ + MTL");
    const partsToggle = page.getByTestId("parts-toggle");
    if (await partsToggle.getAttribute("aria-expanded") !== "true") await partsToggle.click();

    // Part appearance is saved on its stable one-group Zone recipe.
    const partRow = page.locator('[data-testid="part-row"][data-index="0"]');
    await partRow.getByTestId("part-select").click();
    const partAppearance = page.getByTestId("part-appearance");
    await partAppearance.waitFor({ timeout: 15000 });
    await h.selectOption(partAppearance.getByTestId("appearance-mode"), "Plated finish");
    await partAppearance.getByTestId("appearance-choose").click();
    await page.locator(`[data-testid="appearance-picker"] [data-testid="finish-swatch"][data-code="${BUTTON_FINISH}"]`).click();
    const properties = page.getByTestId("properties-panel");
    let overrides = properties.getByTestId("scoped-material-overrides");
    await overrides.waitFor({ timeout: 15000 });
    const partRoughness = overrides.getByTestId("scoped-roughness-input");
    const partMetalness = overrides.getByTestId("scoped-metalness-input");
    const partOpacity = overrides.getByTestId("scoped-opacity-input");
    await partRoughness.fill("85"); await partRoughness.press("Tab");
    await partMetalness.fill("40"); await partMetalness.press("Tab");
    const partOpaque = await settle(page);
    await partOpacity.fill("45"); await partOpacity.press("Tab");
    const partTranslucent = await settle(page);
    await writeFile(`${OUT}/part-opacity-100.png`, partOpaque);
    await writeFile(`${OUT}/part-opacity-45.png`, partTranslucent);
    const partOpacityDelta = await pixelDelta(partOpaque, partTranslucent);
    assert.ok(partOpacityDelta.changedPixels > 100 && partOpacityDelta.maxChannelDelta > 3, `part opacity changes WebGL pixels: ${JSON.stringify(partOpacityDelta)}`);
    const partRecipe = await waitForRecipe(page, admin, designId, recipe => recipe.zones?.some(zone => zone.groups?.length === 1 && zone.groups[0] === 0 && zone.appearance?.roughness_override === 0.85 && zone.appearance?.metalness_override === 0.4 && zone.appearance?.opacity_override === 0.45), "saved part scalar overrides");
    const savedPartZone = partRecipe.zones.find(zone => zone.groups?.length === 1 && zone.groups[0] === 0);
    assert.equal(savedPartZone.appearance.finish_id, null, "part customization clears active official identity");
    assert.equal(savedPartZone.appearance.source_finish_id, finishes[BUTTON_FINISH].id, "part customization retains source finish provenance");
    await page.keyboard.press(`${modifier}+z`);
    await page.waitForFunction(() => document.querySelector('[data-testid="scoped-opacity-input"]')?.value === "100", null, { timeout: 10000 });
    await page.keyboard.press(`${modifier}+Shift+z`);
    await page.waitForFunction(() => document.querySelector('[data-testid="scoped-opacity-input"]')?.value === "45", null, { timeout: 10000 });
    await selectOfficialFinish(page, properties);
    const officialPart = await waitForRecipe(page, admin, designId, recipe => recipe.zones?.some(zone => zone.groups?.length === 1 && zone.groups[0] === 0 && zone.appearance?.finish_id === finishes[BUTTON_FINISH].id && zone.appearance?.roughness_override === undefined && zone.appearance?.metalness_override === undefined && zone.appearance?.opacity_override === undefined), "official part finish restored");
    assert.equal(officialPart.zones.find(zone => zone.groups?.length === 1 && zone.groups[0] === 0).appearance.source_finish_id, undefined, "selecting the official finish clears custom provenance");
    await page.keyboard.press(`${modifier}+z`);
    await page.waitForFunction(() => document.querySelector('[data-testid="scoped-metalness-input"]')?.value === "40", null, { timeout: 10000 });
    await page.keyboard.press(`${modifier}+Shift+z`);
    await page.waitForFunction(value => document.querySelector('[data-testid="scoped-metalness-input"]')?.value === value, String(Math.round(finishes[BUTTON_FINISH].metalness * 100)), { timeout: 10000 });
    await page.keyboard.press(`${modifier}+z`);
    await page.waitForFunction(() => document.querySelector('[data-testid="scoped-metalness-input"]')?.value === "40", null, { timeout: 10000 });
    await waitForRecipe(page, admin, designId, recipe => recipe.zones?.some(zone => zone.groups?.length === 1 && zone.groups[0] === 0 && zone.appearance?.finish_id === null && zone.appearance?.roughness_override === 0.85 && zone.appearance?.metalness_override === 0.4), "part custom identity restored by Undo");
    await page.reload({ waitUntil: "networkidle" });
    await page.getByTestId("editor-viewport").locator("canvas").first().waitFor();
    if (await page.getByTestId("parts-toggle").getAttribute("aria-expanded") !== "true") await page.getByTestId("parts-toggle").click();
    await page.locator('[data-testid="part-row"][data-index="0"]').getByTestId("part-select").click();
    overrides = page.getByTestId("properties-panel").getByTestId("scoped-material-overrides");
    assert.equal(await overrides.getByTestId("scoped-roughness-input").inputValue(), "85", "saved part roughness reloads");
    assert.equal(await overrides.getByTestId("scoped-metalness-input").inputValue(), "40", "saved part metalness reloads");
    assert.equal(await overrides.getByTestId("scoped-opacity-input").inputValue(), "45", "saved part opacity reloads");
    assert.equal(await page.getByTestId("properties-panel").getByTestId("appearance-control").getAttribute("data-finish-id"), null, "reloaded custom part has no active CYC code");

    // An explicit spatial zone intersects curved sphere surfaces and uses the same shader and signed-in autosave.
    await page.getByTestId("add-zone").click();
    const zoneDraft = page.getByTestId("zone-creation-panel");
    await zoneDraft.waitFor();
    await zoneDraft.getByTestId("zone-draft-reset-colour").click();
    await zoneDraft.getByTestId("zone-draft-confirm").click();
    await zoneDraft.waitFor({ state: "detached", timeout: 10000 });
    const zoneProperties = page.getByTestId("zone-properties");
    await zoneProperties.waitFor({ timeout: 10000 });
    const zoneId = await zoneProperties.getAttribute("data-zone-id");
    assert.ok(zoneId);
    assert.equal(await page.locator(`[data-testid="zone-row"][data-zone-id="${zoneId}"]`).count(), 1, "the confirmed zone is present in the saved Zones list");
    await h.selectOption(zoneProperties.getByTestId("appearance-mode"), "Plated finish");
    await zoneProperties.getByTestId("appearance-choose").click();
    await page.locator(`[data-testid="appearance-picker"] [data-testid="finish-swatch"][data-code="${BUTTON_FINISH}"]`).click();
    const zoneOverrides = zoneProperties.getByTestId("scoped-material-overrides");
    await zoneOverrides.waitFor({ timeout: 10000 });
    const zoneRoughness = zoneOverrides.getByTestId("scoped-roughness-input");
    const zoneMetalness = zoneOverrides.getByTestId("scoped-metalness-input");
    const zoneOpacity = zoneOverrides.getByTestId("scoped-opacity-input");
    await zoneRoughness.fill("5"); await zoneRoughness.press("Tab");
    const lowZone = await settle(page);
    await zoneRoughness.fill("95"); await zoneRoughness.press("Tab");
    const highZone = await settle(page);
    await writeFile(`${OUT}/zone-low-roughness.png`, lowZone);
    await writeFile(`${OUT}/zone-high-roughness.png`, highZone);
    const zoneRoughnessDelta = await pixelDelta(lowZone, highZone);
    assert.ok(zoneRoughnessDelta.changedPixels > 100 && zoneRoughnessDelta.maxChannelDelta > 3, `explicit zone roughness changes WebGL pixels: ${JSON.stringify(zoneRoughnessDelta)}`);
    await zoneMetalness.fill("0"); await zoneMetalness.press("Tab");
    await waitForRecipe(page, admin, designId, recipe => recipe.zones?.some(zone => zone.id === zoneId && zone.appearance?.metalness_override === 0), "dielectric metalness override persisted before IOR A/B");
    await zoneRoughness.fill("10"); await zoneRoughness.press("Tab");
    const zoneIor = zoneOverrides.getByTestId("scoped-ior-input");
    await zoneIor.waitFor({ timeout: 10000 });
    await zoneIor.fill("1.0"); await zoneIor.press("Tab");
    await waitForRecipe(page, admin, designId, recipe => recipe.zones?.some(zone => zone.id === zoneId && zone.appearance?.ior_override === 1), "low zone IOR persisted during A/B");
    const lowZoneIor = await settle(page);
    await zoneIor.fill("2.3"); await zoneIor.press("Tab");
    await waitForRecipe(page, admin, designId, recipe => recipe.zones?.some(zone => zone.id === zoneId && zone.appearance?.ior_override === 2.3), "high zone IOR persisted during A/B");
    const highZoneIor = await settle(page);
    await writeFile(`${OUT}/zone-ior-1-0.png`, lowZoneIor);
    await writeFile(`${OUT}/zone-ior-2-3.png`, highZoneIor);
    const zoneIorDelta = await pixelDelta(lowZoneIor, highZoneIor);
    assert.ok(zoneIorDelta.changedPixels > 100 && zoneIorDelta.maxChannelDelta > 3, `explicit zone IOR changes WebGL pixels: ${JSON.stringify(zoneIorDelta)}`);
    const zoneClearcoat = zoneOverrides.getByTestId("scoped-clearcoat-input");
    await zoneClearcoat.waitFor({ timeout: 10000 });
    await zoneClearcoat.fill("0"); await zoneClearcoat.press("Tab");
    const noZoneClearcoat = await settle(page);
    await zoneClearcoat.fill("100"); await zoneClearcoat.press("Tab");
    await waitForRecipe(page, admin, designId, recipe => recipe.zones?.some(zone => zone.id === zoneId && zone.appearance?.clearcoat_override === 1), "zone clearcoat persisted");
    const fullZoneClearcoat = await settle(page);
    await writeFile(`${OUT}/zone-clearcoat-0.png`, noZoneClearcoat);
    await writeFile(`${OUT}/zone-clearcoat-100.png`, fullZoneClearcoat);
    const zoneClearcoatDelta = await pixelDelta(noZoneClearcoat, fullZoneClearcoat);
    assert.ok(zoneClearcoatDelta.changedPixels > 100 && zoneClearcoatDelta.maxChannelDelta > 3, `explicit zone clearcoat changes WebGL pixels: ${JSON.stringify(zoneClearcoatDelta)}`);
    const zoneClearcoatRoughness = zoneOverrides.getByTestId("scoped-clearcoat-roughness-input");
    await zoneClearcoatRoughness.waitFor({ timeout: 10000 });
    await zoneClearcoatRoughness.fill("5"); await zoneClearcoatRoughness.press("Tab");
    const smoothCoat = await settle(page);
    await zoneClearcoatRoughness.fill("95"); await zoneClearcoatRoughness.press("Tab");
    const roughCoat = await settle(page);
    await writeFile(`${OUT}/zone-clearcoat-roughness-5.png`, smoothCoat);
    await writeFile(`${OUT}/zone-clearcoat-roughness-95.png`, roughCoat);
    const zoneClearcoatRoughnessDelta = await pixelDelta(smoothCoat, roughCoat);
    assert.ok(zoneClearcoatRoughnessDelta.changedPixels > 100 && zoneClearcoatRoughnessDelta.maxChannelDelta > 3, `explicit zone clearcoat roughness changes WebGL pixels: ${JSON.stringify(zoneClearcoatRoughnessDelta)}`);
    await page.keyboard.press(`${modifier}+z`);
    await page.waitForFunction(() => document.querySelector('[data-testid="scoped-clearcoat-roughness-input"]')?.value === "5", null, { timeout: 10000 });
    await page.keyboard.press(`${modifier}+Shift+z`);
    await page.waitForFunction(() => document.querySelector('[data-testid="scoped-clearcoat-roughness-input"]')?.value === "95", null, { timeout: 10000 });
    await zoneMetalness.fill("90"); await zoneMetalness.press("Tab");
    await zoneRoughness.fill("95"); await zoneRoughness.press("Tab");
    const zoneOpaque = await settle(page);
    await zoneOpacity.fill("35"); await zoneOpacity.press("Tab");
    const zoneTranslucent = await settle(page);
    await writeFile(`${OUT}/zone-opacity-100.png`, zoneOpaque);
    await writeFile(`${OUT}/zone-opacity-35.png`, zoneTranslucent);
    const zoneOpacityDelta = await pixelDelta(zoneOpaque, zoneTranslucent);
    assert.ok(zoneOpacityDelta.changedPixels > 100 && zoneOpacityDelta.maxChannelDelta > 3, `explicit zone opacity changes WebGL pixels: ${JSON.stringify(zoneOpacityDelta)}`);
    const savedZone = await waitForRecipe(page, admin, designId, recipe => recipe.zones?.some(zone => zone.id === zoneId && zone.appearance?.roughness_override === 0.95 && zone.appearance?.metalness_override === 0.9 && zone.appearance?.ior_override === 2.3 && zone.appearance?.clearcoat_override === 1 && zone.appearance?.clearcoat_roughness_override === 0.95 && zone.appearance?.opacity_override === 0.35), "saved explicit zone scalar overrides");
    const zoneAppearance = savedZone.zones.find(zone => zone.id === zoneId).appearance;
    assert.equal(zoneAppearance.finish_id, null, "custom zone scalar edits clear active official identity");
    assert.equal(zoneAppearance.source_finish_id, finishes[BUTTON_FINISH].id, "custom zone scalars retain finish provenance");
    await page.getByTestId("design-export-open").click();
    const exportPanel = page.getByTestId("design-export-panel");
    const zoneExportWarnings = exportPanel.getByText(/Shader-based material zones are not baked into exported geometry or standard material data\./);
    assert.ok(await zoneExportWarnings.count() >= 1, "every export target that cannot preserve shader zones discloses the loss");
    await zoneExportWarnings.first().waitFor({ timeout: 10000 });
    await page.getByTestId("design-export-open").click();
    await page.keyboard.press(`${modifier}+z`);
    await page.waitForFunction(() => document.querySelector('[data-testid="scoped-opacity-input"]')?.value === "100", null, { timeout: 10000 });
    await page.keyboard.press(`${modifier}+Shift+z`);
    await page.waitForFunction(() => document.querySelector('[data-testid="scoped-opacity-input"]')?.value === "35", null, { timeout: 10000 });
    await waitForRecipe(page, admin, designId, recipe => recipe.zones?.some(zone => zone.id === zoneId && zone.appearance?.roughness_override === 0.95 && zone.appearance?.metalness_override === 0.9 && zone.appearance?.ior_override === 2.3 && zone.appearance?.clearcoat_override === 1 && zone.appearance?.clearcoat_roughness_override === 0.95 && zone.appearance?.opacity_override === 0.35), "zone redo persisted");
    await selectOfficialFinish(page, zoneProperties);
    const officialZone = await waitForRecipe(page, admin, designId, recipe => recipe.zones?.some(zone => zone.id === zoneId && zone.appearance?.finish_id === finishes[BUTTON_FINISH].id && zone.appearance?.roughness_override === undefined && zone.appearance?.metalness_override === undefined && zone.appearance?.opacity_override === undefined), "official zone finish restored");
    assert.equal(officialZone.zones.find(zone => zone.id === zoneId).appearance.source_finish_id, undefined, "official zone selection clears custom provenance");
    await page.keyboard.press(`${modifier}+z`);
    await page.waitForFunction(() => document.querySelector('[data-testid="scoped-metalness-input"]')?.value === "90", null, { timeout: 10000 });
    await page.keyboard.press(`${modifier}+Shift+z`);
    await page.waitForFunction(value => document.querySelector('[data-testid="scoped-metalness-input"]')?.value === value, String(Math.round(finishes[BUTTON_FINISH].metalness * 100)), { timeout: 10000 });
    await page.keyboard.press(`${modifier}+z`);
    await page.waitForFunction(() => document.querySelector('[data-testid="scoped-metalness-input"]')?.value === "90", null, { timeout: 10000 });
    await waitForRecipe(page, admin, designId, recipe => recipe.zones?.some(zone => zone.id === zoneId && zone.appearance?.finish_id === null && zone.appearance?.roughness_override === 0.95 && zone.appearance?.metalness_override === 0.9), "zone custom identity restored by Undo");
    await page.reload({ waitUntil: "networkidle" });
    await page.getByTestId("editor-viewport").locator("canvas").first().waitFor();
    await page.locator(`[data-testid="zone-row"][data-zone-id="${zoneId}"]`).click();
    const reloadedZoneOverrides = page.getByTestId("zone-properties").getByTestId("scoped-material-overrides");
    assert.equal(Number(await reloadedZoneOverrides.getByTestId("scoped-ior-input").inputValue()), 2.3, "zone IOR reloads with its saved material recipe");
    assert.equal(await reloadedZoneOverrides.getByTestId("scoped-clearcoat-input").inputValue(), "100", "zone clearcoat reloads");
    assert.equal(await reloadedZoneOverrides.getByTestId("scoped-clearcoat-roughness-input").inputValue(), "95", "zone clearcoat roughness reloads");
    assert.equal(await reloadedZoneOverrides.getByTestId("scoped-roughness-input").inputValue(), "95", "zone roughness reloads");
    assert.equal(await reloadedZoneOverrides.getByTestId("scoped-metalness-input").inputValue(), "90", "zone metalness reloads");
    assert.equal(await reloadedZoneOverrides.getByTestId("scoped-opacity-input").inputValue(), "35", "zone opacity reloads");
    await page.screenshot({ path: `${OUT}/saved-part-zone-properties-1440x1000.png` });

    // The mixed-selection gradient writes discrete values to assigned parts in one transaction.
    await page.locator('[data-testid="part-row"][data-index="1"]').getByTestId("part-select").click();
    const secondPartProperties = page.getByTestId("properties-panel");
    await h.selectOption(secondPartProperties.getByTestId("appearance-mode"), "Plated finish");
    await secondPartProperties.getByTestId("appearance-choose").click();
    await page.locator(`[data-testid="appearance-picker"] [data-testid="finish-swatch"][data-code="${BUTTON_FINISH}"]`).click();
    await waitForRecipe(page, admin, designId, recipe => recipe.zones?.some(zone => zone.groups?.length === 1 && zone.groups[0] === 1 && zone.appearance?.finish_id === finishes[BUTTON_FINISH].id), "second part official material assignment");
    const secondPartScoped = secondPartProperties.getByTestId("scoped-material-overrides");
    await secondPartScoped.getByTestId("scoped-metalness-input").fill("0"); await secondPartScoped.getByTestId("scoped-metalness-input").press("Tab");
    await secondPartScoped.getByTestId("scoped-clearcoat-input").fill("40"); await secondPartScoped.getByTestId("scoped-clearcoat-input").press("Tab");
    await page.locator('[data-testid="part-row"][data-index="0"]').getByTestId("part-select").click();
    const firstPartScoped = page.getByTestId("properties-panel").getByTestId("scoped-material-overrides");
    await firstPartScoped.getByTestId("scoped-clearcoat-input").fill("60"); await firstPartScoped.getByTestId("scoped-clearcoat-input").press("Tab");
    await page.locator('[data-testid="part-row"][data-index="1"]').getByTestId("part-select").click({ modifiers: [modifier] });
    const bulk = page.getByTestId("bulk-selection-panel");
    await bulk.waitFor({ timeout: 10000 });
    assert.equal(await bulk.getAttribute("data-count"), "2", "both parts are selected for the discrete material gradient");
    const scopedGradientBefore = await settle(page);
    const scopedGradient = page.getByTestId("bulk-scoped-material-gradient");
    await scopedGradient.getByTestId("bulk-scoped-roughness-from-value").fill("10");
    await scopedGradient.getByTestId("bulk-scoped-roughness-to-value").fill("90");
    await scopedGradient.getByTestId("bulk-scoped-include-opacity").check();
    await scopedGradient.getByTestId("bulk-scoped-opacity-from-value").fill("90");
    await scopedGradient.getByTestId("bulk-scoped-opacity-to-value").fill("50");
    await scopedGradient.getByTestId("bulk-scoped-include-metalness").check();
    await scopedGradient.getByTestId("bulk-scoped-metalness-from-value").fill("15");
    await scopedGradient.getByTestId("bulk-scoped-metalness-to-value").fill("75");
    await scopedGradient.getByTestId("bulk-scoped-include-ior").check();
    await scopedGradient.getByTestId("bulk-scoped-ior-from-value").fill("1.2");
    await scopedGradient.getByTestId("bulk-scoped-ior-to-value").fill("1.8");
    await scopedGradient.getByTestId("bulk-scoped-include-clearcoat").check();
    await scopedGradient.getByTestId("bulk-scoped-clearcoat-from-value").fill("0.2");
    await scopedGradient.getByTestId("bulk-scoped-clearcoat-to-value").fill("0.8");
    await scopedGradient.getByTestId("bulk-scoped-include-clearcoat-roughness").check();
    await scopedGradient.getByTestId("bulk-scoped-clearcoatRoughness-from-value").fill("0.15");
    await scopedGradient.getByTestId("bulk-scoped-clearcoatRoughness-to-value").fill("0.85");
    await scopedGradient.getByTestId("bulk-preview-scoped-gradient").click();
    assert.equal(await scopedGradient.getByTestId("bulk-scoped-gradient-review").getAttribute("data-eligible"), "2");
    assert.match(await scopedGradient.getByTestId("bulk-scoped-gradient-review").innerText(), /10% Surface roughness/i);
    assert.match(await scopedGradient.getByTestId("bulk-scoped-gradient-review").innerText(), /90% Surface roughness/i);
    assert.match(await scopedGradient.getByTestId("bulk-scoped-gradient-review").innerText(), /15% Metalness/i);
    assert.match(await scopedGradient.getByTestId("bulk-scoped-gradient-review").innerText(), /75% Metalness/i);
    assert.match(await scopedGradient.getByTestId("bulk-scoped-gradient-review").innerText(), /90% Opacity/i);
    assert.match(await scopedGradient.getByTestId("bulk-scoped-gradient-review").innerText(), /50% Opacity/i);
    assert.match(await scopedGradient.getByTestId("bulk-scoped-gradient-review").innerText(), /1\.20 Dielectric IOR/i);
    assert.match(await scopedGradient.getByTestId("bulk-scoped-gradient-review").innerText(), /1\.80 Dielectric IOR/i);
    assert.match(await scopedGradient.getByTestId("bulk-scoped-gradient-review").innerText(), /20% Clearcoat/i);
    assert.match(await scopedGradient.getByTestId("bulk-scoped-gradient-review").innerText(), /80% Clearcoat/i);
    assert.match(await scopedGradient.getByTestId("bulk-scoped-gradient-review").innerText(), /15% Clearcoat roughness/i);
    assert.match(await scopedGradient.getByTestId("bulk-scoped-gradient-review").innerText(), /85% Clearcoat roughness/i);
    await scopedGradient.getByTestId("bulk-apply-scoped-gradient").click();
    const scopedGradientAfter = await settle(page);
    const scopedGradientPixelDelta = await pixelDelta(scopedGradientBefore, scopedGradientAfter);
    assert.ok(scopedGradientPixelDelta.changedPixels > 100 && scopedGradientPixelDelta.maxChannelDelta > 3, `part/zone material gradient changes rendered pixels: ${JSON.stringify(scopedGradientPixelDelta)}`);
    await writeFile(`${OUT}/part-zone-gradient-before.png`, scopedGradientBefore);
    await writeFile(`${OUT}/part-zone-gradient-after.png`, scopedGradientAfter);
    const bulkRecipe = await waitForRecipe(page, admin, designId, recipe => recipe.zones?.some(zone => zone.groups?.length === 1 && zone.groups[0] === 0 && zone.appearance?.roughness_override === 0.1) && recipe.zones?.some(zone => zone.groups?.length === 1 && zone.groups[0] === 1 && zone.appearance?.roughness_override === 0.9), "saved discrete part roughness gradient");
    const firstPartAppearance = bulkRecipe.zones.find(zone => zone.groups?.length === 1 && zone.groups[0] === 0).appearance;
    const secondPartAppearance = bulkRecipe.zones.find(zone => zone.groups?.length === 1 && zone.groups[0] === 1).appearance;
    assert.equal(firstPartAppearance.finish_id, null, "custom gradient keeps no active CYC identity on the first part");
    assert.equal(firstPartAppearance.source_finish_id, finishes[BUTTON_FINISH].id, "first part retains source finish provenance");
    assert.equal(firstPartAppearance.metalness_override, 0.15);
    assert.equal(firstPartAppearance.opacity_override, 0.9);
    assert.equal(firstPartAppearance.ior_override, 1.2);
    assert.equal(firstPartAppearance.clearcoat_override, 0.2);
    assert.equal(firstPartAppearance.clearcoat_roughness_override, 0.15);
    assert.equal(secondPartAppearance.finish_id, null, "custom gradient clears active CYC identity on the second part");
    assert.equal(secondPartAppearance.source_finish_id, finishes[BUTTON_FINISH].id, "second part retains source finish provenance");
    assert.equal(secondPartAppearance.metalness_override, 0.75);
    assert.equal(secondPartAppearance.opacity_override, 0.5);
    assert.equal(secondPartAppearance.ior_override, 1.8);
    assert.equal(secondPartAppearance.clearcoat_override, 0.8);
    assert.equal(secondPartAppearance.clearcoat_roughness_override, 0.85);
    await page.keyboard.press(`${modifier}+z`);
    const undoneGradient = await waitForRecipe(page, admin, designId, recipe => recipe.zones?.some(zone => zone.groups?.length === 1 && zone.groups[0] === 1 && zone.appearance?.finish_id === null && zone.appearance?.source_finish_id === finishes[BUTTON_FINISH].id && zone.appearance?.metalness_override === 0 && zone.appearance?.clearcoat_override === 0.4 && zone.appearance?.roughness_override === undefined), "bulk scalar gradient Undo restores the pre-gradient custom state");
    const undoneFirst = undoneGradient.zones.find(zone => zone.groups?.length === 1 && zone.groups[0] === 0).appearance;
    assert.equal(undoneFirst.roughness_override, 0.85);
    assert.equal(undoneFirst.metalness_override, 0.4);
    assert.equal(undoneFirst.opacity_override, 0.45);
    assert.equal(undoneFirst.clearcoat_override, 0.6);
    assert.equal(undoneFirst.ior_override, undefined);
    assert.equal(undoneFirst.clearcoat_roughness_override, undefined);
    await page.keyboard.press(`${modifier}+Shift+z`);
    await waitForRecipe(page, admin, designId, recipe => recipe.zones?.some(zone => zone.groups?.length === 1 && zone.groups[0] === 0 && zone.appearance?.roughness_override === 0.1) && recipe.zones?.some(zone => zone.groups?.length === 1 && zone.groups[0] === 1 && zone.appearance?.roughness_override === 0.9), "bulk scalar gradient Redo");
    await page.reload({ waitUntil: "networkidle" });
    const replayedGradient = await admin.from("designs").select("draft_recipe").eq("id", designId).single();
    assert.equal(replayedGradient.data.draft_recipe.zones.find(zone => zone.groups?.length === 1 && zone.groups[0] === 0).appearance.roughness_override, 0.1, "saved gradient assignment persists after reload");
    assert.equal(replayedGradient.data.draft_recipe.zones.find(zone => zone.groups?.length === 1 && zone.groups[0] === 1).appearance.roughness_override, 0.9, "saved gradient assignment persists after reload");
    assert.equal(replayedGradient.data.draft_recipe.zones.find(zone => zone.groups?.length === 1 && zone.groups[0] === 0).appearance.metalness_override, 0.15, "saved metalness gradient assignment persists after reload");
    assert.equal(replayedGradient.data.draft_recipe.zones.find(zone => zone.groups?.length === 1 && zone.groups[0] === 1).appearance.metalness_override, 0.75, "saved metalness gradient assignment persists after reload");
    assert.equal(replayedGradient.data.draft_recipe.zones.find(zone => zone.groups?.length === 1 && zone.groups[0] === 0).appearance.opacity_override, 0.9, "saved opacity gradient assignment persists after reload");
    assert.equal(replayedGradient.data.draft_recipe.zones.find(zone => zone.groups?.length === 1 && zone.groups[0] === 1).appearance.opacity_override, 0.5, "saved opacity gradient assignment persists after reload");
    assert.equal(replayedGradient.data.draft_recipe.zones.find(zone => zone.groups?.length === 1 && zone.groups[0] === 0).appearance.ior_override, 1.2, "saved IOR gradient assignment persists after reload");
    assert.equal(replayedGradient.data.draft_recipe.zones.find(zone => zone.groups?.length === 1 && zone.groups[0] === 1).appearance.ior_override, 1.8, "saved IOR gradient assignment persists after reload");
    assert.equal(replayedGradient.data.draft_recipe.zones.find(zone => zone.groups?.length === 1 && zone.groups[0] === 0).appearance.clearcoat_roughness_override, 0.15, "saved coat roughness gradient assignment persists after reload");
    assert.equal(replayedGradient.data.draft_recipe.zones.find(zone => zone.groups?.length === 1 && zone.groups[0] === 1).appearance.clearcoat_roughness_override, 0.85, "saved coat roughness gradient assignment persists after reload");

    return { savedModelFormat: "OBJ + MTL", savedPartAppearance: true, savedZoneAppearance: true, partOpacityDelta, zoneRoughnessDelta, zoneIorDelta, zoneClearcoatDelta, zoneClearcoatRoughnessDelta, zoneOpacityDelta, scopedGradientPixelDelta, partUndoRedo: true, zoneUndoRedo: true, partZoneBulkGradient: true, opacityGradient: true, iorClearcoatAndCoatRoughnessGradients: true, zoneExportLossWarning: true, noActiveCycAfterCustomization: true };
  } finally {
    if (designId) await admin.from("designs").delete().eq("id", designId);
    await admin.storage.from("product-models").remove([modelPath]);
    await restore();
  }
}
