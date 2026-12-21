import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MTLLoader } from "three/addons/loaders/MTLLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import sharp from "sharp";
import { OBJExporter } from "three/addons/exporters/OBJExporter.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { unzipSync } from "fflate";
import { parseObjFileRawBounds, parseStoredModelRawBounds } from "../../../src/features/admin/lib/objBounds.ts";
import { groupFromGlbData } from "../../../src/features/editor/lib/ModelFileLoader.ts";
import { detectModelParts } from "../../../src/features/editor/lib/modelParts.ts";
import { createGlbExportScene, createSelectedExportScene, exportDesign, exportViewportImage, EXPORT_EXCLUDE_USER_DATA_KEY, EXPORT_PART_ID_USER_DATA_KEY, inspectExportContent, resolveDesignExportSelection } from "../../../src/features/editor/lib/exportScene.ts";
import { layoutExportChoices, prepareExport } from "../../../src/features/editor/lib/exportScope.ts";
import { applyModelOpacity, colourMaterial } from "../../../src/features/editor/lib/finishMaterial.ts";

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

test("viewport image export encodes requested format, dimensions and safe filename", async () => {
  for (const [format, mime, extension] of [["png", "image/png", ".png"], ["jpeg", "image/jpeg", ".jpg"]]) {
    let actualMime;
    let actualQuality;
    const canvas = {
      width: 640,
      height: 360,
      toBlob(callback, requestedMime, quality) {
        actualMime = requestedMime;
        actualQuality = quality;
        callback(new Blob(["encoded-preview"], { type: requestedMime }));
      },
    };
    const result = await exportViewportImage(canvas, "button model.obj", format);
    assert.equal(actualMime, mime);
    assert.equal(actualQuality, format === "jpeg" ? 0.92 : undefined);
    assert.equal(result.blob.type, mime);
    assert.equal(result.width, 640);
    assert.equal(result.height, 360);
    assert.equal(result.filename, `button_model-3d-preview${extension}`);
  }
});

test("viewport image export rejects an unavailable canvas or empty encoder result", async () => {
  await assert.rejects(exportViewportImage({ width: 0, height: 360 }, "button", "png"), /not ready/);
  await assert.rejects(exportViewportImage({ width: 640, height: 360, toBlob: callback => callback(null) }, "button", "png"), /could not be created/);
  await assert.rejects(exportViewportImage({ width: 640, height: 360, toBlob: callback => callback(new Blob([], { type: "image/jpeg" })) }, "button", "png"), /requested preview image format/);
  await assert.rejects(exportViewportImage({ width: 640, height: 360, toBlob: () => { throw new DOMException("tainted", "SecurityError"); } }, "button", "png"), /cannot be exported/);
});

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

function worldSize(object) {
  object.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3()).toArray();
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

test("OBJ+MTL export reloads through independent OBJ/MTL parsers with object geometry and assignments", async () => {
  const source = fixtureScene();
  const output = await exportDesign(source, "obj", "roundtrip");
  const entries = unzipSync(new Uint8Array(await output.blob.arrayBuffer()));
  const objText = new TextDecoder().decode(entries["design.obj"]);
  const mtlText = new TextDecoder().decode(entries["design.mtl"]);
  const materials = new MTLLoader().parse(mtlText, "");
  materials.preload();
  const reloaded = new OBJLoader().setMaterials(materials).parse(objText);
  reloaded.updateMatrixWorld(true);

  assert.ok(reloaded.getObjectByName("button-body"));
  assert.ok(reloaded.getObjectByName("logo-layer"));
  assert.deepEqual(worldSize(reloaded), worldSize(source), "OBJ coordinates preserve the Editor millimetre bounds");
  const importedMeshes = [];
  reloaded.traverse(object => { if (object.isMesh) importedMeshes.push(object); });
  assert.equal(importedMeshes.length, 2);
  assert.ok(importedMeshes.every(mesh => mesh.material), "MTL assignments resolve on each imported object");
  assert.ok(mtlText.includes("newmtl button-body_"));
  assert.ok(mtlText.includes("newmtl logo-layer_"));
});

