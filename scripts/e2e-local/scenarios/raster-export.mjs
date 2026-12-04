// E04: verify an authenticated raster design asset survives actual Editor GLB export.
import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { unzipSync } from "fflate";
import { REPO_ROOT } from "../lib/stack.mjs";
import { POLO_OBJ } from "../lib/calibration.mjs";
import { openEditorFor, stageAppearance } from "../lib/appearance.mjs";
import { parseObjRawBounds } from "../../../src/features/admin/lib/objBounds.ts";

const RASTER = join(REPO_ROOT, "scripts/e2e-local/fixtures/logo-raster.png");

function installExporterGlobals() {
  const originalFileReader = globalThis.FileReader;
  const originalProgressEvent = globalThis.ProgressEvent;
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((result) => {
        this.result = result;
        this.onload?.({ target: this });
        this.onloadend?.({ target: this });
      }).catch((error) => this.onerror?.(error));
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((result) => {
        this.result = `data:${blob.type};base64,${Buffer.from(result).toString("base64")}`;
        this.onload?.({ target: this });
        this.onloadend?.({ target: this });
      }).catch((error) => this.onerror?.(error));
    }
  };
  globalThis.ProgressEvent ??= class { constructor(type, init = {}) { this.type = type; Object.assign(this, init); } };
  return () => {
    if (originalFileReader === undefined) delete globalThis.FileReader;
    else globalThis.FileReader = originalFileReader;
    if (originalProgressEvent === undefined) delete globalThis.ProgressEvent;
    else globalThis.ProgressEvent = originalProgressEvent;
  };
}

async function makeGlbFromObj(objText) {
  const restoreGlobals = installExporterGlobals();
  try {
    const scene = new OBJLoader().parse(objText);
    scene.traverse((object) => {
      if (object.isMesh) object.material = new THREE.MeshStandardMaterial({ color: "#9a9a9a", roughness: 0.6 });
    });
    scene.updateMatrixWorld(true);
    return Buffer.from(await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: true }));
  } finally {
    restoreGlobals();
  }
}

function readGlbJson(bytes) {
  assert.equal(bytes.readUInt32LE(0), 0x46546c67, "export has GLB magic");
  assert.equal(bytes.readUInt32LE(4), 2, "export is glTF 2");
  const length = bytes.readUInt32LE(12);
  return JSON.parse(bytes.subarray(20, 20 + length).toString("utf8").replace(/\0+$/, "").trim());
}

