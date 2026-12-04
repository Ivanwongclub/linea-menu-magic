// Phase 3: finish picker.
//
// A metal product's "Change finish" sheet lists only its attached public
// finishes (not every public finish); picking one updates
// draft_recipe.finish_id (checked signed in, where autosave writes it
// back); a non-metal product shows COLOUR instead; the ruler toggle is
// present in both cases (collision 18 — replaces the old measurement line
// assertion); no floating toolbar exists.
//
// The local seed (migrations only — see docs/3d-editor/STATUS.md's M4 note)
// carries zero public finishes, zero product_finishes attachments and no
// non-metal product with colours, so this scenario seeds all three itself.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";

const TINY_OBJ = "o cube\nv 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf 1 2 3 4\n";

async function publish(admin, product, modelPath, referenceVariantId) {
  const uploaded = await admin.storage
    .from("product-models")
    .upload(modelPath, new Blob([TINY_OBJ], { type: "model/obj" }), { upsert: true, contentType: "model/obj" });
  if (uploaded.error) throw new Error(uploaded.error.message);
  const itemCode = product.item_code ?? `E2E-${product.id.slice(0, 8)}`;
  const { error } = await admin
    .from("products")
    .update({ model_storage_path: modelPath, status: "active", is_public: true, brand_id: null, item_code: itemCode })
    .eq("id", product.id);
  if (error) throw new Error(error.message);
  // Separate update: `products_reset_model_scale` fires before update OF
  // `model_storage_path` and clobbers scale fields set in the same statement.
  // TINY_OBJ's primary raw dimension is 1 unit; the size variant is 15mm —
  // the buyer refusal (Phase 4b) needs a confirmed scale, and its exact
  // value is irrelevant to this scenario's assertions.
  const { error: scaleError } = await admin
    .from("products")
    .update({ model_scale_status: "confirmed", model_scale_factor: 15, model_scale_method: "unit_mm", model_scale_reference_variant_id: referenceVariantId })
    .eq("id", product.id);
  if (scaleError) throw new Error(scaleError.message);
}

async function restoreProduct(admin, product, modelPath) {
  await admin
    .from("products")
    .update({
      model_storage_path: product.model_storage_path,
      status: product.status,
      is_public: product.is_public,
      brand_id: product.brand_id,
      item_code: product.item_code,
      model_scale_status: product.model_scale_status ?? "unconfirmed",
      model_scale_factor: product.model_scale_factor ?? null,
      model_scale_method: product.model_scale_method ?? null,
      model_scale_reference_variant_id: product.model_scale_reference_variant_id ?? null,
    })
    .eq("id", product.id);
  await admin.storage.from("product-models").remove([modelPath]);
}