test("STL export reloads geometry bounds but intentionally has no object or material identity", async () => {
  const source = fixtureScene();
  const output = await exportDesign(source, "stl", "roundtrip");
  const bytes = new Uint8Array(await output.blob.arrayBuffer());
  const exactBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const geometry = new STLLoader().parse(exactBuffer);
  geometry.computeBoundingBox();
  const reloaded = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());

  assert.deepEqual(worldSize(reloaded), worldSize(source), "STL coordinates preserve the Editor millimetre bounds");
  assert.ok(geometry.getAttribute("position").count > 0);
  assert.equal(reloaded.name, "", "STL has no object-name field");
  assert.ok(output.warnings.some(warning => warning.includes("geometry only")));
  geometry.dispose();
  reloaded.material.dispose();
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

test("ephemeral GLB import coalesces sibling primitives while preserving selectable material regions", async () => {
  const restoreFileReader = installFileReader();
  const previousProgressEvent = globalThis.ProgressEvent;
  globalThis.ProgressEvent ??= class { constructor(type, init = {}) { this.type = type; Object.assign(this, init); } };
  const sourceGeometry = new THREE.BufferGeometry();
  sourceGeometry.setAttribute("position", new THREE.Float32BufferAttribute([
    -1, -1, 0, 1, -1, 0, 0, 1, 0,
    -1, -1, 1, 1, -1, 1, 0, 1, 1,
  ], 3));
  sourceGeometry.setAttribute("normal", new THREE.Float32BufferAttribute(Array(18).fill(0).map((_, i) => i % 3 === 2 ? 1 : 0), 3));
  sourceGeometry.setAttribute("uv", new THREE.Float32BufferAttribute([0,0, 1,0, .5,1, 0,0, 1,0, .5,1], 2));
  sourceGeometry.addGroup(0, 3, 0);
  sourceGeometry.addGroup(3, 3, 1);
  const sourceMaterials = [
    new THREE.MeshStandardMaterial({ name: "Brass", color: "#b58942", metalness: 1, roughness: 0.35 }),
    new THREE.MeshStandardMaterial({ name: "Enamel", color: "#f2eee6", metalness: 0, roughness: 0.3 }),
  ];
  try {
    const part = new THREE.Mesh(sourceGeometry, sourceMaterials);
    part.name = "Sample part";
    const bytes = await new GLTFExporter().parseAsync(part, { binary: true, onlyVisible: true });
    const file = new File([bytes], "sample.glb");
    const bounds = { min: [-1, -1, 0], max: [1, 1, 1], face_axis: 2, primary_raw: 2 };
    assert.deepEqual(await parseObjFileRawBounds(file), bounds);
    assert.deepEqual(await parseStoredModelRawBounds("models/sample.glb", file), bounds);
    const original = await groupFromGlbData(bytes);
    const preview = await groupFromGlbData(bytes, { coalescePrimitiveMeshes: true });
    const selectableRegions = detectModelParts(preview.children, "materials");

    assert.equal(original.children.length, 2, "default GLB import keeps its existing primitive topology");
    assert.equal(preview.children.length, 1, "ephemeral preview combines primitives from the same glTF mesh node");
    assert.equal(preview.children[0].geometry.getAttribute("position").count, 6);
    assert.equal(preview.children[0].geometry.groups.length, 2, "combined geometry retains the material draw ranges");
    assert.deepEqual(selectableRegions.map(region => region.mesh.material.name), ["Brass", "Enamel"]);
    assert.deepEqual(selectableRegions.map(region => region.sourceFaces.length), [1, 1]);
    assert.equal(selectableRegions.reduce((sum, region) => sum + region.sourceFaces.length, 0), 2);
  } finally {
    restoreFileReader();
    if (previousProgressEvent === undefined) delete globalThis.ProgressEvent;
    else globalThis.ProgressEvent = previousProgressEvent;
    sourceGeometry.dispose();
    sourceMaterials.forEach(material => material.dispose());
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

test("selected export keeps only selected part meshes and artwork layers", () => {
  const scene = fixtureScene();
  const body = scene.getObjectByName("button-body");
  body.userData[EXPORT_PART_ID_USER_DATA_KEY] = 7;
  const unselectedPart = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshStandardMaterial());
  unselectedPart.name = "other-part";
  unselectedPart.userData[EXPORT_PART_ID_USER_DATA_KEY] = 8;
  scene.add(unselectedPart);
  const artworkContainer = new THREE.Group();
  artworkContainer.userData.layerId = "logo-layer-id";
  const artwork = scene.getObjectByName("logo-layer");
  scene.remove(artwork);
  artworkContainer.add(artwork);
  scene.add(artworkContainer);

  const selected = createSelectedExportScene(scene, [
    { kind: "part", id: "7" },
    { kind: "layer", id: "logo-layer-id" },
  ], true);
  assert.ok(selected.getObjectByName("button-body"));
  assert.ok(selected.getObjectByName("logo-layer"));
  assert.equal(selected.getObjectByName("other-part"), undefined);
  assert.equal(selected.scale.x, 0.001, "selected GLB scene keeps millimetre-to-metre conversion");
  assert.equal(scene.getObjectByName("other-part")?.visible, true, "selection export does not mutate the editor scene");
});

test("selected export scene rejects unresolved zones and groups instead of silently exporting a different scope", () => {
  const scene = fixtureScene();
  scene.getObjectByName("button-body").userData[EXPORT_PART_ID_USER_DATA_KEY] = 7;
  assert.throws(() => createSelectedExportScene(scene, [{ kind: "zone", id: "zone-a", zoneIndex: 0 }]), /no current face map/);
});

test("face-based zone selection resolves only as a standalone export scope", () => {
  const zones = new Map([["zone-a", 0], ["zone-b", 1]]);
  const supported = resolveDesignExportSelection(
    [{ kind: "zone", id: "zone-b" }], [], new Set(["7"]), new Set(), zones,
  );
  assert.deepEqual(supported, { selection: [{ kind: "zone", id: "zone-b", zoneIndex: 1 }], unsupported: false });
  assert.deepEqual(resolveDesignExportSelection(
    [{ kind: "zone", id: "zone-a" }, { kind: "part", id: "7" }], [], new Set(["7"]), new Set(), zones,
  ), { selection: [], unsupported: true }, "zone geometry cannot be mixed with another selected scope");
  assert.deepEqual(resolveDesignExportSelection(
    [{ kind: "zone", id: "zone-a" }], [], new Set(["7"]), new Set(), new Map(),
  ), { selection: [], unsupported: true }, "unavailable zones fail closed");
  assert.deepEqual(resolveDesignExportSelection(
    [{ kind: "zone", id: "zone-a" }], [], new Set(["7"]), new Set(), new Map([["zone-a", -1]]),
  ), { selection: [], unsupported: true }, "invalid face slots fail closed");
});

test("zone export extracts only currently mapped faces without mutating the live model", () => {
  const scene = fixtureScene();
  const body = scene.getObjectByName("button-body");
  body.userData[EXPORT_PART_ID_USER_DATA_KEY] = 7;
  body.geometry = body.geometry.toNonIndexed();
  const faceCount = body.geometry.getAttribute("position").count / 3;
  const selectedFaces = Math.floor(faceCount / 3);
  const slots = new Float32Array(faceCount * 3);
  for (let face = 0; face < faceCount; face++) {
    const slot = face < selectedFaces ? 1 : 0;
    slots.fill(slot, face * 3, face * 3 + 3);
  }
  body.geometry.setAttribute("zoneIndex", new THREE.BufferAttribute(slots, 1));
  const sourceGeometry = body.geometry;
  const logo = scene.getObjectByName("logo-layer");
  const sourceZone = resolveDesignExportSelection(
    [{ kind: "zone", id: "zone-a" }], [], new Set(["7"]), new Set(), new Map([["zone-a", 0]]),
  );

  const selected = createSelectedExportScene(scene, sourceZone.selection);
  const exportedBody = selected.getObjectByName("button-body");
  assert.ok(exportedBody);
  assert.equal(exportedBody.geometry.getAttribute("position").count / 3, selectedFaces);
  assert.equal(exportedBody.geometry.getAttribute("zoneIndex"), undefined, "editor-only mask is not serialized as model geometry");
  assert.equal(selected.getObjectByName("logo-layer"), undefined, "artwork is outside the selected zone geometry scope");
  assert.equal(scene.getObjectByName("button-body").geometry, sourceGeometry, "live model geometry remains untouched");
  assert.equal(scene.getObjectByName("logo-layer"), logo);
  assert.equal(exportedBody.geometry.userData.wincycExportOwned, true);
  exportedBody.geometry.dispose();
});

test("indexed face zones export when every triangle has a uniform map and reject shared conflicting vertices", () => {
  const scene = new THREE.Group();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([
    0, 0, 0, 1, 0, 0, 0, 1, 0,
    2, 0, 0, 3, 0, 0, 2, 1, 0,
  ], 3));
  geometry.setIndex([0, 1, 2, 3, 4, 5]);
  geometry.setAttribute("zoneIndex", new THREE.Float32BufferAttribute([1, 1, 1, 0, 0, 0], 1));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
  mesh.name = "indexed-part";
  mesh.userData[EXPORT_PART_ID_USER_DATA_KEY] = 7;
  scene.add(mesh);
  const selected = createSelectedExportScene(scene, [{ kind: "zone", id: "zone-a", zoneIndex: 0 }]);
  assert.equal(selected.getObjectByName("indexed-part").geometry.getAttribute("position").count, 3);
  selected.getObjectByName("indexed-part").geometry.dispose();

  geometry.setAttribute("position", new THREE.Float32BufferAttribute([0,0,0, 1,0,0, 0,1,0, 1,1,0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute("zoneIndex", new THREE.Float32BufferAttribute([1, 1, 1, 0], 1));
  assert.throws(
    () => createSelectedExportScene(scene, [{ kind: "zone", id: "zone-a", zoneIndex: 0 }]),
    /shares vertices across different zone faces/,
  );
});

test("Paint Group export expands current valid members and deduplicates direct selections", () => {
  const resolved = resolveDesignExportSelection(
    [{ kind: "group", id: "gp-1" }, { kind: "part", id: "7" }],
    [{ id: "gp-1", name: "Face", members: [{ kind: "part", id: "7" }, { kind: "layer", id: "logo-layer-id" }] }],
    new Set(["7", "8"]),
    new Set(["logo-layer-id"]),
  );
  assert.equal(resolved.unsupported, false);
  assert.deepEqual(resolved.selection, [
    { kind: "part", id: "7" },
    { kind: "layer", id: "logo-layer-id" },
  ]);
});

test("expanded Paint Group members select only the corresponding export geometry", () => {
  const scene = fixtureScene();
  scene.getObjectByName("button-body").userData[EXPORT_PART_ID_USER_DATA_KEY] = 7;
  const otherPart = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
  otherPart.name = "unselected-part";
  otherPart.userData[EXPORT_PART_ID_USER_DATA_KEY] = 8;
  scene.add(otherPart);
  const logo = scene.getObjectByName("logo-layer");
  scene.remove(logo);
  const layer = new THREE.Group();
  layer.userData.layerId = "logo-layer-id";
  layer.add(logo);
  scene.add(layer);

  const resolved = resolveDesignExportSelection(
    [{ kind: "group", id: "gp-1" }],
    [{ id: "gp-1", name: "Face", members: [{ kind: "part", id: "7" }, { kind: "layer", id: "logo-layer-id" }] }],
    new Set(["7"]),
    new Set(["logo-layer-id"]),
  );
  const exportScene = createSelectedExportScene(scene, resolved.selection);
  assert.ok(exportScene.getObjectByName("button-body"));
  assert.ok(exportScene.getObjectByName("logo-layer"));
  assert.equal(exportScene.getObjectByName("unselected-part"), undefined);
});

test("Paint Group export fails closed for zones, stale members, missing groups and empty groups", () => {
  const groups = [{ id: "empty", name: "Empty", members: [] }];
  const partIds = new Set(["7"]);
  const layerIds = new Set(["logo-layer-id"]);
  for (const selection of [
    [{ kind: "zone", id: "zone-a" }],
    [{ kind: "group", id: "missing" }],
    [{ kind: "group", id: "empty" }],
  ]) {
    assert.deepEqual(resolveDesignExportSelection(selection, groups, partIds, layerIds), { selection: [], unsupported: true });
  }
  assert.deepEqual(resolveDesignExportSelection(
    [{ kind: "group", id: "stale" }],
    [{ id: "stale", name: "Stale", members: [{ kind: "part", id: "99" }] }],
    partIds,
    layerIds,
  ), { selection: [], unsupported: true });
});

test("GLB, OBJ+MTL and STL exports honor expanded Paint Group member scope", async () => {
  const restoreFileReader = installFileReader();
  try {
    const scene = fixtureScene();
    const body = scene.getObjectByName("button-body");
    body.userData[EXPORT_PART_ID_USER_DATA_KEY] = 7;
    const unselectedPart = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshStandardMaterial());
    unselectedPart.name = "unselected-part";
    unselectedPart.userData[EXPORT_PART_ID_USER_DATA_KEY] = 8;
    scene.add(unselectedPart);
    const logo = scene.getObjectByName("logo-layer");
    scene.remove(logo);
    const layer = new THREE.Group();
    layer.userData.layerId = "logo-layer-id";
    layer.add(logo);
    scene.add(layer);
    const resolution = resolveDesignExportSelection(
      [{ kind: "group", id: "gp-1" }],
      [{ id: "gp-1", name: "Face", members: [{ kind: "part", id: "7" }, { kind: "layer", id: "logo-layer-id" }] }],
      new Set(["7", "8"]),
      new Set(["logo-layer-id"]),
    );
    assert.equal(resolution.unsupported, false);
    const selection = resolution.selection;

    const glb = await exportDesign(scene, "glb", "selected-group", selection);
    const glbJsonData = glbJson(await glb.blob.arrayBuffer());
    const glbNames = (glbJsonData.nodes ?? []).map(node => node.name).filter(Boolean);
    assert.ok(glbNames.includes("button-body"));
    assert.ok(glbNames.includes("logo-layer"));
    assert.ok(!glbNames.includes("unselected-part"), "GLB omits geometry outside the group");

    const obj = await exportDesign(scene, "obj", "selected-group", selection);
    const objFiles = unzipSync(new Uint8Array(await obj.blob.arrayBuffer()));
    const objText = new TextDecoder().decode(objFiles["design.obj"]);
    assert.match(objText, /^o button-body$/m);
    assert.match(objText, /^o logo-layer$/m);
    assert.doesNotMatch(objText, /^o unselected-part$/m);
    assert.ok(objFiles["design.mtl"]);

    const stl = await exportDesign(scene, "stl", "selected-group", selection);
    const stlBuffer = await stl.blob.arrayBuffer();
    const selectedTriangles = body.geometry.index.count / 3 + logo.geometry.index.count / 3;
    assert.equal(stlBuffer.byteLength, 84 + selectedTriangles * 50, "binary STL contains only the group's part and artwork triangles");
  } finally {
    restoreFileReader();
  }
});

test("GLB, OBJ+MTL and STL serialize only selected zone faces", async () => {
  const restoreFileReader = installFileReader();
  try {
    const scene = fixtureScene();
    const body = scene.getObjectByName("button-body");
    body.userData[EXPORT_PART_ID_USER_DATA_KEY] = 7;
    body.material.userData.shaderPatch = { zones: [{ colour: "#ffffff" }] };
    body.geometry = body.geometry.toNonIndexed();
    const faceCount = body.geometry.getAttribute("position").count / 3;
    const selectedFaces = Math.floor(faceCount / 2);
    const slots = new Float32Array(faceCount * 3);
    for (let face = 0; face < selectedFaces; face++) slots.fill(1, face * 3, face * 3 + 3);
    body.geometry.setAttribute("zoneIndex", new THREE.BufferAttribute(slots, 1));
    const selection = [{ kind: "zone", id: "zone-a", zoneIndex: 0 }];

    const glb = await exportDesign(scene, "glb", "selected-zone", selection);
    const glbData = glbJson(await glb.blob.arrayBuffer());
    const positionAccessor = glbData.meshes[0].primitives[0].attributes.POSITION;
    assert.equal(glbData.accessors[positionAccessor].count, selectedFaces * 3);

    const obj = await exportDesign(scene, "obj", "selected-zone", selection);
    const objFiles = unzipSync(new Uint8Array(await obj.blob.arrayBuffer()));
    const objText = new TextDecoder().decode(objFiles["design.obj"]);
    assert.equal((objText.match(/^f /gm) ?? []).length, selectedFaces);
    assert.ok(obj.warnings.some(warning => warning.includes("Shader-based material zones are not baked")));

    const stl = await exportDesign(scene, "stl", "selected-zone", selection);
    const stlBytes = new Uint8Array(await stl.blob.arrayBuffer());
    assert.equal(new DataView(stlBytes.buffer, stlBytes.byteOffset, stlBytes.byteLength).getUint32(80, true), selectedFaces);
  } finally {
    restoreFileReader();
  }
});

test("zone opacity is disclosed and is not silently serialized as standard material alpha", async () => {
  const scene = new THREE.Group();
  const material = colourMaterial("#FFFFFF", [{ colorHex: "#CC3311", metalness: 0, roughness: 0.5, opacity: 0.35 }]);
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 12), material);
  sphere.name = "translucent-zone-sphere";
  scene.add(sphere);

  const obj = await exportDesign(scene, "obj", "zone-opacity");
  const objFiles = unzipSync(new Uint8Array(await obj.blob.arrayBuffer()));
  const mtl = new TextDecoder().decode(objFiles["design.mtl"]);
  assert.ok(obj.warnings.some(warning => warning.includes("Shader-based material zones are not baked")), "OBJ/MTL identifies the shader appearance loss");
  assert.match(mtl, /^d 1$/m, "OBJ/MTL does not pretend that zone alpha became a material-wide opacity value");
  assert.doesNotMatch(mtl, /^d 0\.35$/m);

  const stl = await exportDesign(scene, "stl", "zone-opacity");
  assert.ok(stl.warnings.some(warning => warning.includes("STL contains geometry only")), "STL explicitly discloses that appearance is absent");
  const stlBytes = new Uint8Array(await stl.blob.arrayBuffer());
  assert.ok(stlBytes.byteLength > 84);

  const restoreFileReader = installFileReader();
  try {
    const glb = await exportDesign(scene, "glb", "zone-opacity");
    assert.ok(glb.warnings.some(warning => warning.includes("Shader-based material zones are not baked")), "GLB identifies the shader appearance loss");
    const json = glbJson(await glb.blob.arrayBuffer());
    const alpha = json.materials?.[0]?.pbrMetallicRoughness?.baseColorFactor?.[3] ?? 1;
    assert.equal(alpha, 1, "GLB does not claim the 0.35 zone uniform is a standard material alpha");
  } finally {
    restoreFileReader();
    material.dispose();
  }
});

test("whole-model opacity is represented by standard OBJ/MTL and GLB alpha, while STL discloses geometry-only output", async () => {
  const scene = new THREE.Group();
  const material = new THREE.MeshPhysicalMaterial({ color: "#B87333" });
  applyModelOpacity(material, 0.45);
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(2, 1, 2), material));

  const obj = await exportDesign(scene, "obj", "model-opacity");
  const objFiles = unzipSync(new Uint8Array(await obj.blob.arrayBuffer()));
  const mtl = new TextDecoder().decode(objFiles["design.mtl"]);
  assert.match(mtl, /^d 0\.45$/m);

  const restoreFileReader = installFileReader();
  try {
    const glb = await exportDesign(scene, "glb", "model-opacity");
    const json = glbJson(await glb.blob.arrayBuffer());
    assert.equal(json.materials?.[0]?.alphaMode, "BLEND");
    assert.equal(json.materials?.[0]?.pbrMetallicRoughness?.baseColorFactor?.[3], 0.45);
  } finally {
    restoreFileReader();
    material.dispose();
  }

  const stl = await exportDesign(scene, "stl", "model-opacity");
  assert.ok(stl.warnings.some(warning => warning.includes("STL contains geometry only")));
  assert.ok(new Uint8Array(await stl.blob.arrayBuffer()).byteLength > 84);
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
  const png = new Uint8Array(readFileSync(new URL("../fixtures/logo-raster.png", import.meta.url)));
  const { data: sourcePixels, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const semiTransparentPixel = (Math.floor(info.height / 2) * info.width + 15) * 4;
  sourcePixels[semiTransparentPixel] = 225;
  sourcePixels[semiTransparentPixel + 1] = 0;
  sourcePixels[semiTransparentPixel + 2] = 152;
  sourcePixels[semiTransparentPixel + 3] = 128;
  const texture = new THREE.DataTexture(new Uint8Array(sourcePixels), info.width, info.height, THREE.RGBAFormat);
  texture.needsUpdate = true;
  const scene = new THREE.Group();
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshStandardMaterial({ map: texture })));
  const originalDocument = globalThis.document;
  globalThis.document = { createElement: () => {
    let pixels;
    return {
      set width(_value) {},
      set height(_value) {},
      getContext: () => ({
        drawImage: () => { pixels = new Uint8ClampedArray(sourcePixels); },
        getImageData: () => ({ data: new Uint8ClampedArray(pixels), width: info.width, height: info.height }),
        createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4), width, height }),
        putImageData: (imageData) => { pixels = new Uint8ClampedArray(imageData.data); },
      }),
      toBlob: async (callback) => {
        const output = await sharp(Buffer.from(pixels), { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
        callback(new Blob([output], { type: "image/png" }));
      },
    };
  } };
  try {
    const result = await exportDesign(scene, "obj", "raster-logo");
    const entries = unzipSync(new Uint8Array(await result.blob.arrayBuffer()));
    const obj = new TextDecoder().decode(entries["design.obj"]);
    const mtl = new TextDecoder().decode(entries["design.mtl"]);
    assert.ok(entries["textures/texture_1.png"]);
    assert.ok(entries["textures/opacity_1.png"]);
    assert.match(mtl, /^map_Kd textures\/texture_1\.png$/m);
    assert.match(mtl, /^map_d textures\/opacity_1\.png$/m);
    assert.ok(!result.warnings.some((warning) => warning.includes("textures were omitted")));

    const diffuse = await sharp(entries["textures/texture_1.png"]).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const opacity = await sharp(entries["textures/opacity_1.png"]).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.equal(diffuse.info.format, "raw");
    assert.equal(diffuse.info.width, info.width);
    assert.equal(diffuse.data[3], 255, "diffuse PNG alpha is made opaque so opacity is not multiplied twice");
    assert.equal(opacity.data[0], 0, "transparent source pixels become zero-valued map_d opacity");
    assert.equal(opacity.data[1], 0);
    assert.equal(opacity.data[2], 0);
    assert.equal(opacity.data[3], 255, "map_d carries opacity in its grayscale channels");
    assert.equal(opacity.data[semiTransparentPixel], 128, "partial source alpha is preserved by grayscale map_d");
    assert.equal(diffuse.data[semiTransparentPixel + 3], 255, "partial alpha is not duplicated in map_Kd");
    const center = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * 4;
    assert.equal(opacity.data[center], 255, "opaque source pixels become fully opaque map_d values");

    // Exercise the installed Three.js 162 MTL and OBJ parsers independently
    // from the Editor exporter. Stub only image decoding, which is a browser API.
    const loadedTextureUrls = [];
    const materialCreator = new MTLLoader().parse(mtl, "");
    materialCreator.loadTexture = (url) => {
      loadedTextureUrls.push(url);
      return new THREE.Texture();
    };
    materialCreator.preload();
    const imported = new OBJLoader().setMaterials(materialCreator).parse(obj);
    const importedMesh = imported.children.find((child) => child.isMesh);
    assert.ok(importedMesh, "the OBJ loader reconstructs mesh geometry");
    assert.ok(importedMesh.geometry.getAttribute("uv").count > 0, "the OBJ loader reconstructs texture coordinates");
    assert.ok(importedMesh.material.map, "the MTL loader binds a diffuse map to the imported material");
    assert.ok(importedMesh.material.transparent, "the MTL loader enables blending for a map_d material");
    assert.ok(importedMesh.material.alphaMap, "the MTL loader binds the map_d opacity map");
    assert.deepEqual(loadedTextureUrls, ["textures/texture_1.png", "textures/opacity_1.png"], "both MTL maps resolve to their packaged sidecars");
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
    texture.dispose();
  }
});

