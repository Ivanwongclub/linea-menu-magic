import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import test from "node:test";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OBJExporter } from "three/addons/exporters/OBJExporter.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { unzipSync } from "fflate";
import { groupFromGlbData } from "../../../src/features/editor/lib/ModelFileLoader.ts";
import { createGlbExportScene, exportDesign, EXPORT_EXCLUDE_USER_DATA_KEY, inspectExportContent } from "../../../src/features/editor/lib/exportScene.ts";

function fixtureScene() {
  const scene = new THREE.Group();
  scene.name = "saved-design";

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(20, 3, 20),
    new THREE.MeshStandardMaterial({
      color: "#b87333",
      metalness: 0.82,
      roughness: 0.34,
      transparent: true,
      opacity: 0.7,
    }),
  );
  body.name = "button-body";

  const logo = new THREE.Mesh(new THREE.SphereGeometry(2, 8, 6), new THREE.MeshStandardMaterial({ color: "#ffffff" }));
  logo.name = "logo-layer";
  logo.position.y = 2;
  scene.add(body, logo);
  scene.updateMatrixWorld(true);
  return scene;
}

function glbJson(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  assert.equal(view.getUint32(0, true), 0x46546c67, "GLB header has the glTF magic");
  assert.equal(view.getUint32(4, true), 2, "GLB uses version 2");
  const jsonLength = view.getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(new Uint8Array(arrayBuffer, 20, jsonLength)).replace(/\0+$/, "").trim());
}

function installFileReader() {
  const original = globalThis.FileReader;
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
  return () => {
    if (original === undefined) delete globalThis.FileReader;
    else globalThis.FileReader = original;
  };
}

test("installed Three.js STL exporter writes triangles without object/material fields", () => {
  const output = new STLExporter().parse(fixtureScene(), { binary: true });
  const bytes = Buffer.from(new Uint8Array(output.buffer, output.byteOffset, output.byteLength));
  const triangleCount = bytes.readUInt32LE(80);

  assert.equal(THREE.REVISION, "162");
  assert.ok(triangleCount > 0);
  assert.equal(bytes.byteLength, 84 + triangleCount * 50, "binary STL consists of its header and fixed-size facet records");
  // The STL facet record has no object name, material, colour, texture, or
  // layer fields. Three.js STLExporter also traverses meshes into one stream.
  assert.equal(bytes.byteLength, 4684);
  assert.equal(triangleCount, 92);
});

test("installed Three.js OBJ exporter writes object names but no MTL reference or material assignment", () => {
  const output = new OBJExporter().parse(fixtureScene());
  assert.match(output, /^o button-body$/m);
  assert.match(output, /^o logo-layer$/m);
  assert.doesNotMatch(output, /^usemtl\s/m);
  assert.doesNotMatch(output, /^mtllib\s/m);
  assert.doesNotMatch(output, /^newmtl\s/m);
});

test("installed Three.js GLB exporter preserves standard PBR material values and object nodes", async () => {
  const restoreFileReader = installFileReader();
  try {
    const bytes = await new GLTFExporter().parseAsync(fixtureScene(), { binary: true, onlyVisible: true });
    const json = glbJson(bytes);
    const names = (json.nodes ?? []).map((node) => node.name);
    const material = json.materials?.[0];
    const pbr = material?.pbrMetallicRoughness;
    const bodyNode = json.nodes.find((node) => node.name === "button-body");
    const bodyPositionAccessor = json.accessors[json.meshes[bodyNode.mesh].primitives[0].attributes.POSITION];

    assert.ok(names.includes("button-body"));
    assert.ok(names.includes("logo-layer"));
    assert.equal(bodyPositionAccessor.max[0] - bodyPositionAccessor.min[0], 20, "the exporter does not convert editor millimetres to glTF metres");
    assert.equal(bodyPositionAccessor.max[1] - bodyPositionAccessor.min[1], 3);
    assert.equal(material?.alphaMode, "BLEND");
    assert.ok(Math.abs(pbr.metallicFactor - 0.82) < 1e-6);
    assert.ok(Math.abs(pbr.roughnessFactor - 0.34) < 1e-6);
    assert.ok(Math.abs(pbr.baseColorFactor[3] - 0.7) < 1e-6);
    assert.ok(Math.abs(pbr.baseColorFactor[0] - 0.4793201831) < 1e-6, "base colour is encoded in glTF linear RGB");
  } finally {
    restoreFileReader();
  }
});

