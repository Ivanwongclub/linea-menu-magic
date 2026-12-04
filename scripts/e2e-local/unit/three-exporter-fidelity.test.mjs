import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import test from "node:test";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OBJExporter } from "three/addons/exporters/OBJExporter.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { createGlbExportScene, EXPORT_EXCLUDE_USER_DATA_KEY, inspectExportContent } from "../../../src/features/editor/lib/exportScene.ts";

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

  const guides = new THREE.Group();
  guides.name = "editor-only-guides";
  guides.userData[EXPORT_EXCLUDE_USER_DATA_KEY] = true;
  guides.add(new THREE.Mesh(new THREE.BoxGeometry(3, 3, 3), new THREE.ShaderMaterial()));
  content.add(guides);

  const report = inspectExportContent(content);
  const exportScene = createGlbExportScene(content);

  assert.equal(report.meshCount, 2, "preflight does not count meshes inside excluded editor helpers");
  assert.deepEqual(report.excludedObjects, ["editor-only-guides"]);
  assert.deepEqual(report.unsupported.map(({ code }) => code), [
    "procedural-brushing",
    "procedural-oxidation",
    "material-zones",
    "shader-gradient",
    "custom-material",
  ]);
  assert.equal(exportScene.getObjectByName("editor-only-guides"), undefined);
  assert.ok(exportScene.getObjectByName("button-body"));
  assert.equal(content.scale.x, 1, "preparing export does not mutate the live editor content");
  assert.equal(exportScene.scale.x, 0.001);
});