test("OBJ export keeps fully opaque raster maps as a single diffuse sidecar", async () => {
  const pixel = new Uint8Array([50, 130, 200, 255]);
  const texture = new THREE.DataTexture(pixel, 1, 1, THREE.RGBAFormat);
  texture.needsUpdate = true;
  const scene = new THREE.Group();
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: texture })));
  const originalDocument = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({ drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(pixel), width: 1, height: 1 }) }),
      toBlob: async (callback) => callback(new Blob([await sharp(Buffer.from(pixel), { raw: { width: 1, height: 1, channels: 4 } }).png().toBuffer()], { type: "image/png" })),
    }),
  };
  try {
    const result = await exportDesign(scene, "obj", "opaque-raster");
    const entries = unzipSync(new Uint8Array(await result.blob.arrayBuffer()));
    const mtl = new TextDecoder().decode(entries["design.mtl"]);
    assert.match(mtl, /^map_Kd textures\/texture_1\.png$/m);
    assert.doesNotMatch(mtl, /^map_d /m);
    assert.equal(entries["textures/opacity_1.png"], undefined);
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
  const originalDocument = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => null }) };
  try {
    const result = await exportDesign(scene, "obj", "raster-logo");
    assert.ok(result.warnings.some((warning) => warning.includes("textures could not be read as PNG")));
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
    texture.dispose();
  }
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
    const original = scene.getObjectByName("button-body").geometry;
    original.setAttribute("g1ProductMm",original.getAttribute("position"));
    original.setAttribute("g1ProductNormal",original.getAttribute("normal"));
    original.setAttribute("zoneIndex",new THREE.Float32BufferAttribute(new Float32Array(original.attributes.position.count),1));
    const result = await exportDesign(scene, "glb", "button.glb");
    const bytes = await result.blob.arrayBuffer();
    const json = glbJson(bytes);
    const names = json.nodes.map((node) => node.name);
    const loaded = await new GLTFLoader().parseAsync(bytes, "");
    loaded.scene.updateMatrixWorld(true);
    const size = new THREE.Box3().setFromObject(loaded.scene.getObjectByName("button-body")).getSize(new THREE.Vector3());

    assert.equal(result.filename, "button.glb");
    assert.ok(original.attributes.zoneIndex && original.attributes.g1ProductMm && original.attributes.g1ProductNormal);
    for (const mesh of json.meshes) for (const primitive of mesh.primitives) {
      assert.ok(!Object.keys(primitive.attributes).some(name=>/^_(ZONEINDEX|G1PRODUCT)/.test(name)));
    }
    assert.ok(Math.abs(size.x - 0.02) < 1e-6, "20 mm design geometry reloads as 0.02 m");
    assert.ok(!names.includes("hidden-part"));
    const editorModel = await groupFromGlbData(bytes);
    editorModel.scale.setScalar(1000); // EditorModel's local GLB scale factor.
    const editorSize = new THREE.Box3().setFromObject(editorModel).getSize(new THREE.Vector3());
    assert.ok(Math.abs(editorSize.x - 20) < 1e-4, "the Editor import converts GLB metres back to millimetres");
    const editorParts = detectModelParts(editorModel.children, "materials");
    assert.deepEqual(editorParts.map(({ index, mesh }) => [index, mesh.name]), [[0, "button-body"], [1, "logo-layer"]]);
    assert.notEqual(editorParts[0].mesh, editorParts[1].mesh, "GLB node meshes remain independently selectable");
  } finally {
    restoreFileReader();
  }
});

