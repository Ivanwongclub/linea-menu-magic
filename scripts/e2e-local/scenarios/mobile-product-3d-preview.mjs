import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { POLO_OBJ, parseObjRawBounds } from "../lib/calibration.mjs";

const MODEL_PATH = (productId) => `models/${productId}/e2e-mobile-preview-${randomUUID()}.obj`;
const HEXES = ["#1A1A1A", "#D92D42"];
const CUSTOM_HEX = "#214F9A";

async function changedPixels(before, after) {
  const a = await sharp(before).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const b = await sharp(after).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual(a.info, b.info, "paired model captures have matching dimensions");
  let changed = 0;
  for (let i = 0; i < a.data.length; i += a.info.channels) {
    if (Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2])) > 5) changed++;
  }
  return changed;
}

export default async function ({ page, base, admin, h }) {
  const evidenceDir = process.env.MOBILE_PREVIEW_OUT ?? "/tmp/wincyc-mobile-preview";
  await mkdir(evidenceDir, { recursive: true });
  const { data: products, error: productError } = await admin
    .from("products")
    .select("id, slug, status, is_public, brand_id, item_code, material_id, default_finish_id, model_url, model_storage_path, model_scale_status, model_scale_factor, model_scale_method, model_scale_reference_variant_id")
    .like("slug", "sample-%")
    .order("slug")
    .limit(12);
  if (productError) throw productError;
  const product = products?.[9];
  assert.ok(product, "a distinct seeded product exists for public and Trim Library preview routes");
  const { data: colours = [], error: colourError } = await admin.from("product_colours").select("*").eq("product_id", product.id);
  if (colourError) throw colourError;
  const { data: materials, error: materialError } = await admin.from("product_materials").select("id").eq("is_metal", false).limit(1);
  if (materialError) throw materialError;
  assert.ok(materials?.[0], "a dielectric product material exists");

  const bounds = parseObjRawBounds(readFileSync(POLO_OBJ, "utf8"));
  const scaleFactor = 10.8 / bounds.primary_raw;
  const modelPath = MODEL_PATH(product.id);
  const variantSortOrder = 990;
  let variantId;
  let uploaded = false;

  const ok = (result) => { if (result.error) throw new Error(result.error.message); return result.data; };
  const restore = async () => {
    ok(await admin.from("product_colours").delete().eq("product_id", product.id));
    if (colours.length) ok(await admin.from("product_colours").insert(colours));
    if (variantId) ok(await admin.from("product_size_variants").delete().eq("id", variantId));
    if (uploaded) ok(await admin.storage.from("product-models").remove([modelPath]));
    ok(await admin.from("products").update({
      status: product.status,
      is_public: product.is_public,
      brand_id: product.brand_id,
      item_code: product.item_code,
      material_id: product.material_id,
      default_finish_id: product.default_finish_id,
      model_url: product.model_url,
      model_storage_path: product.model_storage_path,
    }).eq("id", product.id));
    ok(await admin.from("products").update({
      model_scale_status: product.model_scale_status ?? "unconfirmed",
      model_scale_factor: product.model_scale_factor ?? null,
      model_scale_method: product.model_scale_method ?? null,
      model_scale_reference_variant_id: product.model_scale_reference_variant_id ?? null,
    }).eq("id", product.id));
  };
  const evidence = {};
  await restore();

  try {
    const bytes = readFileSync(POLO_OBJ);
    ok(await admin.storage.from("product-models").upload(modelPath, new Blob([bytes], { type: "model/obj" }), { upsert: true, contentType: "model/obj" }));
    uploaded = true;
    const variant = ok(await admin.from("product_size_variants").insert({ product_id: product.id, size_primary_mm: 10.8, size_label: "E2E mobile preview", is_default: false, sort_order: variantSortOrder }).select("id").single());
    variantId = variant.id;
    ok(await admin.from("products").update({
      status: "active", is_public: true, brand_id: null, item_code: `E2E-MOB-${product.id.slice(0, 8).toUpperCase()}`, material_id: materials[0].id, default_finish_id: null,
      model_url: null, model_storage_path: modelPath,
    }).eq("id", product.id));
    ok(await admin.from("products").update({ model_scale_status: "confirmed", model_scale_factor: scaleFactor, model_scale_method: "unit_mm", model_scale_reference_variant_id: variantId }).eq("id", product.id));
    ok(await admin.from("product_colours").insert([
      { product_id: product.id, name: "Night", hex: HEXES[0], sort_order: 0 },
      { product_id: product.id, name: "Rose", hex: HEXES[1], sort_order: 1 },
    ]));

    const inspectRoute = async (route, open3D, width) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`${base}${route}`, { waitUntil: "networkidle" });
      await h.dismissCookies();
      if (open3D) await page.getByTestId("gallery-3d").click();
      const stage = page.getByTestId("product-model-stage");
      const canvas = stage.locator("canvas");
      await canvas.waitFor({ timeout: 30000 });
      await page.waitForFunction(() => document.querySelector('[data-testid="product-model-stage"] canvas')?.dataset.modelReady === "true", null, { timeout: 30000 });
      const controls = page.getByTestId("product-preview-controls-mobile");
      await controls.waitFor();

      const canvasBefore = await canvas.screenshot();
      await controls.getByTestId("colour-swatch").nth(1).click();
      await page.waitForTimeout(500);
      const canvasAfter = await canvas.screenshot();
      const swatchDelta = await changedPixels(canvasBefore, canvasAfter);
      assert.ok(swatchDelta > 50, `${route}: selecting a colour updates the actual 3D canvas (${swatchDelta} changed pixels)`);

      await controls.getByRole("button", { name: /custom/i }).click();
      const inline = page.getByTestId("inline-custom-colour");
      await inline.waitFor();
      assert.equal(await page.locator("[data-radix-dialog-overlay]").count(), 0, `${route}: custom colour editor does not add a dimming dialog overlay`);
      const beforeCustom = await canvas.screenshot();
      const customHex = inline.locator('input:not([type="range"])').first();
      await customHex.fill(CUSTOM_HEX);
      await page.waitForTimeout(500);
      const afterCustom = await canvas.screenshot();
      const customDelta = await changedPixels(beforeCustom, afterCustom);
      assert.ok(customDelta > 50, `${route}: custom HEX entry immediately updates the 3D canvas (${customDelta} changed pixels)`);

      await customHex.scrollIntoViewIfNeeded();
      await page.waitForTimeout(150);
      const geometry = await page.evaluate(() => {
        const model = document.querySelector('[data-testid="product-model-stage"]');
        const panel = document.querySelector('[data-testid="product-preview-controls-mobile"]');
        const m = model.getBoundingClientRect();
        const p = panel.getBoundingClientRect();
        const stickyTop = parseFloat(getComputedStyle(model).top);
        return {
          position: getComputedStyle(model).position,
          stickyTop,
          modelTop: m.top,
          modelBottom: m.bottom,
          controlsTop: p.top,
          controlsBottom: p.bottom,
          viewportHeight: innerHeight,
          modelVisible: m.bottom > 0 && m.top < innerHeight,
          controlsFullyVisible: p.top >= 0 && p.bottom <= innerHeight + 1,
          verticalOverlap: Math.max(0, Math.min(m.bottom, p.bottom) - Math.max(m.top, p.top)),
        };
      });
      await page.screenshot({ path: `${evidenceDir}/${open3D ? "public" : "trim-library"}-editing-state-390x844.png` });
      assert.equal(geometry.position, "sticky", `${route}: mobile 3D model stays sticky while colour controls are scrolled`);
      assert.ok(geometry.modelVisible, `${route}: the model remains visible while editing colour`);
      assert.ok(geometry.controlsFullyVisible, `${route}: the colour panel remains within the visible viewport: ${JSON.stringify(geometry)}`);
      assert.equal(geometry.verticalOverlap, 0, `${route}: the sticky model does not cover the colour controls: ${JSON.stringify(geometry)}`);
      assert.equal(await page.locator("[data-radix-dialog-overlay]").count(), 0, `${route}: no dialog backdrop is shown`);
      await page.screenshot({ path: `${evidenceDir}/${open3D ? "public" : "trim-library"}-${width}x844.png` });
      return { swatchDelta, customDelta, ...geometry, noBackdrop: true };
    };

    const inspectDesktopRoute = async (route, open3D) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${base}${route}`, { waitUntil: "networkidle" });
      await h.dismissCookies();
      if (open3D) await page.getByTestId("gallery-3d").click();
      const stage = page.getByTestId("product-model-stage");
      const canvas = stage.locator("canvas");
      await canvas.waitFor({ timeout: 30000 });
      await page.waitForFunction(() => document.querySelector('[data-testid="product-model-stage"] canvas')?.dataset.modelReady === "true", null, { timeout: 30000 });
      const controls = page.getByTestId("product-preview-controls-desktop");
      await controls.waitFor({ state: "visible" });
      const beforeSwatch = await canvas.screenshot();
      await controls.getByTestId("colour-swatch").nth(1).click();
      await page.waitForTimeout(350);
      const swatchDelta = await changedPixels(beforeSwatch, await canvas.screenshot());
      assert.ok(swatchDelta > 50, `${route}: desktop swatch changes the actual 3D canvas (${swatchDelta} changed pixels)`);
      await controls.getByRole("button", { name: /custom/i }).click();
      const inline = page.getByTestId("inline-custom-colour");
      await inline.waitFor();
      assert.equal(await page.locator("[data-radix-dialog-overlay]").count(), 0, `${route}: desktop custom editor has no backdrop`);
      const beforeCustom = await canvas.screenshot();
      await inline.locator('input:not([type="range"])').first().fill(CUSTOM_HEX);
      await page.waitForTimeout(350);
      const customDelta = await changedPixels(beforeCustom, await canvas.screenshot());
      assert.ok(customDelta > 50, `${route}: desktop HEX entry updates the actual 3D canvas (${customDelta} changed pixels)`);
      const geometry = await page.evaluate(() => {
        const model = document.querySelector('[data-testid="product-model-stage"]').getBoundingClientRect();
        const panel = document.querySelector('[data-testid="product-preview-controls-desktop"]').getBoundingClientRect();
        return { modelLeft: model.left, modelRight: model.right, controlsLeft: panel.left, controlsRight: panel.right, overlap: Math.max(0, Math.min(model.right, panel.right) - Math.max(model.left, panel.left)) };
      });
      assert.equal(geometry.overlap, 0, `${route}: desktop controls stay beside the artwork: ${JSON.stringify(geometry)}`);
      await page.screenshot({ path: `${evidenceDir}/${open3D ? "public" : "trim-library"}-desktop-1440x900.png` });
      return { swatchDelta, customDelta, ...geometry, noBackdrop: true };
    };

    evidence.publicProduct = [];
    evidence.trimLibraryDetail = [];
    for (const width of [320, 390, 430]) {
      evidence.publicProduct.push(await inspectRoute(`/products/${product.slug}`, true, width));
      evidence.trimLibraryDetail.push(await inspectRoute(`/designer-studio/products/${product.slug}`, false, width));
    }
    evidence.publicDesktop = await inspectDesktopRoute(`/products/${product.slug}`, true);
    evidence.trimLibraryDesktop = await inspectDesktopRoute(`/designer-studio/products/${product.slug}`, false);
  } finally {
    await restore();
  }
  const restoredProduct = ok(await admin.from("products").select("id, slug, status, is_public, brand_id, item_code, material_id, default_finish_id, model_url, model_storage_path, model_scale_status, model_scale_factor, model_scale_method, model_scale_reference_variant_id").eq("id", product.id).single());
  assert.deepEqual(restoredProduct, product, "the temporary sample product is restored exactly");
  const restoredColours = ok(await admin.from("product_colours").select("*").eq("product_id", product.id));
  assert.deepEqual([...restoredColours].sort((a, b) => a.id.localeCompare(b.id)), [...colours].sort((a, b) => a.id.localeCompare(b.id)), "the original product colours are restored exactly");
  return evidence;
}