export default async function ({ page, base, admin, editor, h }) {
  const { data: products, error } = await admin
    .from("products")
    .select(
      "id, slug, item_code, model_storage_path, status, is_public, brand_id, " +
        "model_scale_status, model_scale_factor, model_scale_method, model_scale_reference_variant_id, " +
        "material:product_materials!material_id(is_metal)",
    )
    .order("slug")
    .limit(300);
  if (error) throw new Error(error.message);

  // A product that already has a default size variant cannot take this
  // scenario's own, and the row order of an unordered query moves as other
  // scenarios update products — so choose by slug, among the ones with no
  // variants of their own.
  const { data: variantRows, error: variantError } = await admin.from("product_size_variants").select("product_id");
  if (variantError) throw new Error(variantError.message);
  const sized = new Set((variantRows ?? []).map((row) => row.product_id));
  const free = products.filter((p) => !sized.has(p.id));
  const metalProduct = free.find((p) => p.material?.is_metal);
  const colourProduct = free.find((p) => !p.material?.is_metal);
  if (!metalProduct) throw new Error("no metal product in the seed");
  if (!colourProduct) throw new Error("no non-metal product in the seed");

  const { data: allFinishes, error: finishesError } = await admin.from("finishes").select("id, cyc_code, is_public").limit(5);
  if (finishesError) throw new Error(finishesError.message);
  if (allFinishes.length < 4) throw new Error("need at least 4 finishes in the seed to seed attached vs. unattached");
  const [attachedA, attachedB, ...unattached] = allFinishes;
  const publicFinishIds = [attachedA.id, attachedB.id, ...unattached.map((f) => f.id)];

  const restoreFinishPublic = async () => {
    await Promise.all(allFinishes.map((f) => admin.from("finishes").update({ is_public: f.is_public }).eq("id", f.id)));
  };

  const metalModelPath = `models/${metalProduct.id}/e2e-finish-picker.obj`;
  const colourModelPath = `models/${colourProduct.id}/e2e-finish-picker.obj`;
  const metalItemCode = metalProduct.item_code ?? `E2E-${metalProduct.id.slice(0, 8)}`;

  const cleanup = async () => {
    await admin.from("designs").delete().eq("product_id", metalProduct.id).eq("owner_id", editor.userId);
    await admin.from("product_finishes").delete().eq("product_id", metalProduct.id).in("finish_id", [attachedA.id, attachedB.id]);
    await admin.from("product_colours").delete().eq("product_id", colourProduct.id).eq("name", "E2E Seed Colour");
    await admin.from("product_size_variants").delete().eq("product_id", metalProduct.id).eq("size_label", "E2E Seed Size");
    await admin.from("product_size_variants").delete().eq("product_id", colourProduct.id).eq("size_label", "E2E Seed Size");
    await restoreFinishPublic();
    await restoreProduct(admin, metalProduct, metalModelPath);
    await restoreProduct(admin, colourProduct, colourModelPath);
  };

  try {
    // Seed: publish finishes, attach two of them to the metal product, leave
    // the rest public-but-unattached so "attached only" is a real filter.
    await Promise.all(publicFinishIds.map((id) => admin.from("finishes").update({ is_public: true }).eq("id", id)));
    const attach = await admin
      .from("product_finishes")
      .insert([
        { product_id: metalProduct.id, finish_id: attachedA.id, sort_order: 0 },
        { product_id: metalProduct.id, finish_id: attachedB.id, sort_order: 1 },
      ]);
    if (attach.error) throw new Error(attach.error.message);

    // Seed: a colour for the non-metal product.
    const colourInsert = await admin
      .from("product_colours")
      .insert({ product_id: colourProduct.id, name: "E2E Seed Colour", hex: "#334455", sort_order: 0 });
    if (colourInsert.error) throw new Error(colourInsert.error.message);

    // Seed: a size variant for each — the ruler needs one, and
    // Phase 4b's buyer refusal needs a confirmed scale's reference variant.
    const sizeInsert = await admin
      .from("product_size_variants")
      .insert([
        { product_id: metalProduct.id, size_label: "E2E Seed Size", size_primary_mm: 15, is_default: true, sort_order: 0 },
        { product_id: colourProduct.id, size_label: "E2E Seed Size", size_primary_mm: 15, is_default: true, sort_order: 0 },
      ])
      .select("id, product_id");
    if (sizeInsert.error) throw new Error(sizeInsert.error.message);
    const metalVariantId = sizeInsert.data.find((v) => v.product_id === metalProduct.id).id;
    const colourVariantId = sizeInsert.data.find((v) => v.product_id === colourProduct.id).id;

    await publish(admin, metalProduct, metalModelPath, metalVariantId);
    await publish(admin, colourProduct, colourModelPath, colourVariantId);

    /* ---- metal product: FINISH group, attached-only picker, ruler toggle, view tools ---- */
    await page.goto(`${base}/designer-studio/editor/new?product=${metalProduct.slug}`, { waitUntil: "networkidle" });
    await h.dismissCookies();
    await page.getByTestId("editor-viewport").locator("canvas").first().waitFor({ timeout: 20000 });
    const panel = page.getByTestId("editor-panel");
    await panel.waitFor({ timeout: 10000 });
    assert.equal(await panel.locator('[data-testid="panel-group"][data-group="finish"]').count(), 1, "a metal product gets the FINISH group");
    // E2 U9: **Phase 3 R2 — "no floating toolbar over the viewport" — is
    // retired.** The cluster is view tools only: reset view, zoom to fit and
    // the ruler. Undo and redo stayed in the document bar (U7).
    const toolbar = page.getByTestId("viewport-toolbar");
    assert.equal(await toolbar.count(), 1, "the view-tools cluster is over the viewport (U9)");
    assert.equal(await page.getByTestId("ruler-toggle").count(), 1, "ruler toggle is present (collision 18)");
    for (const tool of ["view-reset", "view-fit", "ruler-toggle"]) {
      assert.equal(await toolbar.getByTestId(tool).count(), 1, `${tool} is in the cluster`);
    }
    for (const verb of ["undo", "redo"]) {
      assert.equal(await toolbar.getByTestId(verb).count(), 0, `${verb} is a document verb, not a view tool (E2 §3.4 item 4)`);
    }
    assert.equal(await toolbar.getByTestId("viewport-brush").count(), 0, "and the brush only joins while a paint zone is armed");

    await page.getByTestId("change-finish").click();
    const pickerDialog = page.getByRole("dialog");
    await pickerDialog.waitFor({ timeout: 10000 });
    assert.notEqual(await pickerDialog.getAttribute("aria-modal"), "true", "finish selection does not make the editor modal");
    assert.equal(await page.locator("[data-radix-dialog-overlay]").count(), 0, "finish selection does not dim or blur the editor with an overlay");
    const viewportBox = await page.getByTestId("editor-viewport").boundingBox();
    assert.ok(viewportBox?.width > 0 && viewportBox?.height > 0, "the live 3D viewport remains present while selecting a finish");
    const grid = page.locator('[data-testid="finish-swatch"]');
    await grid.first().waitFor({ timeout: 10000 });
    const shownCodes = await grid.evaluateAll((els) => els.map((el) => el.getAttribute("data-code")));
    assert.equal(shownCodes.length, 2, "the picker lists only the product's attached public finishes");
    assert.deepEqual(
      [...shownCodes].sort(),
      [attachedA.cyc_code, attachedB.cyc_code].sort(),
      "exactly the two attached finishes, not the unattached public ones",
    );

    /* ---- non-metal product: the same material frame carries free colour editing ---- */
    await page.goto(`${base}/designer-studio/editor/new?product=${colourProduct.slug}`, { waitUntil: "networkidle" });
    await h.dismissCookies();
    await page.getByTestId("editor-viewport").locator("canvas").first().waitFor({ timeout: 20000 });
    const colourPanel = page.getByTestId("editor-panel");
    assert.equal(await colourPanel.locator('[data-testid="panel-group"][data-group="colour"]').count(), 0, "no separate colour panel");
    assert.equal(await colourPanel.locator('[data-testid="panel-group"][data-group="finish"]').count(), 1, "one material/colour frame");
    assert.equal(await page.getByTestId("model-colour-picker").count(), 1, "arbitrary colour picker renders");
    assert.equal(await page.getByTestId("ruler-toggle").count(), 1, "ruler toggle is present (collision 18)");

    // Mobile quick colour is anchored to the viewport; it must leave the live
    // model visible, avoid a modal backdrop and drive the same render state.
    await page.setViewportSize({ width: 390, height: 844 });
    const quickColour = page.getByTestId("viewport-quick-colour");
    await quickColour.waitFor({ state: "visible", timeout: 10000 });
    const canvas = page.getByTestId("editor-viewport").locator("canvas").first();
    const canvasBox = await canvas.boundingBox();
    assert.ok(canvasBox && canvasBox.width > 80 && canvasBox.height > 80, "mobile WebGL canvas has a usable touch area");
    await page.mouse.click(canvasBox.x + 72, canvasBox.y + Math.min(140, canvasBox.height - 12));
    await page.waitForTimeout(250);
    const beforeColour = await canvas.screenshot();
    await quickColour.click();
    const quickPalette = page.getByTestId("viewport-quick-colour-popover");
    await quickPalette.waitFor({ state: "visible", timeout: 10000 });
    await page.waitForFunction(() => {
      const element = document.querySelector('[data-testid="viewport-quick-colour-popover"]');
      return !!element && getComputedStyle(element).opacity === "1";
    }, null, { timeout: 2000 });
    assert.equal(await page.locator("[data-radix-dialog-overlay]").count(), 0, "mobile quick colour does not dim the viewport");
    const palettePresentation = await quickPalette.evaluate((element) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      const topElement = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      const channels = style.backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [];
      return {
        background: style.backgroundColor,
        opaque: channels.length === 3 || channels[3] === 1,
        opacityDuringOpen: style.opacity,
        zIndex: style.zIndex,
        topElement: topElement?.getAttribute("data-testid") ?? topElement?.tagName,
      };
    });
    assert.equal(palettePresentation.opaque, true, `quick palette has a solid background above the model: ${JSON.stringify(palettePresentation)}`);
    const liveViewport = await page.getByTestId("editor-viewport").boundingBox();
    assert.ok(liveViewport?.height >= 200, "the live model remains visible above the mobile sheet");
    const charcoal = quickPalette.locator('[data-testid="colour-preset"][aria-label="Charcoal"]');
    await charcoal.click();
    await page.waitForTimeout(150);
    const afterColour = await canvas.screenshot();
    assert.notDeepEqual(afterColour, beforeColour, "choosing a quick swatch changes the rendered 3D canvas");
    await quickPalette.locator('[data-testid="colour-preset"][aria-label="Charcoal"][aria-pressed="true"]').waitFor({ timeout: 10000 });
    if (process.env.WINCYC_EVIDENCE_DIR) {
      const evidenceDir = process.env.WINCYC_EVIDENCE_DIR;
      mkdirSync(evidenceDir, { recursive: true });
      await page.screenshot({ path: path.join(evidenceDir, "editor-quick-colour-picker-mobile-390x844.png") });
    }
    await quickColour.click();
    await quickPalette.waitFor({ state: "detached", timeout: 3000 });
    if (process.env.WINCYC_EVIDENCE_DIR) {
      await page.screenshot({ path: path.join(process.env.WINCYC_EVIDENCE_DIR, "editor-quick-colour-preview-mobile-390x844.png") });
    }
    await page.setViewportSize({ width: 1280, height: 720 });

    /* ---- signed in: selecting a finish updates draft_recipe.finish_id ---- */
    await admin.from("designs").delete().eq("product_id", metalProduct.id).eq("owner_id", editor.userId);
    await h.login(editor);
    await page.goto(`${base}/designer-studio/editor/new?product=${metalProduct.slug}`, { waitUntil: "networkidle" });
    await page.waitForURL((u) => /^\/designer-studio\/editor\/[0-9a-f-]{36}$/.test(u.pathname), { timeout: 20000 });
    const designId = page.url().split("/").pop();
    await page.getByTestId("editor-viewport").locator("canvas").first().waitFor({ timeout: 20000 });

    await page.getByTestId("change-finish").click();
    await page.locator('[data-testid="finish-swatch"]').first().waitFor({ timeout: 10000 });
    const targetCode = attachedB.cyc_code;
    await page.locator(`[data-testid="finish-swatch"][data-code="${targetCode}"]`).click();

    await page.getByTestId("autosave-status").waitFor({ timeout: 10000 });
    await page.waitForTimeout(2500); // let the 2s debounce flush

    const { data: design, error: designError } = await admin.from("designs").select("draft_recipe").eq("id", designId).single();
    if (designError) throw new Error(designError.message);
    assert.equal(design.draft_recipe?.finish_id, attachedB.id, "draft_recipe.finish_id matches the finish that was clicked");

    // The editor's Saved Designs section must use the same RLS-filtered query,
    // search by product identity, and open a selected design in a new tab.
    await page.getByTestId("output-toggle").click();
    const savedDesigns = page.getByTestId("saved-designs-section");
    await savedDesigns.waitFor({ timeout: 10000 });
    const search = page.getByTestId("saved-designs-search");
    await search.fill(metalItemCode);
    const savedRow = page.locator(`[data-testid="saved-design-row"][data-design-id="${designId}"]`);
    await savedRow.waitFor({ timeout: 10000 });
    assert.equal(await page.getByTestId("saved-design-row").count(), 1, "search narrows the library to the matching visible design");
    const originalEditorUrl = page.url();
    const popupPromise = page.context().waitForEvent("page");
    await savedRow.getByTestId("saved-design-open").click();
    const reopened = await popupPromise;
    await reopened.waitForURL(new RegExp(`/designer-studio/editor/${designId}$`), { timeout: 20000 });
    await reopened.getByTestId("editor-viewport").locator("canvas").first().waitFor({ timeout: 20000 });
    assert.equal(page.url(), originalEditorUrl, "opening a saved design leaves the current editor tab in place");
    await reopened.close();

    return {
      metal: { attachedShown: shownCodes.length },
      mobileQuickColour: { changedCanvas: !afterColour.equals(beforeColour), palettePresentation },
      colour: "Free colour control inside the material frame",
      autosave: { designId, finishId: design.draft_recipe?.finish_id },
      savedDesigns: { searchedBy: metalItemCode, openedInNewTab: true },
    };
  } finally {
    await cleanup();
  }
}