test("hidden parts and hidden groups stay out of output while newly added layers remain", async () => {
  const restore = installFileReader();
  try {
    const { exportPro } = await import("../../../src/features/editor/lib/exportPro.ts");
    const scene = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    body.name = "body";
    const hidden = body.clone();
    hidden.visible = false;
    hidden.name = "hidden";
    const group = new THREE.Group();
    group.visible = false;
    group.add(body.clone());
    const label = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial());
    label.name = "new-label";
    label.userData.layerId = "new";
    scene.add(body, hidden, group, label);
    for (const result of [await exportDesign(scene,"glb","visible"), await exportPro(scene)]) {
      const json = glbJson(await result.blob.arrayBuffer());
      assert.equal(json.meshes.length,2);
      assert.ok(json.nodes.some(n=>n.name==="new-label" || n.name==="Text"));
      assert.ok(!json.nodes.some(n=>n.name==="hidden"));
    }
    const obj = await exportDesign(scene,"obj","visible");
    const files = unzipSync(new Uint8Array(await obj.blob.arrayBuffer()));
    const text = new TextDecoder().decode(files["design.obj"]);
    assert.equal((text.match(/^f /gm)??[]).length,14);
    assert.match(text,/^o new-label$/m);
    assert.doesNotMatch(text,/hidden/);
    const stl = await exportDesign(scene,"stl","visible");
    assert.equal(new DataView(await stl.blob.arrayBuffer()).getUint32(80,true),14);
    assert.equal(scene.children.length,4);
  } finally {
    restore();
  }
});