test("GLB millimetre scene converts once to metres and reloads at the original physical size", async () => {
  const restoreFileReader = installFileReader();
  const originalProgressEvent = globalThis.ProgressEvent;
  globalThis.ProgressEvent ??= class {
    constructor(type, init = {}) { this.type = type; Object.assign(this, init); }
  };

  try {
    const content = new THREE.Group();
    content.name = "design-content";
    content.add(fixtureScene());
    const exportScene = createGlbExportScene(content);

    const bytes = await new GLTFExporter().parseAsync(exportScene, { binary: true, onlyVisible: true });
    const reloaded = await new GLTFLoader().parseAsync(bytes, "");
    reloaded.scene.updateMatrixWorld(true);
    const reloadedBody = reloaded.scene.getObjectByName("button-body");
    assert.ok(reloadedBody);
    const sizeMeters = new THREE.Box3().setFromObject(reloadedBody).getSize(new THREE.Vector3());

    assert.ok(Math.abs(sizeMeters.x * 1000 - 20) < 1e-5);
    assert.ok(Math.abs(sizeMeters.y * 1000 - 3) < 1e-5);
    assert.ok(Math.abs(sizeMeters.z * 1000 - 20) < 1e-5);
    assert.ok(reloaded.scene.getObjectByName("logo-layer"));
  } finally {
    restoreFileReader();
    if (originalProgressEvent === undefined) delete globalThis.ProgressEvent;
    else globalThis.ProgressEvent = originalProgressEvent;
  }
});

test("export content excludes editor guides and reports unsupported shader appearance", () => {
  const content = new THREE.Group();
  const bodyMaterial = new THREE.MeshPhysicalMaterial({ color: "#b87333" });
  bodyMaterial.userData.shaderPatch = { brush: "radial", twoTone: true, zones: [{}], gradient: { colour: "#ffffff" } };
  const body = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 2), bodyMaterial);
  body.name = "button-body";
  content.add(body);

  const customMaterial = new THREE.ShaderMaterial();
  customMaterial.name = "stencil-cutout";
  const cutout = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), customMaterial);
  cutout.name = "engraved-layer-cutout";
  content.add(cutout);

  const stencilHelper = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ colorWrite: false }));
  stencilHelper.name = "stencil-writing-helper";
  content.add(stencilHelper);

  const guides = new THREE.Group();
  guides.name = "editor-only-guides";
  guides.userData[EXPORT_EXCLUDE_USER_DATA_KEY] = true;
  guides.add(new THREE.Mesh(new THREE.BoxGeometry(3, 3, 3), new THREE.ShaderMaterial()));
  content.add(guides);

  const report = inspectExportContent(content);
  const exportScene = createGlbExportScene(content);

  assert.equal(report.meshCount, 2, "preflight does not count meshes inside excluded editor helpers");
  assert.deepEqual(report.excludedObjects, ["stencil-writing-helper", "editor-only-guides"]);
  assert.deepEqual(report.unsupported.map(({ code }) => code), [
    "procedural-brushing",
    "procedural-oxidation",
    "material-zones",
    "shader-gradient",
    "custom-material",
  ]);
  assert.equal(exportScene.getObjectByName("editor-only-guides"), undefined);
  assert.equal(exportScene.getObjectByName("stencil-writing-helper"), undefined);
  assert.ok(exportScene.getObjectByName("button-body"));
  assert.equal(content.scale.x, 1, "preparing export does not mutate the live editor content");
  assert.equal(exportScene.scale.x, 0.001);
});

test("Editor OBJ export downloads an OBJ+MTL package with named material assignments", async () => {
  const scene = fixtureScene();
  const result = await exportDesign(scene, "obj", "Shank Button.obj");
  const entries = unzipSync(new Uint8Array(await result.blob.arrayBuffer()));
  const obj = new TextDecoder().decode(entries["design.obj"]);
  const mtl = new TextDecoder().decode(entries["design.mtl"]);

  assert.equal(result.filename, "Shank_Button.obj.zip");
  assert.match(obj, /^mtllib design\.mtl$/m);
  assert.match(obj, /^o button-body$/m);
  assert.match(obj, /^usemtl button-body_.*$/m);
  assert.match(obj, /^o logo-layer$/m);
  assert.match(mtl, /^newmtl button-body_.*$/m);
  assert.match(mtl, /^Kd /m);
  assert.match(mtl, /^d 0\.7$/m);
  assert.ok(result.warnings.some((warning) => warning.includes("metalness, roughness")));
});