export default async function ({ page, base, admin, editor, h }) {
  const objText = readFileSync(POLO_OBJ, "utf8");
  const bounds = parseObjRawBounds(objText);
  const scale = 15 / bounds.primary_raw;
  const glbBytes = await makeGlbFromObj(objText);
  const { product, restore } = await stageAppearance(admin, "sample-snap-fasteners-jeans-buttons", "e2e-raster-export.obj");
  const alternatePath = `models/${product.id}/e2e-raster-export.glb`;
  const exportPath = join(tmpdir(), `wincyc-raster-export-${process.pid}.glb`);
  const objExportPath = join(tmpdir(), `wincyc-raster-export-${process.pid}.obj.zip`);
  let formatRowCreated = false;
  let designId;
  let rasterAsset;
  try {
    const { data: stagedProduct, error: stagedProductError } = await admin.from("products")
      .select("model_storage_path")
      .eq("id", product.id)
      .single();
    if (stagedProductError) throw new Error(stagedProductError.message);
    const primaryPath = stagedProduct.model_storage_path;
    const uploaded = await admin.storage.from("product-models").upload(alternatePath, new Blob([glbBytes], { type: "model/gltf-binary" }), {
      upsert: true,
      contentType: "model/gltf-binary",
    });
    if (uploaded.error) throw new Error(uploaded.error.message);
    const format = await admin.from("product_model_formats").insert({
      product_id: product.id,
      format: "glb",
      storage_path: alternatePath,
      primary_storage_path: primaryPath,
      raw_primary: bounds.primary_raw,
      scale_factor: scale,
    });
    if (format.error) throw new Error(format.error.message);
    formatRowCreated = true;

    await h.login(editor);
    designId = await openEditorFor(page, base, product);
    const viewport = page.getByTestId("editor-viewport");
    await viewport.locator("canvas").first().waitFor({ timeout: 40000 });
    const formatSelect = page.getByTestId("model-format-select");
    await formatSelect.waitFor({ timeout: 20000 });
    assert.deepEqual(await formatSelect.locator("option").evaluateAll((items) => items.map((item) => item.value)), ["obj", "glb"]);
    await formatSelect.selectOption("glb");
    await page.waitForFunction(() => document.querySelector('[data-testid="model-format-select"]')?.value === "glb");
    await page.waitForFunction(() => document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-model-size-mm") === "15.00", null, { timeout: 40000 });

    await page.getByTestId("logo-input").setInputFiles({
      name: "e2e-raster-export.png",
      mimeType: "image/png",
      buffer: readFileSync(RASTER),
    });
    const assetDeadline = Date.now() + 30000;
    while (Date.now() < assetDeadline) {
      const { data } = await admin.from("design_assets")
        .select("id, kind, mime_type, storage_path")
        .eq("owner_id", editor.userId)
        .eq("original_filename", "e2e-raster-export.png");
      rasterAsset = data?.[0];
      if (rasterAsset) break;
      await page.waitForTimeout(250);
    }
    assert.ok(rasterAsset, "authenticated raster asset upload completes");
    assert.equal(rasterAsset.kind, "texture");
    assert.equal(rasterAsset.mime_type, "image/png");
    await page.waitForFunction(() => document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-logo-count") === "1", null, { timeout: 30000 });
    let savedRecipe;
    const recipeDeadline = Date.now() + 20000;
    while (Date.now() < recipeDeadline) {
      const { data, error } = await admin.from("designs").select("draft_recipe").eq("id", designId).single();
      if (error) throw new Error(error.message);
      savedRecipe = data.draft_recipe;
      if (savedRecipe.layers.some((layer) => layer.content?.asset_id === rasterAsset.id)) break;
      await page.waitForTimeout(250);
    }
    assert.ok(savedRecipe.layers.some((layer) => layer.content?.asset_id === rasterAsset.id),
      `the saved recipe references the stored raster asset: ${JSON.stringify(savedRecipe.layers.map((layer) => layer.content))}`);

    await page.getByTestId("design-export-open").click();
    await page.getByTestId("design-export-panel").waitFor();
    const downloadPromise = page.waitForEvent("download", { timeout: 30000 });
    await page.getByTestId("design-export-download").click();
    const download = await downloadPromise;
    assert.match(download.suggestedFilename(), /\.glb$/i);
    await download.saveAs(exportPath);
    const exported = readGlbJson(readFileSync(exportPath));
    assert.equal(exported.images?.length, 1, "the raster logo image is embedded");
    assert.equal(exported.textures?.length, 1, "the raster logo is referenced as a GLB texture");
    assert.ok(exported.materials?.some((material) => material.pbrMetallicRoughness?.baseColorTexture), "a PBR material references the exported raster texture");
    assert.ok(exported.nodes?.some((node) => Number.isInteger(node.mesh)), "the GLB retains mesh geometry alongside the raster map");

    await formatSelect.selectOption("obj");
    await page.waitForFunction(() => document.querySelector('[data-testid="model-format-select"]')?.value === "obj");
    await page.waitForFunction(() => document.querySelector('[data-testid="editor-viewport"]')?.getAttribute("data-model-size-mm") === "15.00", null, { timeout: 40000 });
    await page.getByTestId("design-export-panel").waitFor();
    const objDownloadPromise = page.waitForEvent("download", { timeout: 30000 });
    await page.getByTestId("design-export-download").click();
    const objDownload = await objDownloadPromise;
    assert.match(objDownload.suggestedFilename(), /\.obj\.zip$/i);
    await objDownload.saveAs(objExportPath);
    const archive = unzipSync(readFileSync(objExportPath));
    const mtlText = archive["design.mtl"] ? new TextDecoder().decode(archive["design.mtl"]) : undefined;
    assert.ok(mtlText?.match(/^map_Kd textures\/texture_\d+\.png$/m), "the MTL references the packaged raster map");
    const textureEntry = Object.keys(archive).find((name) => /^textures\/texture_\d+\.png$/.test(name));
    assert.ok(textureEntry, "the OBJ+MTL ZIP contains a raster image sidecar");
    assert.deepEqual([...archive[textureEntry].subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], "sidecar is a PNG file");

    return { formats: ["glb", "obj+mtl"], modelScaleMm: 15, rasterAssetPersisted: true, glbImages: exported.images.length, glbTextures: exported.textures.length, objSidecar: textureEntry, objMtlBinding: true };
  } finally {
    await page.goto("about:blank").catch(() => {});
    if (designId) {
      await admin.from("designs").delete().eq("id", designId);
    }
    const { data: testAssets } = await admin.from("design_assets").select("id, storage_path")
      .eq("owner_id", editor.userId)
      .in("original_filename", ["logo-raster.png", "e2e-raster-export.png"]);
    for (const asset of testAssets ?? []) {
      await admin.storage.from("design-uploads").remove([asset.storage_path]);
      await admin.from("design_assets").delete().eq("id", asset.id);
    }
    if (formatRowCreated) await admin.from("product_model_formats").delete().eq("product_id", product.id).eq("format", "glb");
    await admin.storage.from("product-models").remove([alternatePath]);
    rmSync(exportPath, { force: true });
    rmSync(objExportPath, { force: true });
    await restore();
  }
}