test("export manager prunes hidden ancestors and stale picks before any format is rendered", () => {
  const scene = fixtureScene();
  const [body, logo] = scene.children;
  body.userData[EXPORT_PART_ID_USER_DATA_KEY] = 0;
  const holder = new THREE.Group();
  holder.userData.logo = "mark";
  holder.add(logo);
  const hidden = new THREE.Group();
  hidden.visible = false;
  hidden.add(body.clone());
  const stale = body.clone();
  stale.userData[EXPORT_PART_ID_USER_DATA_KEY] = 1;
  const text = logo.clone();
  text.userData.layerId = "old-text";
  scene.add(holder, hidden, stale, text);
  const filter = { hiddenParts: new Set([1]), visibleLayers: new Set(["mark"]) };
  const picks = [{ kind: "part", id: "1" }, { kind: "layer", id: "old-text" }];
  for (const scope of ["all", "body", "branding", "selection", "group"]) {
    const members = [...picks, { kind: "layer", id: "mark" }];
    const result = prepareExport(scene, { scope, members, ...filter });
    const meshes = [];
    result.content.traverse(o => { if (o.isMesh) meshes.push(o); });
    const expected = scope === "all" ? [body, logo] : scope === "body" ? [body] : [logo];
    assert.equal(meshes.length, expected.length);
    meshes.forEach((mesh, i) => {
      assert.notEqual(mesh, expected[i]);
      assert.equal(mesh.geometry, expected[i].geometry);
      assert.equal(mesh.material, expected[i].material);
    });
  }
  for (const scope of ["selection", "group"]) {
    for (const members of [[], picks]) {
      assert.equal(prepareExport(scene, { scope, members, ...filter }).content, null);
    }
  }
  assert.equal(logo.parent, holder);
  assert.equal(stale.visible, true);
  scene.visible = false;
  assert.equal(prepareExport(scene, { scope: "all" }).content, null);
});