test("OBJ export packages raster material maps as MTL diffuse sidecars", async () => {
  const texture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
  texture.needsUpdate = true;
  const scene = new THREE.Group();
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshStandardMaterial({ map: texture })));
  const originalDocument = globalThis.document;
  const png = new Uint8Array([137, 80, 78, 71]);
  globalThis.document = {
    createElement: () => ({
      set width(_value) {},
      set height(_value) {},
      getContext: () => ({ drawImage() {} }),
      toBlob: (callback) => callback(new Blob([png], { type: "image/png" })),
    }),
  };
  try {
    const result = await exportDesign(scene, "obj", "raster-logo");
    const entries = unzipSync(new Uint8Array(await result.blob.arrayBuffer()));
    const mtl = new TextDecoder().decode(entries["design.mtl"]);
    assert.deepEqual([...entries["textures/texture_1.png"]], [...png]);
    assert.match(mtl, /^map_Kd textures\/texture_1\.png$/m);
    assert.ok(!result.warnings.some((warning) => warning.includes("textures were omitted")));
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
    texture.dispose();
  }
});

test("OBJ export warns when a raster material map cannot be encoded", async () => {
  const texture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
  texture.needsUpdate = true;
  const scene = new THREE.Group();
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshStandardMaterial({ map: texture })));
  const result = await exportDesign(scene, "obj", "raster-logo");
  assert.ok(result.warnings.some((warning) => warning.includes("textures could not be read as PNG")));
  texture.dispose();
});

test("all Editor formats retain non-empty extruded text and vector artwork geometry", async () => {
  const scene = new THREE.Group();
  const glyphShape = new THREE.Shape();
  glyphShape.moveTo(0, 0);
  glyphShape.lineTo(2, 0);
  glyphShape.lineTo(2, 4);
  glyphShape.lineTo(0, 4);
  glyphShape.closePath();
  const glyph = new THREE.Mesh(
    new THREE.ExtrudeGeometry(glyphShape, { depth: 0.25, bevelEnabled: false }),
    new THREE.MeshStandardMaterial({ color: "#b87333" }),
  );
  glyph.name = "text-glyph-0";
  const logoShape = new THREE.Shape();
  logoShape.moveTo(0, 0);
  logoShape.lineTo(5, 0);
  logoShape.lineTo(5, 3);
  logoShape.lineTo(0, 3);
  logoShape.closePath();
  const logo = new THREE.Mesh(new THREE.ShapeGeometry(logoShape), new THREE.MeshStandardMaterial({ color: "#ffffff" }));
  logo.name = "vector-logo";
  logo.position.x = 3;
  scene.add(glyph, logo);
  scene.updateMatrixWorld(true);

  const objResult = await exportDesign(scene, "obj", "artwork");
  const objEntries = unzipSync(new Uint8Array(await objResult.blob.arrayBuffer()));
  const obj = new TextDecoder().decode(objEntries["design.obj"]);
  assert.match(obj, /^o text-glyph-0$/m);
  assert.match(obj, /^o vector-logo$/m);
  assert.ok((obj.match(/^f /gm) ?? []).length > 0, "OBJ includes artwork faces");

  const restoreFileReader = installFileReader();
  const originalProgressEvent = globalThis.ProgressEvent;
  globalThis.ProgressEvent ??= class {
    constructor(type, init = {}) { this.type = type; Object.assign(this, init); }
  };
  try {
    const glbResult = await exportDesign(scene, "glb", "artwork");
    const glb = new Uint8Array(await glbResult.blob.arrayBuffer());
    const json = glbJson(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength));
    const glbNames = (json.nodes ?? []).map((node) => node.name);
    assert.ok(glbNames.includes("text-glyph-0"));
    assert.ok(glbNames.includes("vector-logo"));

    const stlResult = await exportDesign(scene, "stl", "artwork");
    const stl = new Uint8Array(await stlResult.blob.arrayBuffer());
    const facets = new DataView(stl.buffer, stl.byteOffset, stl.byteLength).getUint32(80, true);
    assert.ok(facets > 0, "STL includes geometry triangles");
    assert.equal(stl.byteLength, 84 + facets * 50, "STL is a complete binary triangle stream");
  } finally {
    restoreFileReader();
    if (originalProgressEvent === undefined) delete globalThis.ProgressEvent;
    else globalThis.ProgressEvent = originalProgressEvent;
  }
});

