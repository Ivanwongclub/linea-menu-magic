// E04: verify an authenticated raster design asset survives actual Editor GLB export.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { unzipSync } from "fflate";
import sharp from "sharp";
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

function readGlbBufferView(bytes, glb, bufferViewIndex) {
  const jsonLength = bytes.readUInt32LE(12);
  const binaryHeader = 20 + jsonLength;
  assert.equal(bytes.readUInt32LE(binaryHeader + 4), 0x004e4942, "GLB contains a BIN chunk");
  const binaryStart = binaryHeader + 8;
  const bufferView = glb.bufferViews[bufferViewIndex];
  const start = binaryStart + (bufferView.byteOffset ?? 0);
  return bytes.subarray(start, start + bufferView.byteLength);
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
  let glbRoundTripEvidence;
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
    const savedRasterLayer = savedRecipe.layers.find((layer) => layer.content?.asset_id === rasterAsset.id);
    assert.ok(savedRasterLayer?.placement?.centre_mm && savedRasterLayer.content?.width_mm > 0,
      "the saved raster layer has persisted physical placement and width");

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
    const texturedMaterial = exported.materials?.find((material) => material.pbrMetallicRoughness?.baseColorTexture);
    assert.ok(texturedMaterial, "a PBR material references the exported raster texture");
    assert.equal(texturedMaterial.alphaMode, "BLEND", "the GLB marks the raster material for alpha blending");
    const embeddedImage = exported.images.find((image) => Number.isInteger(image.bufferView));
    assert.ok(embeddedImage, "the exported raster is stored in a GLB binary buffer view");
    const embeddedPng = readGlbBufferView(readFileSync(exportPath), exported, embeddedImage.bufferView);
    const { data: embeddedPixels } = await sharp(embeddedPng).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let minAlpha = 255;
    let maxAlpha = 0;
    for (let offset = 3; offset < embeddedPixels.length; offset += 4) {
      minAlpha = Math.min(minAlpha, embeddedPixels[offset]);
      maxAlpha = Math.max(maxAlpha, embeddedPixels[offset]);
    }
    assert.equal(minAlpha, 0, "the embedded GLB texture retains transparent pixels");
    assert.equal(maxAlpha, 255, "the embedded GLB texture retains opaque pixels");
    assert.ok(exported.nodes?.some((node) => Number.isInteger(node.mesh)), "the GLB retains mesh geometry alongside the raster map");

    const roundTripPage = await page.context().newPage();
    try {
      await roundTripPage.goto(base);
      const roundTrip = await roundTripPage.evaluate(async (encodedGlb) => {
        const [{ GLTFLoader }, THREE] = await Promise.all([
          import("/node_modules/three/examples/jsm/loaders/GLTFLoader.js"),
          import("/node_modules/three/build/three.module.js"),
        ]);
        const binary = Uint8Array.from(atob(encodedGlb), (character) => character.charCodeAt(0));
        const gltf = await new GLTFLoader().parseAsync(binary.buffer, "");
        let texturedMaterial;
        let logoMesh;
        gltf.scene.traverse((object) => {
          if (!texturedMaterial && object.isMesh) {
            const candidates = Array.isArray(object.material) ? object.material : [object.material];
            texturedMaterial = candidates.find((material) => material.map?.image && material.transparent);
            if (texturedMaterial) logoMesh = object;
          }
        });
        if (!texturedMaterial) throw new Error("GLTFLoader did not restore a transparent textured material");

        const preview = new THREE.Scene();
        preview.background = new THREE.Color(0xcccccc);
        preview.add(new THREE.Mesh(new THREE.PlaneGeometry(8, 5), texturedMaterial.clone()));
        preview.add(new THREE.AmbientLight(0xffffff, 1));
        const camera = new THREE.OrthographicCamera(-4.5, 4.5, 2.8125, -2.8125, 0.1, 100);
        camera.position.set(0, 0, 20);
        camera.lookAt(0, 0, 0);
        const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, preserveDrawingBuffer: true });
        renderer.setSize(512, 320, false);
        renderer.setPixelRatio(1);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.NoToneMapping;
        renderer.setClearColor(0xcccccc, 1);
        renderer.render(preview, camera);
        const tileImage = renderer.domElement.toDataURL("image/png");

        const productPreview = new THREE.Scene();
        productPreview.background = new THREE.Color(0xcccccc);
        productPreview.add(gltf.scene);
        const modelBounds = new THREE.Box3().setFromObject(gltf.scene);
        const modelSize = modelBounds.getSize(new THREE.Vector3());
        const modelCenter = modelBounds.getCenter(new THREE.Vector3());
        const baseMeshes = [];
        const baseBounds = new THREE.Box3();
        gltf.scene.traverse((object) => {
          if (object.isMesh && object !== logoMesh) {
            baseMeshes.push(object);
            baseBounds.expandByObject(object);
          }
        });
        const normalAttribute = logoMesh.geometry.getAttribute("normal");
        const normalMatrix = new THREE.Matrix3().getNormalMatrix(logoMesh.matrixWorld);
        const logoNormal = new THREE.Vector3().fromBufferAttribute(normalAttribute, 0).applyMatrix3(normalMatrix).normalize();
        const logoCenter = new THREE.Box3().setFromObject(logoMesh).getCenter(new THREE.Vector3());
        const rayOrigin = logoCenter.clone().addScaledVector(logoNormal, Math.max(modelSize.length() * 0.05, 0.00001));
        const raycaster = new THREE.Raycaster(rayOrigin, logoNormal.clone().negate(), 0, Math.max(modelSize.length() * 0.2, 0.0001));
        const productSurfaceHit = raycaster.intersectObjects(baseMeshes, true)[0];
        const up = new THREE.Vector3(0, 1, 0).addScaledVector(logoNormal, -logoNormal.y).normalize();
        if (up.lengthSq() < 0.5) up.set(1, 0, 0).addScaledVector(logoNormal, -logoNormal.x).normalize();
        const modelExtent = modelSize.length();
        const productCamera = new THREE.PerspectiveCamera(38, 512 / 320, Math.max(modelExtent / 1000, 0.00001), Math.max(modelExtent * 20, 1));
        productCamera.up.copy(up);
        productCamera.position.copy(modelCenter).addScaledVector(logoNormal, modelExtent * 1.35);
        productCamera.lookAt(modelCenter);
        productPreview.add(new THREE.AmbientLight(0xffffff, 1.2));
        const inspectionLight = new THREE.DirectionalLight(0xffffff, 2.2);
        inspectionLight.position.copy(modelCenter).addScaledVector(logoNormal, modelExtent * 2);
        productPreview.add(inspectionLight);
        gltf.scene.updateMatrixWorld(true);
        const logoBounds = new THREE.Box3().setFromObject(logoMesh);
        const uv = logoMesh.geometry.getAttribute("uv");
        if (!uv) throw new Error("Re-imported raster mesh has no UV coordinates");
        let minU = Infinity;
        let maxU = -Infinity;
        let minV = Infinity;
        let maxV = -Infinity;
        for (let i = 0; i < uv.count; i++) {
          minU = Math.min(minU, uv.getX(i));
          maxU = Math.max(maxU, uv.getX(i));
          minV = Math.min(minV, uv.getY(i));
          maxV = Math.max(maxV, uv.getY(i));
        }
        renderer.render(productPreview, productCamera);
        const productWithLogo = renderer.domElement.toDataURL("image/png");
        logoMesh.visible = false;
        renderer.render(productPreview, productCamera);
        const productWithoutLogo = renderer.domElement.toDataURL("image/png");
        return {
          transparent: texturedMaterial.transparent,
          alphaTest: texturedMaterial.alphaTest,
          mapWidth: texturedMaterial.map.image.naturalWidth || texturedMaterial.map.image.width,
          mapHeight: texturedMaterial.map.image.naturalHeight || texturedMaterial.map.image.height,
          modelSize: modelSize.toArray(),
          baseBounds: baseBounds.min.toArray().concat(baseBounds.max.toArray()),
          logoBounds: logoBounds.min.toArray().concat(logoBounds.max.toArray()),
          logoSurfaceHitDistance: productSurfaceHit?.distance ?? null,
          logoCenter: logoCenter.toArray(),
          uvBounds: [minU, minV, maxU, maxV],
          tileImage,
          productWithLogo,
          productWithoutLogo,
        };
      }, readFileSync(exportPath).toString("base64"));
      assert.equal(roundTrip.transparent, true, "GLTFLoader restores alpha blending on the logo material");
      assert.equal(roundTrip.mapWidth, 256);
      assert.equal(roundTrip.mapHeight, 160);
      const tilePng = Buffer.from(roundTrip.tileImage.split(",")[1], "base64");
      const { data: renderedPixels, info: renderedInfo } = await sharp(tilePng).raw().toBuffer({ resolveWithObject: true });
      const renderedPixel = (x, y) => [...renderedPixels.subarray((y * renderedInfo.width + x) * renderedInfo.channels, (y * renderedInfo.width + x) * renderedInfo.channels + 3)];
      const centerPixel = renderedPixel(256, 160);
      const alphaBorderPixel = renderedPixel(40, 160);
      const backgroundPixel = renderedPixel(5, 5);
      assert.ok(centerPixel[0] > 100 && centerPixel[2] > 50, "the opaque logo area renders its embedded diffuse image");
      assert.ok(alphaBorderPixel.every((channel, index) => Math.abs(channel - backgroundPixel[index]) <= 2),
        "the transparent logo border reveals the GLB preview background after re-import");
      assert.ok(roundTrip.uvBounds[0] >= -0.001 && roundTrip.uvBounds[1] >= -0.001 && roundTrip.uvBounds[2] <= 1.001 && roundTrip.uvBounds[3] <= 1.001,
        `re-imported logo UVs remain within the source image: ${JSON.stringify(roundTrip.uvBounds)}`);
      assert.ok(roundTrip.logoSurfaceHitDistance !== null,
        `a ray from the re-imported logo centre along its front normal reaches the product surface: ${JSON.stringify(roundTrip.logoBounds)}`);
      assert.ok(roundTrip.logoSurfaceHitDistance <= Math.hypot(...roundTrip.modelSize) * 0.2,
        `the re-imported logo remains close to the product surface: ${roundTrip.logoSurfaceHitDistance}`);
      const logoCenterX = (roundTrip.logoBounds[0] + roundTrip.logoBounds[3]) / 2;
      const logoCenterY = (roundTrip.logoBounds[1] + roundTrip.logoBounds[4]) / 2;
      const logoWidth = roundTrip.logoBounds[3] - roundTrip.logoBounds[0];
      const logoHeight = roundTrip.logoBounds[4] - roundTrip.logoBounds[1];
      assert.ok(Math.abs(logoCenterX - savedRasterLayer.placement.centre_mm.x / 1000) < 0.00001,
        `GLB preserves saved logo centre X: recipe=${savedRasterLayer.placement.centre_mm.x}mm GLB=${logoCenterX}m`);
      assert.ok(Math.abs(logoCenterY - savedRasterLayer.placement.centre_mm.y / 1000) < 0.00001,
        `GLB preserves saved logo centre Y: recipe=${savedRasterLayer.placement.centre_mm.y}mm GLB=${logoCenterY}m`);
      assert.ok(Math.abs(logoWidth - savedRasterLayer.content.width_mm / 1000) < 0.00001,
        `GLB preserves logo width: recipe=${savedRasterLayer.content.width_mm}mm GLB=${logoWidth}m`);
      assert.ok(Math.abs(logoHeight - (savedRasterLayer.content.width_mm * 160 / 256) / 1000) < 0.00001,
        `GLB preserves raster aspect ratio: recipe width=${savedRasterLayer.content.width_mm}mm GLB height=${logoHeight}m`);
      const productWithLogo = Buffer.from(roundTrip.productWithLogo.split(",")[1], "base64");
      const productWithoutLogo = Buffer.from(roundTrip.productWithoutLogo.split(",")[1], "base64");
      const [withPixels, withoutPixels] = await Promise.all([
        sharp(productWithLogo).raw().toBuffer({ resolveWithObject: true }),
        sharp(productWithoutLogo).raw().toBuffer({ resolveWithObject: true }),
      ]);
      let productChangedPixels = 0;
      let maxLogoDelta = 0;
      let changedBounds = { minX: 512, minY: 320, maxX: -1, maxY: -1 };
      for (let pixel = 0; pixel < withPixels.data.length; pixel += withPixels.info.channels) {
        const deltas = [0, 1, 2].map((channel) => Math.abs(withPixels.data[pixel + channel] - withoutPixels.data[pixel + channel]));
        const maxDelta = Math.max(...deltas);
        if (maxDelta <= 2) continue;
        const index = pixel / withPixels.info.channels;
        const x = index % 512;
        const y = Math.floor(index / 512);
        productChangedPixels++;
        maxLogoDelta = Math.max(maxLogoDelta, maxDelta);
        changedBounds.minX = Math.min(changedBounds.minX, x);
        changedBounds.minY = Math.min(changedBounds.minY, y);
        changedBounds.maxX = Math.max(changedBounds.maxX, x);
        changedBounds.maxY = Math.max(changedBounds.maxY, y);
      }
      assert.ok(productChangedPixels > 10, "the raster logo changes visible pixels on the re-imported product geometry");
      if (process.env.E2E_VISUAL_EVIDENCE_DIR) {
        mkdirSync(process.env.E2E_VISUAL_EVIDENCE_DIR, { recursive: true });
        writeFileSync(join(process.env.E2E_VISUAL_EVIDENCE_DIR, "glb-roundtrip-alpha.png"), tilePng);
        writeFileSync(join(process.env.E2E_VISUAL_EVIDENCE_DIR, "glb-product-roundtrip-with-logo.png"), productWithLogo);
        writeFileSync(join(process.env.E2E_VISUAL_EVIDENCE_DIR, "glb-product-roundtrip-without-logo.png"), productWithoutLogo);
      }
      roundTrip.productChangedPixels = productChangedPixels;
      roundTrip.maxLogoDelta = maxLogoDelta;
      roundTrip.changedBounds = changedBounds;
      glbRoundTripEvidence = roundTrip;
    } finally {
      await roundTripPage.close();
    }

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
    assert.ok(mtlText?.match(/^map_d textures\/opacity_\d+\.png$/m), "the MTL references the separate alpha sidecar");
    const textureEntry = Object.keys(archive).find((name) => /^textures\/texture_\d+\.png$/.test(name));
    assert.ok(textureEntry, "the OBJ+MTL ZIP contains a raster image sidecar");
    assert.deepEqual([...archive[textureEntry].subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], "sidecar is a PNG file");
    const opacityEntry = Object.keys(archive).find((name) => /^textures\/opacity_\d+\.png$/.test(name));
    assert.ok(opacityEntry, "the OBJ+MTL ZIP contains a grayscale opacity sidecar");
    assert.deepEqual([...archive[opacityEntry].subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], "opacity sidecar is a PNG file");

    return { formats: ["glb", "obj+mtl"], modelScaleMm: 15, rasterAssetPersisted: true, glbImages: exported.images.length, glbTextures: exported.textures.length, glbAlphaMode: texturedMaterial.alphaMode, glbTextureAlpha: [minAlpha, maxAlpha], glbReimportTransparent: true, glbLogoUvBounds: glbRoundTripEvidence.uvBounds, glbLogoWorldBounds: glbRoundTripEvidence.logoBounds, glbLogoSurfaceClearanceMm: glbRoundTripEvidence.logoSurfaceHitDistance * 1000, glbProductSizeM: glbRoundTripEvidence.modelSize, glbProductChangedPixels: glbRoundTripEvidence.productChangedPixels, glbProductMaxLogoDelta: glbRoundTripEvidence.maxLogoDelta, glbProductChangedPixelBounds: glbRoundTripEvidence.changedBounds, objSidecar: textureEntry, objOpacitySidecar: opacityEntry, objMtlBinding: true };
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