test("Pro comparison reads the download blob, restores mm and owns only the decoded resources", async () => {
  const { readProFile, releaseProFile, proSizeRange } = await import("../../../src/features/editor/lib/exportReview.ts");
  const restore = installFileReader();
  try {
    const source = fixtureScene();
    source.children[0].userData[EXPORT_PART_ID_USER_DATA_KEY] = 4;
    source.children[1].userData.logo = "hidden";
    const plan = prepareExport(source, { scope: "all", visibleLayers: new Set() });
    assert.deepEqual([...plan.partIds], [4]);
    assert.equal(plan.layerIds.size, 0);
    const result = await exportDesign(plan.content, "glb", "pro-test");
    const file = await readProFile(result, plan.content);
    assert.equal(file.result.blob, result.blob);
    const bounds = new THREE.Box3().setFromObject(file.scene).getSize(new THREE.Vector3());
    assert.ok(Math.abs(bounds.x - 20) < 0.0001);
    assert.equal(file.scene.getObjectByName("logo-layer"), undefined);
    let disposed = 0;
    file.scene.traverse(o => { if (o.isMesh) o.geometry.addEventListener("dispose", () => disposed++); });
    source.children[0].geometry.addEventListener("dispose", () => assert.fail("disposed original model"));
    releaseProFile(file);
    assert.equal(disposed, 1);
    assert.equal(source.children[0].parent, source);
    for (const n of [1, 65536, 65537, 1048576, 1048577, 8782363]) {
      const [min, max] = proSizeRange(n);
      assert.ok(min > 0 && min < max && max > 96*n/1e6);
    }
  } finally {
    restore();
  }
});