test("OBJ export preserves outward face winding for mirrored meshes", async () => {
  const scene = new THREE.Group();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: "#ffffff" }));
  mesh.name = "mirrored";
  mesh.scale.x = -1;
  scene.add(mesh);
  scene.updateMatrixWorld(true);
  const result = await exportDesign(scene, "obj", "mirror");
  const entries = unzipSync(new Uint8Array(await result.blob.arrayBuffer()));
  const obj = new TextDecoder().decode(entries["design.obj"]);
  const vertices = [...obj.matchAll(/^v ([^\n]+)$/gm)].map((match) => match[1].split(" ").map(Number));
  const normal = obj.match(/^vn ([^\n]+)$/m)[1].split(" ").map(Number);
  const face = obj.match(/^f (\d+)\/\d+\/\d+ (\d+)\/\d+\/\d+ (\d+)\/\d+\/\d+$/m);
  const indices = face.slice(1).map((n) => Number(n) - 1);
  const [a,b,c]=indices.map((index)=>vertices[index]);
  const ab=[b[0]-a[0],b[1]-a[1],b[2]-a[2]], ac=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
  const faceNormal=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]];
  assert.ok(face && faceNormal.reduce((sum,value,index)=>sum+value*normal[index],0)>0);
});

test("Editor STL export is binary geometry-only and keeps millimetre coordinates", async () => {
  const scene = fixtureScene();
  const result = await exportDesign(scene, "stl", "button");
  const bytes = new Uint8Array(await result.blob.arrayBuffer());
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const facets = view.getUint32(80, true);
  const xs = [];
  for (let facet = 0; facet < facets; facet++) {
    const base = 84 + facet * 50 + 12;
    for (let vertex = 0; vertex < 3; vertex++) xs.push(view.getFloat32(base + vertex * 12, true));
  }

  assert.equal(result.filename, "button.stl");
  assert.equal(bytes.byteLength, 84 + facets * 50);
  assert.ok(facets > 0);
  assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 20) < 1e-5, "STL coordinates remain in millimetres");
  assert.ok(result.warnings.some((warning) => warning.includes("geometry only")));
  assert.deepEqual(scene.getObjectByName("button-body").scale.toArray(), [1, 1, 1], "export does not mutate source meshes");
});

test("Editor GLB export applies metre conversion and excludes hidden editor helpers", async () => {
  const restoreFileReader = installFileReader();
  try {
    const scene = fixtureScene();
    const hidden = new THREE.Mesh(new THREE.BoxGeometry(100, 100, 100), new THREE.MeshStandardMaterial());
    hidden.name = "hidden-part";
    hidden.visible = false;
    scene.add(hidden);
    const result = await exportDesign(scene, "glb", "button.glb");
    const bytes = await result.blob.arrayBuffer();
    const json = glbJson(bytes);
    const names = json.nodes.map((node) => node.name);
    const loaded = await new GLTFLoader().parseAsync(bytes, "");
    loaded.scene.updateMatrixWorld(true);
    const size = new THREE.Box3().setFromObject(loaded.scene.getObjectByName("button-body")).getSize(new THREE.Vector3());

    assert.equal(result.filename, "button.glb");
    assert.ok(Math.abs(size.x - 0.02) < 1e-6, "20 mm design geometry reloads as 0.02 m");
    assert.ok(!names.includes("hidden-part"));
    const editorModel = await groupFromGlbData(bytes);
    editorModel.scale.setScalar(1000); // EditorModel's local GLB scale factor.
    const editorSize = new THREE.Box3().setFromObject(editorModel).getSize(new THREE.Vector3());
    assert.ok(Math.abs(editorSize.x - 20) < 1e-4, "the Editor import converts GLB metres back to millimetres");
  } finally {
    restoreFileReader();
  }
});
