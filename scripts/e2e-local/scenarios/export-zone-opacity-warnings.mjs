// Actual Editor export panel/download disclosures for shader-zone opacity.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { openEditorFor, stageAppearance } from "../lib/appearance.mjs";

const OUT = process.env.EXPORT_OPACITY_OUT || "/tmp/wincyc-export-opacity-ui";
const OBJ = `mtllib zone.mtl
v -7 -7 -7
v 7 -7 -7
v 7 7 -7
v -7 7 -7
v -7 -7 7
v 7 -7 7
v 7 7 7
v -7 7 7
o Body
usemtl Metal
f 1 4 3 2
f 5 6 7 8
f 1 2 6 5
f 2 3 7 6
f 3 4 8 7
f 4 1 5 8
`;
const MTL = "newmtl Metal\nKd 0.7 0.5 0.2\nNs 25\n";
const ASCII_STL = `solid Body
facet normal 0 0 1
outer loop
vertex -7 -7 0
vertex 7 -7 0
vertex 0 7 0
endloop
endfacet
endsolid Body
`;

async function makeGlb() {
  const scene = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.014), new THREE.MeshStandardMaterial({ color: "#C7A66A" }));
  mesh.name = "Body";
  scene.add(mesh);
  const oldReader = globalThis.FileReader;
  const oldProgress = globalThis.ProgressEvent;
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) { blob.arrayBuffer().then(value => { this.result = value; this.onload?.({ target: this }); this.onloadend?.({ target: this }); }).catch(error => this.onerror?.(error)); }
    readAsDataURL(blob) { blob.arrayBuffer().then(value => { this.result = `data:${blob.type};base64,${Buffer.from(value).toString("base64")}`; this.onload?.({ target: this }); this.onloadend?.({ target: this }); }).catch(error => this.onerror?.(error)); }
  };
  globalThis.ProgressEvent ??= class { constructor(type, init = {}) { this.type = type; Object.assign(this, init); } };
  try {
    const output = await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: true });
    return Buffer.from(output);
  } finally {
    if (oldReader === undefined) delete globalThis.FileReader; else globalThis.FileReader = oldReader;
    if (oldProgress === undefined) delete globalThis.ProgressEvent; else globalThis.ProgressEvent = oldProgress;
    mesh.geometry.dispose(); mesh.material.dispose();
  }
}

async function makeStl() {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(14, 14, 14), new THREE.MeshStandardMaterial());
  const output = new STLExporter().parse(mesh, { binary: true });
  mesh.geometry.dispose(); mesh.material.dispose();
  return Buffer.from(new Uint8Array(output.buffer, output.byteOffset, output.byteLength));
}

const file = (name, text, mimeType = "text/plain") => ({ name, mimeType, buffer: Buffer.from(text) });

export default async function ({ page, admin, editor, base, h }) {
  await mkdir(OUT, { recursive: true });
  const { product, restore } = await stageAppearance(admin, "sample-metal-pendants-brand-badges", "e2e-export-opacity-warnings.obj", { model: "dome" });
  let designId;
  try {
    await admin.from("designs").delete().eq("product_id", product.id).eq("owner_id", editor.userId);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await h.login(editor);
    designId = await openEditorFor(page, base, product);
    const input = page.getByTestId("view-open-model-input");
    const loadLocal = async (files, name) => {
      await input.setInputFiles(files);
      await page.getByText(new RegExp(`Local file ${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i")).waitFor({ timeout: 20000 });
      await page.getByTestId("editor-viewport").locator("canvas").first().waitFor({ timeout: 20000 });
    };

    const loadOpacityZone = async () => {
      // Local-model mode snapshots the catalogue design and starts a clean
      // temporary recipe on every import. Reapply the same edit per format.
      await page.getByTestId("add-zone").click();
      await page.getByTestId("zone-draft-reset-colour").click();
      await page.getByTestId("zone-draft-confirm").click();
      const zone = page.getByTestId("zone-properties");
      await zone.waitFor({ timeout: 10000 });
      await zone.getByTestId("scoped-opacity-input").fill("35");
      await zone.getByTestId("scoped-opacity-input").press("Tab");
    };

    await loadLocal([file("zone.obj", OBJ, "model/obj"), file("zone.mtl", MTL)], "zone.obj");
    await loadOpacityZone();

    const verify = async ({ format, label, warnings, downloadName }) => {
      const opener = page.getByTestId("design-export-open");
      await opener.waitFor({ timeout: 15000 });
      assert.match(await opener.innerText(), new RegExp(format, "i"), `${format} export is selected for the loaded file`);
      await opener.click();
      const panel = page.getByTestId("design-export-panel");
      await panel.waitFor();
      for (const warning of warnings) await panel.getByText(warning, { exact: false }).waitFor({ timeout: 10000 });
      await page.screenshot({ path: `${OUT}/${format.toLowerCase()}-opacity-export-warning.png`, fullPage: true });
      const downloadPromise = page.waitForEvent("download", { timeout: 20000 });
      await page.getByTestId("design-export-download").click();
      const download = await downloadPromise;
      assert.match(download.suggestedFilename(), downloadName, `${format} download uses the matching extension`);
      await panel.getByRole("button", { name: /cancel/i }).click();
      return { format, filename: download.suggestedFilename(), warningsVisible: warnings.length };
    };

    const obj = await verify({ format: "OBJ", label: "", warnings: ["An OBJ+MTL approximation", "Shader-based material zones are not baked"], downloadName: /\.obj\.zip$/i });
    await loadLocal([{ name: "zone.stl", mimeType: "model/stl", buffer: Buffer.from(ASCII_STL) }], "zone.stl");
    await loadOpacityZone();
    const stl = await verify({ format: "STL", warnings: ["STL contains geometry only"], downloadName: /\.stl$/i });
    await loadLocal([{ name: "zone.glb", mimeType: "model/gltf-binary", buffer: await makeGlb() }], "zone.glb");
    await loadOpacityZone();
    const glb = await verify({ format: "GLB", warnings: ["Standard PBR material values", "Shader-based material zones are not baked"], downloadName: /\.glb$/i });

    return { obj, stl, glb, designZoneOpacity: 0.35, actualEditorDownloads: true };
  } finally {
    await admin.from("designs").delete().eq("product_id", product.id).eq("owner_id", editor.userId);
    await restore();
  }
}