test("readback reconstructs an orthonormal basis for skewed, mirrored and degenerate brush islands", async () => {
  const { restoreAtlasTangents } = await import("../../../src/features/editor/lib/exportReview.ts");
  for (const sign of [-1, 0, 1]) {
    const g = new THREE.BufferGeometry();
    const points = new THREE.Float32BufferAttribute([0,0,0, 3,0,0, 2,0.02,0],3);
    g.setAttribute("position", points);
    g.setAttribute("normal",new THREE.Float32BufferAttribute([0,0,1, 0,0,1, 0,0,1],3));
    g.setAttribute("uv",new THREE.Float32BufferAttribute([0,0, 1,0, 0,sign],2));
    restoreAtlasTangents(g);
    const t=g.attributes.tangent;
    assert.equal(g.attributes.position,points);
    for (let j=0;j<3;j++) {
      assert.equal(t.getX(j),1);
      assert.equal(t.getY(j),0);
      assert.equal(t.getZ(j),0);
      assert.equal(t.getW(j),sign||1);
    }
    restoreAtlasTangents(g);
    assert.equal(g.attributes.tangent,t);
  }
});

test("batched GLB is byte-identical for indexed geometry and subarrays, with no source detachment", async () => {
  const restore = installFileReader();
  try {
    const { writeProGlb } = await import("../../../src/features/editor/lib/exportGlb.ts");
    const scene = fixtureScene();
    const g = scene.children[0].geometry;
    const original = g.attributes.position.array.slice();
    const storage = new Float32Array(original.length + 8).fill(42);
    storage.set(original, 3);
    g.setAttribute("position", new THREE.BufferAttribute(storage.subarray(3, 3 + original.length), 3));
    const expected = await new GLTFExporter().parseAsync(scene, {binary:true});
    const blob = await writeProGlb(new GLTFExporter(), scene, new Map());
    assert.deepEqual(await blob.arrayBuffer(), expected);
    assert.deepEqual(g.attributes.position.array, original);
  } finally {
    restore();
  }
});

test("GLB retains logo bytes, baked maps and alignment when an image is not word sized", async () => {
  const { assembleGlb } = await import("../../../src/features/editor/lib/exportGlb.ts");
  const json = JSON.stringify({
    buffers: [{byteLength:4}],
    bufferViews: [{buffer:0, byteOffset:0, byteLength:4}, {buffer:0, byteOffset:4, byteLength:4}],
    images: [{mimeType:"image/png"}, {mimeType:"image/png",bufferView:1}],
  });
  const length = Math.ceil(json.length / 4) * 4;
  const stub = new ArrayBuffer(28 + length + 4);
  new DataView(stub).setUint32(12,length,true);
  new Uint8Array(stub,20,length).fill(32).set(new TextEncoder().encode(json));
  new Uint8Array(stub,28+length).set([5,6,7,8]);
  const blob = await assembleGlb(stub,[new Uint8Array([1,2,3,4])],new Map([[0,new Blob([new Uint8Array([9,10,11])])]]));
  const bytes = await blob.arrayBuffer();
  const manifest = glbJson(bytes);
  assert.equal(manifest.buffers[0].byteLength,12);
  assert.deepEqual(manifest.images.map(image=>manifest.bufferViews[image.bufferView].byteOffset), [8,4]);
  assert.deepEqual([...new Uint8Array(bytes,bytes.byteLength-12)], [1,2,3,4,5,6,7,8,9,10,11,0]);
});

test("cancelling before or during packing prevents GLB delivery and allows retry", async () => {
  const restore = installFileReader();
  try {
    const {writeProGlb} = await import("../../../src/features/editor/lib/exportGlb.ts");
    const {checkpoint} = await import("../../../src/features/editor/lib/exportJob.ts");
    const scene = fixtureScene();
    const controller = new AbortController();
    const seen = [];
    const job = {signal:controller.signal,report:({percent})=>{seen.push(percent);controller.abort()}};
    await assert.rejects(writeProGlb(new GLTFExporter(),scene,new Map(),job),{name:"AbortError"});
    await assert.rejects(checkpoint(job,"prepare",3),{name:"AbortError"});
    assert.deepEqual(seen,[87]);
    const result = await writeProGlb(new GLTFExporter(),scene,new Map());
    assert.equal(glbJson(await result.arrayBuffer()).meshes.length,2);
  } finally {
    restore();
  }
});

test("Export Pro resolves a pending final PNG, propagates errors and honors late cancellation", async () => {
  const restore = installFileReader();
  try {
    const { writeProGlb } = await import("../../../src/features/editor/lib/exportGlb.ts");
    const scene = new THREE.Group();
    const texture = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial({ map: texture })));
    const encode = (image, job) => writeProGlb(new GLTFExporter(), scene, new Map([[texture, image]]), job);
    const image = new Blob([new Uint8Array([1, 3, 5, 7, 9])], { type: "image/png" });
    const reference = await encode(image);
    const delayed = await encode(Promise.resolve(image));
    assert.deepEqual(await delayed.arrayBuffer(), await reference.arrayBuffer());
    const failure = Promise.reject(new Error("PNG failed"));
    void failure.catch(() => {});
    await assert.rejects(encode(failure), /PNG failed/);
    const abort = new AbortController();
    let finish;
    const pending = new Promise(resolve => { finish = resolve; });
    const result = encode(pending, {
      signal: abort.signal,
      report: ({percent}) => {
        if (percent === 87) {
          abort.abort();
          finish(image);
        }
      },
    });
    await assert.rejects(result, { name: "AbortError" });
  } finally {
    restore();
  }
});

test("unseen multi-part artwork batches only consecutive compatible bake proxies", async () => {
  const { batchBakeDraws, readbackRows } = await import("../../../src/features/editor/lib/exportDraws.ts");
  const scene = new THREE.Scene();
  const shared = new THREE.MeshStandardMaterial();
  const alternate = new THREE.MeshStandardMaterial();
  const inputs = [];
  for (let i = 0; i < 600; i++) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([i,0,0, i,1,0, i,0,1], 3));
    g.setAttribute("exportUV", new THREE.Float32BufferAttribute([0,0,4, 1,0,4, 0,1,4], 3));
    const proxy = new THREE.Mesh(g, i === 150 ? alternate : shared);
    if (i === 300) proxy.matrix.makeTranslation(0, 1, 0);
    if (i === 450) g.setDrawRange(0, 3);
    inputs.push(g);
    scene.add(proxy);
  }
  const owned = new Set();
  const bytes = batchBakeDraws(scene, owned);
  assert.ok(bytes > 0 && bytes <= 16 * 1024 * 1024);
  assert.equal(readbackRows(8192, 0), 1024);
  assert.equal(readbackRows(4096, bytes), 1024);
  assert.equal(readbackRows(2048, 0), 512);
  assert.ok(readbackRows(8192, bytes) * 8192 * 4 + bytes <= 32 * 1024 * 1024);
  assert.equal(scene.children.length, 7);
  assert.equal(owned.size, 4);
  assert.equal(scene.children[1].material, alternate);
  assert.equal(scene.children[3].matrix.elements[13], 1);
  assert.equal(scene.children[5].geometry, inputs[450]);
  for (const name of ["position", "exportUV"]) {
    const flatten = g => Array.from(g.attributes[name].array);
    assert.deepEqual(scene.children.flatMap(m => flatten(m.geometry)), inputs.flatMap(flatten));
  }
  assert.ok(inputs.every(g => !owned.has(g) && g.attributes.position.count === 3));
  owned.forEach(g => g.dispose());
});

test("layout exports use visible members and stable group IDs even for duplicate names", () => {
  const layer = (id, group, visible = true) => ({
    id, visible, layoutGroup: group && { id: group, name: "標誌", pinned: true },
  });
  const layers = [
    layer("字", "first"), layer("hidden", "first", false), layer("logo", "second"),
    layer("back", "first"), layer("orphan"), layer("off", "third", false),
  ];
  assert.deepEqual(layoutExportChoices(layers), [
    { id: "layout-first", name: "標誌", members: [{ kind: "layer", id: "字" }, { kind: "layer", id: "back" }] },
    { id: "layout-second", name: "標誌", members: [{ kind: "layer", id: "logo" }] },
  ]);
  assert.deepEqual(layoutExportChoices(layers.map(l => ({ ...l, visible: false }))), []);
});
