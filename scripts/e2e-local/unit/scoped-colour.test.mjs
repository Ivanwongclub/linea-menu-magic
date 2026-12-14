import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { MeshPhysicalMaterial, MeshPhongMaterial, ShaderLib, Texture } from "three";
import { applyScopedColour, colourOverride, hasColourOverride } from "../../../src/features/editor/lib/scopedColour.ts";
import { applyBulkScopedMaterialGradient, planScopedMaterialScalarGradient, resolveBulkScopedClearcoatRoughnessTargets, resolveBulkScopedIorTargets, resolveBulkScopedMaterialTargets } from "../../../src/features/editor/lib/bulkAppearance.ts";
import { emptyRecipe, newTextLayer, newZone, normalizeRecipe } from "../../../src/features/editor/lib/recipe.ts";
import { materialWithColour, zoneStyleFor } from "../../../src/features/editor/lib/finishMaterial.ts";
import { sourcePhysicalMaterial } from "../../../src/features/editor/lib/modelMaterials.ts";
import { applyShaderPatches } from "../../../src/features/editor/lib/shaderPatch.ts";
import { useEditorStore } from "../../../src/features/editor/store/useEditorStore.ts";

const target = (kind, id) => ({ kind, id });
const state = () => useEditorStore.getState();
const recipe = () => ({ ...emptyRecipe(), finish_id: "metal", layers: [newTextLayer("a", 20, "A"), newTextLayer("b", 20, "B")], zones: [newZone("zone", "Zone", "groups")] });
beforeEach(() => state().initialize(recipe(), "scoped-colour-test"));

test("a selected OBJ part changes independently of other parts and the base colour", () => {
  const before = { ...recipe(), base_colour_hex: "#123456", part_colours: { "0": "#ABCDEF" } };
  const after = applyScopedColour(before, target("part", "1"), "#f00");
  assert.deepEqual(after.part_colours, { "0": "#ABCDEF", "1": "#FF0000" });
  assert.equal(after.base_colour_hex, before.base_colour_hex);
  assert.equal(after.layers, before.layers);
  assert.equal(after.zones, before.zones);
});

test("MTL colour clones retain texture and surface properties without recolouring shared materials", () => {
  const texture = new Texture();
  const authored = new MeshPhongMaterial({ color: "#CECFCA", shininess: 128, map: texture });
  const source = sourcePhysicalMaterial(authored, false, [{ colorHex: "#123456", metalness: 0.7, roughness: 0.2 }]);
  const red = materialWithColour(source, "#FF0000");
  const blue = materialWithColour(source, "#0000FF");
  try {
    assert.equal(source.color.getHexString(), "cecfca");
    assert.equal(red.color.getHexString(), "ff0000");
    assert.equal(blue.color.getHexString(), "0000ff");
    assert.equal(red.map, texture);
    assert.equal(red.roughness, source.roughness);
    assert.equal(red.metalness, source.metalness);
    assert.equal(red.userData.shaderPatch.zones[0].colorHex, "#FF0000");
    assert.equal(source.userData.shaderPatch.zones[0].colorHex, "#123456");
    assert.equal(red.customProgramCacheKey(), source.customProgramCacheKey());
  } finally { red.dispose(); blue.dispose(); source.dispose(); authored.dispose(); texture.dispose(); }
});

test("text and zone colour edits keep their material choices and do not touch siblings", () => {
  const before = recipe();
  before.layers[0].appearance = { mode: "plated", finish_id: "gold", custom: null };
  const text = applyScopedColour(before, target("layer", "a"), "#11AA33");
  assert.deepEqual(text.layers[0].appearance, { mode: "plated", finish_id: "gold", custom: null, colour_hex: "#11AA33" });
  assert.equal(text.layers[1], before.layers[1]);
  assert.equal(text.zones, before.zones);
  assert.equal(text.base_colour_hex, undefined);
  const region = applyScopedColour(text, target("zone", "zone"), "#456789");
  assert.equal(region.layers, text.layers);
  assert.equal(region.zones[0].appearance.colour_hex, "#456789");
  assert.equal(zoneStyleFor(region.zones[0].appearance, new Map()).preserveMaterial, true);
});

test("zone roughness and metalness overrides render while retaining finish provenance only", () => {
  const finish = { id: "nickel", metalness: 0.92, roughness: 0.24, base_color_hex: "#A9ADB0", hex_approx: "#A9ADB0" };
  const finishes = new Map([[finish.id, finish]]);
  const assigned = { mode: "plated", finish_id: finish.id, custom: null };
  const before = zoneStyleFor(assigned, finishes);
  assert.equal(before.metalness, finish.metalness);
  assert.equal(before.roughness, finish.roughness);

  const customized = normalizeRecipe({ ...recipe(), zones: [{ ...newZone("zone", "Zone", "groups"), appearance: {
    ...assigned,
    finish_id: null,
    source_finish_id: finish.id,
    source_finish_mode: "plated",
    roughness_override: 0.68,
    metalness_override: 0.31,
  } }] });
  const appearance = customized.zones[0].appearance;
  assert.equal(appearance.finish_id, null, "custom scalar edits must not retain an active CYC assignment");
  assert.equal(appearance.source_finish_id, finish.id, "the original finish remains provenance");
  assert.equal(appearance.source_finish_mode, "plated");
  const style = zoneStyleFor(appearance, finishes);
  assert.equal(style.metalness, 0.31);
  assert.equal(style.roughness, 0.68);
  assert.equal(style.colorHex, finish.base_color_hex);
});

test("zone dielectric IOR is validated, retains source provenance, and binds to the physical BRDF", () => {
  const finish = { id: "enamel", metalness: 0, roughness: 0.42, base_color_hex: "#EFEFEF", hex_approx: "#EFEFEF" };
  const finishes = new Map([[finish.id, finish]]);
  const appearance = {
    mode: "paint", finish_id: null, custom: null,
    source_finish_id: finish.id, source_finish_mode: "paint", ior_override: 2.1,
  };
  const normalized = normalizeRecipe({ ...recipe(), zones: [{ ...newZone("zone", "Zone", "groups"), appearance }] });
  assert.equal(normalized.zones[0].appearance.ior_override, 2.1);
  assert.equal(normalizeRecipe({ ...recipe(), zones: [{ ...newZone("zone", "Zone", "groups"), appearance: { ...appearance, ior_override: 2.5 } }] }).zones[0].appearance.ior_override, undefined);
  const style = zoneStyleFor(normalized.zones[0].appearance, finishes);
  assert.equal(style.ior, 2.1);
  assert.notEqual(style.preserveMaterial, true);

  const material = new MeshPhysicalMaterial({ metalness: 0, roughness: 0.42 });
  applyShaderPatches(material, { zones: [style] });
  const shader = { ...ShaderLib.physical, uniforms: {} };
  material.onBeforeCompile(shader, {});
  try {
    assert.equal(shader.uniforms.zoneIor.value[0], 2.1);
    assert.equal(shader.uniforms.zoneHasIor.value[0], 1);
    assert.match(shader.fragmentShader, /material\.ior = zoneIor\[ zone \]/);
    assert.match(shader.fragmentShader, /material\.specularColor = mix\(/);
    assert.match(shader.fragmentShader, /float wincycSpecularIntensityFactor = 1\.0;/);
    assert.match(shader.fragmentShader, /vec3 wincycSpecularColorFactor = vec3\( 1\.0 \);/);
    assert.ok(shader.fragmentShader.indexOf("#endif\n\t\t\t// Three r162 omits USE_SPECULAR") < shader.fragmentShader.indexOf("material.specularColor = mix("), "default dielectric F0 recalculation is outside USE_SPECULAR");
    assert.match(material.customProgramCacheKey(), /zones-1/);
  } finally { material.dispose(); }
});

test("zone clearcoat and coat roughness retain finish provenance and activate the shared physical BRDF only when needed", () => {
  const finish = { id: "clear-coated-enamel", metalness: 0, roughness: 0.5, clearcoat: 0.25, clearcoat_roughness: 0.6, base_color_hex: "#E8E4DA", hex_approx: "#E8E4DA" };
  const finishes = new Map([[finish.id, finish]]);
  const source = { mode: "paint", finish_id: finish.id, custom: null };
  const baseline = zoneStyleFor(source, finishes);
  assert.equal(baseline.clearcoat, 0.25);
  assert.equal(baseline.clearcoatRoughness, 0.6);

  const normalized = normalizeRecipe({ ...recipe(), zones: [{ ...newZone("zone", "Zone", "groups"), appearance: {
    ...source, clearcoat_override: 0.85, clearcoat_roughness_override: 0.15,
  } }] });
  const appearance = normalized.zones[0].appearance;
  assert.equal(appearance.finish_id, null);
  assert.equal(appearance.source_finish_id, finish.id);
  assert.equal(appearance.source_finish_mode, "paint");
  const style = zoneStyleFor(appearance, finishes);
  assert.equal(style.clearcoat, 0.85);
  assert.equal(style.clearcoatRoughness, 0.15);

  const material = new MeshPhysicalMaterial({ clearcoat: 0, clearcoatRoughness: 0 });
  applyShaderPatches(material, { zones: [style] });
  try {
    assert.equal(material.clearcoat, 0, "zone support does not mutate base/export material values");
    assert.equal(material.defines.USE_CLEARCOAT, "", "zone clearcoat enables Three r162's physical BRDF code path");
    assert.match(material.customProgramCacheKey(), /zone-clearcoat/);
    const shader = { ...ShaderLib.physical, uniforms: {} };
    material.onBeforeCompile(shader, {});
    assert.deepEqual(shader.uniforms.zoneClearcoat.value, [0.85]);
    assert.deepEqual(shader.uniforms.zoneClearcoatRoughness.value, [0.15]);
    assert.deepEqual(shader.uniforms.zoneHasClearcoat.value, [1]);
    assert.match(shader.fragmentShader, /material\.clearcoat = saturate\( zoneClearcoat\[ zone \] \)/);
    assert.match(shader.fragmentShader, /material\.clearcoatRoughness \+= geometryRoughness/);

    applyShaderPatches(material, { zones: [{ colorHex: "#E8E4DA", metalness: 0, roughness: 0.5, clearcoat: 0 }] });
    assert.equal(material.defines?.USE_CLEARCOAT, undefined, "a zero-clearcoat zone does not retain the forced BRDF define");
    assert.doesNotMatch(material.customProgramCacheKey(), /zone-clearcoat/);
  } finally { material.dispose(); }
});

test("zone opacity is bounded, clears active finish identity, and preserves the source material", () => {
  const finish = { id: "nickel", metalness: 0.92, roughness: 0.24, base_color_hex: "#A9ADB0", hex_approx: "#A9ADB0" };
  const finishes = new Map([[finish.id, finish]]);
  const customized = normalizeRecipe({ ...recipe(), zones: [{ ...newZone("zone", "Zone", "groups"), appearance: {
    mode: "plated", finish_id: finish.id, custom: null, opacity_override: 0.42,
  } }] });
  const appearance = customized.zones[0].appearance;
  assert.equal(appearance.opacity_override, 0.42);
  assert.equal(appearance.finish_id, null);
  assert.equal(appearance.source_finish_id, finish.id);
  assert.equal(appearance.source_finish_mode, "plated");
  const style = zoneStyleFor(appearance, finishes);
  assert.equal(style.opacity, 0.42);
  assert.equal(style.colorHex, finish.base_color_hex);
  assert.equal(style.roughness, finish.roughness);
  assert.equal(style.metalness, finish.metalness);

  const invalid = normalizeRecipe({ ...recipe(), zones: [{ ...newZone("zone", "Zone", "groups"), appearance: { mode: "part", finish_id: null, custom: null, opacity_override: 1.1 } }] });
  assert.equal(invalid.zones[0].appearance.opacity_override, undefined);
  assert.equal(normalizeRecipe({ ...recipe(), layers: [{ ...recipe().layers[0], appearance: { ...recipe().layers[0].appearance, opacity_override: 0.2 } }] }).layers[0].appearance.opacity_override, undefined, "scoped opacity must not create a duplicate layer-opacity control");
});

test("custom zone scalar values bind to Three.js roughness and metalness shader inputs", () => {
  const material = new MeshPhongMaterial();
  try {
    applyShaderPatches(material, { zones: [{ colorHex: "#A9ADB0", metalness: 0.31, roughness: 0.68 }] });
    const shader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
    material.onBeforeCompile(shader, null);
    assert.deepEqual(shader.uniforms.zoneMetalness.value, [0.31]);
    assert.deepEqual(shader.uniforms.zoneRoughness.value, [0.68]);
    assert.match(shader.fragmentShader, /metalnessFactor\s*=\s*zoneMetalness\[ zone \]/);
    assert.match(shader.fragmentShader, /roughnessFactor\s*=\s*zoneRoughness\[ zone \]/);
  } finally { material.dispose(); }
});

test("zone opacity binds fragment alpha and enables depth-aware transparent rendering", () => {
  const material = new MeshPhongMaterial();
  try {
    applyShaderPatches(material, { zones: [{ colorHex: "#A9ADB0", metalness: 0.31, roughness: 0.68, opacity: 0.42 }] });
    assert.equal(material.transparent, true);
    assert.equal(material.depthWrite, false);
    const shader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
    material.onBeforeCompile(shader, null);
    assert.deepEqual(shader.uniforms.zoneOpacity.value, [0.42]);
    assert.match(shader.fragmentShader, /diffuseColor\.a\s*\*=\s*zoneOpacity\[ zone \]/);
    assert.ok(shader.fragmentShader.indexOf("float wincycZoneSlot") < shader.fragmentShader.indexOf("diffuseColor.a *= zoneOpacity"));
    applyShaderPatches(material, { zones: [{ colorHex: "#A9ADB0", metalness: 0.31, roughness: 0.68, opacity: 1 }] });
    assert.equal(material.transparent, false);
    assert.equal(material.depthWrite, true);
  } finally { material.dispose(); }
});

test("multiple live zone scalar updates in one drag create one undo step", () => {
  const initial = recipe();
  initial.zones[0].appearance = { mode: "plated", finish_id: "nickel", custom: null };
  state().initialize(initial, "zone-scalar-drag");
  state().beginDrag();
  state().updateZone("zone", { appearance: { ...initial.zones[0].appearance, finish_id: null, source_finish_id: "nickel", source_finish_mode: "plated", roughness_override: 0.3 } });
  state().updateZone("zone", { appearance: { ...initial.zones[0].appearance, finish_id: null, source_finish_id: "nickel", source_finish_mode: "plated", roughness_override: 0.72, metalness_override: 0.4 } });
  state().endDrag();
  assert.equal(state().recipe.zones[0].appearance.roughness_override, 0.72);
  assert.equal(state().recipe.zones[0].appearance.metalness_override, 0.4);
  state().undo();
  assert.equal(state().recipe.zones[0].appearance.finish_id, "nickel");
  assert.equal(state().recipe.zones[0].appearance.roughness_override, undefined);
  assert.equal(state().past.length, 0, "one Undo restores the drag start, so no second drag snapshot remains");
});

test("part and zone scalar gradients assign discrete linear values in selection order and reverse independently", () => {
  const targets = [target("part", "0"), target("zone", "zone-b"), target("part", "1")];
  assert.deepEqual(planScopedMaterialScalarGradient(targets, "roughness", 0.2, 0.8).map(item => item.roughness), [0.2, 0.5, 0.8]);
  assert.deepEqual(planScopedMaterialScalarGradient(targets, "metalness", 0, 1, true).map(item => item.metalness), [1, 0.5, 0]);
  assert.deepEqual(planScopedMaterialScalarGradient(targets, "opacity", 1, 0.4).map(item => item.opacity), [1, 0.7, 0.4]);
  assert.deepEqual(planScopedMaterialScalarGradient(targets.slice(0, 1), "roughness", -1, 2).map(item => item.roughness), [0]);
  assert.deepEqual(planScopedMaterialScalarGradient(targets, "roughness", Number.NaN, 1), []);
  assert.deepEqual(planScopedMaterialScalarGradient(targets, "ior", 1.2, 1.8).map(item => item.ior), [1.2, 1.5, 1.8]);
  assert.deepEqual(planScopedMaterialScalarGradient(targets, "ior", 1.2, 1.8, true).map(item => item.ior), [1.8, 1.5, 1.2]);
  assert.deepEqual(planScopedMaterialScalarGradient(targets, "clearcoat", 0, 1).map(item => item.clearcoat), [0, 0.5, 1]);
  assert.deepEqual(planScopedMaterialScalarGradient(targets, "clearcoatRoughness", 0.2, 0.8).map(item => item.clearcoatRoughness), [0.2, 0.5, 0.8]);
});

test("scoped material gradient exposes IOR only for dielectric assignments and coat roughness only for coated assignments", () => {
  const current = recipe();
  current.zones = [
    { ...newZone("metal", "Metal", "groups"), groups: [0], appearance: { mode: "plated", finish_id: "metal", custom: null } },
    { ...newZone("dielectric", "Dielectric", "groups"), groups: [1], appearance: { mode: "paint", finish_id: null, custom: { pantone: null, hex: "#AA5500" } } },
  ];
  const targets = [target("zone", "metal"), target("zone", "dielectric")];
  const metalness = new Map([["metal", 1]]);
  assert.deepEqual(resolveBulkScopedIorTargets(targets, current, metalness), [target("zone", "dielectric")]);
  const plannedDielectric = new Map(planScopedMaterialScalarGradient(targets, "metalness", 0.1, 0.8).map(item => [`${item.target.kind}:${item.target.id}`, item.metalness]));
  assert.deepEqual(resolveBulkScopedIorTargets(targets, current, metalness, plannedDielectric), targets);
  const plannedMetal = new Map(planScopedMaterialScalarGradient(targets, "metalness", 1, 1).map(item => [`${item.target.kind}:${item.target.id}`, item.metalness]));
  assert.deepEqual(resolveBulkScopedIorTargets(targets, current, metalness, plannedMetal), []);
  const plannedCoat = new Map(planScopedMaterialScalarGradient(targets, "clearcoat", 0.2, 0.8).map(item => [`${item.target.kind}:${item.target.id}`, item.clearcoat]));
  assert.deepEqual(resolveBulkScopedClearcoatRoughnessTargets(targets, current, new Map(), plannedCoat), targets);
  const noPlannedCoat = new Map(planScopedMaterialScalarGradient(targets, "clearcoat", 0, 0).map(item => [`${item.target.kind}:${item.target.id}`, item.clearcoat]));
  assert.deepEqual(resolveBulkScopedClearcoatRoughnessTargets(targets, current, new Map(), noPlannedCoat), []);
  current.zones[0].appearance.clearcoat_override = 0.6;
  assert.deepEqual(resolveBulkScopedClearcoatRoughnessTargets(targets, current, new Map()), [target("zone", "metal")]);
});

test("scoped scalar gradient resolver reports hidden, locked, unassigned, unsupported, and duplicate material targets", () => {
  const before = recipe();
  before.zones = [
    { ...newZone("part-zone-0", "Part 0", "groups"), groups: [0], appearance: { mode: "plated", finish_id: "nickel", custom: null } },
    { ...newZone("zone-a", "Zone A", "groups"), groups: [2], appearance: { mode: "paint", finish_id: null, custom: { pantone: null, hex: "#AA5500" } } },
    { ...newZone("part-zone-1", "Part 1", "groups"), groups: [1], appearance: { mode: "part", finish_id: null, custom: null } },
    { ...newZone("zone-locked", "Locked", "groups"), groups: [3], appearance: { mode: "plated", finish_id: "nickel", custom: null } },
  ];
  before.colour_locks = ["zone:zone-locked"];
  const parts = [{ index: 0, sourceIndex: 0 }, { index: 1, sourceIndex: 1 }];
  const resolution = resolveBulkScopedMaterialTargets([
    target("part", "0"), target("zone", "zone-a"), target("part", "1"), target("part", "2"), target("layer", "a"), target("zone", "part-zone-0"), target("zone", "zone-locked"),
  ], before, parts, [1], new Set(["nickel"]));
  assert.deepEqual(resolution.eligible, [target("part", "0"), target("zone", "zone-a")]);
  assert.deepEqual(resolution.excluded.map(item => item.reason), ["hidden", "target_unavailable", "material_unassigned", "duplicate_material_target", "locked"]);
});

test("Paint Group material gradients expand parts and layers in member order and undo atomically", () => {
  const initial = recipe();
  initial.zones = [
    { ...newZone("part-0", "Part 0", "groups"), groups: [0], appearance: { mode: "plated", finish_id: "nickel", custom: null } },
    { ...newZone("part-1", "Part 1", "groups"), groups: [1], appearance: { mode: "paint", finish_id: null, custom: { pantone: null, hex: "#AA5500" } } },
  ];
  initial.layers = [
    { ...newTextLayer("layer-0", 20, "Layer 0"), appearance: { mode: "paint", finish_id: "paint-finish", custom: null } },
    { ...newTextLayer("layer-1", 20, "Layer 1"), appearance: { mode: "paint", finish_id: null, custom: { pantone: null, hex: "#0055AA" } } },
  ];
  initial.paint_groups = [{ id: "metal-kit", name: "Metal kit", members: [
    { kind: "part", id: "0" }, { kind: "layer", id: "layer-0" },
    { kind: "part", id: "1" }, { kind: "layer", id: "layer-1" },
  ] }];
  const parts = [{ index: 0, sourceIndex: 0 }, { index: 1, sourceIndex: 1 }];
  const selection = [target("group", "metal-kit")];
  const resolution = resolveBulkScopedMaterialTargets(selection, initial, parts, [], new Set(["nickel", "paint-finish"]));
  const expectedTargets = [target("part", "0"), target("layer", "layer-0"), target("part", "1"), target("layer", "layer-1")];
  assert.deepEqual(resolution.eligible, expectedTargets);

  state().initialize(initial, "paint-group-material-gradient");
  state().setPartsReport({ groups: parts });
  state().select(selection[0]);
  const assignments = planScopedMaterialScalarGradient(expectedTargets, "roughness", 0.2, 0.8);
  state().applyScopedMaterialGradientToSelection(assignments, ["nickel", "paint-finish"]);
  const after = state().recipe;
  assert.ok(Math.abs(after.zones[0].appearance.roughness_override - 0.2) < 1e-12);
  assert.ok(Math.abs(after.zones[1].appearance.roughness_override - 0.6) < 1e-12);
  assert.equal(after.zones[0].appearance.finish_id, null);
  assert.equal(after.zones[0].appearance.source_finish_id, "nickel");
  assert.ok(Math.abs(after.layers[0].appearance.roughness_override - 0.4) < 1e-12);
  assert.ok(Math.abs(after.layers[1].appearance.roughness_override - 0.8) < 1e-12);
  assert.equal(after.layers[0].appearance.finish_id, null);
  assert.equal(after.layers[0].appearance.source_finish_id, "paint-finish");
  state().undo();
  assert.equal(state().recipe.zones[0].appearance.roughness_override, undefined);
  assert.equal(state().recipe.layers[0].appearance.roughness_override, undefined);
  state().redo();
  assert.ok(Math.abs(state().recipe.layers[0].appearance.roughness_override - 0.4) < 1e-12);
  assert.ok(Math.abs(state().recipe.layers[1].appearance.roughness_override - 0.8) < 1e-12);
});

test("Paint Group material gradients exclude invalid groups atomically and make member overlap explicit", () => {
  const current = recipe();
  current.zones = [{ ...newZone("part-zone", "Part 0", "groups"), groups: [0], appearance: { mode: "plated", finish_id: "nickel", custom: null } }];
  current.layers = [
    { ...newTextLayer("material-layer", 20, "Material"), appearance: { mode: "paint", finish_id: null, custom: { pantone: null, hex: "#123456" } } },
    newTextLayer("raster-layer", 20, "Raster"),
  ];
  current.paint_groups = [
    { id: "valid", name: "Valid", members: [{ kind: "part", id: "0" }, { kind: "layer", id: "material-layer" }] },
    { id: "raster", name: "Raster", members: [{ kind: "part", id: "0" }, { kind: "layer", id: "raster-layer" }] },
    { id: "hidden", name: "Hidden", members: [{ kind: "part", id: "1" }, { kind: "layer", id: "material-layer" }] },
  ];
  const parts = [{ index: 0, sourceIndex: 0 }, { index: 1, sourceIndex: 1 }];
  const allFinishes = new Set(["nickel"]);
  const result = resolveBulkScopedMaterialTargets(
    [target("group", "valid"), target("group", "raster"), target("group", "hidden")],
    current, parts, [1], allFinishes, new Set(["raster-layer"]),
  );
  assert.deepEqual(result.eligible, [target("part", "0"), target("layer", "material-layer")]);
  assert.deepEqual(result.excluded.map(item => item.reason), ["raster_ink", "hidden"]);

  const overlap = resolveBulkScopedMaterialTargets(
    [target("group", "valid"), target("part", "0")], current, parts, [], allFinishes,
  );
  assert.deepEqual(overlap.eligible, [target("part", "0")]);
  assert.deepEqual(overlap.excluded.map(item => item.reason), ["overlap"]);
});

test("expanded group members retain all supported renderer-bound material parameters", () => {
  const before = recipe();
  before.layers = [
    { ...newTextLayer("conductor", 20, "Conductor"), appearance: { mode: "plated", finish_id: "nickel", custom: null } },
    { ...newTextLayer("dielectric", 20, "Dielectric"), appearance: { mode: "paint", finish_id: null, custom: { pantone: null, hex: "#AA5500" } } },
  ];
  before.paint_groups = [{ id: "finish-sample", name: "Finish sample", members: [
    { kind: "layer", id: "conductor" }, { kind: "layer", id: "dielectric" },
  ] }];
  const members = [target("layer", "conductor"), target("layer", "dielectric")];
  const resolution = resolveBulkScopedMaterialTargets(
    [target("group", "finish-sample")], before, [], [], new Set(["nickel"]),
  );
  assert.deepEqual(resolution.eligible, members);
  const after = applyBulkScopedMaterialGradient(before, [
    { target: members[0], opacity: 0.8, roughness: 0.2, metalness: 0.9, clearcoat: 0.4, clearcoatRoughness: 0.3 },
    { target: members[1], opacity: 0.5, roughness: 0.7, metalness: 0.1, ior: 1.7, clearcoat: 0.8, clearcoatRoughness: 0.6 },
  ]);
  const conductor = after.layers[0].appearance;
  assert.equal(conductor.finish_id, null);
  assert.equal(conductor.source_finish_id, "nickel");
  assert.equal(conductor.source_finish_mode, "plated");
  assert.deepEqual([
    conductor.opacity_override, conductor.roughness_override, conductor.metalness_override,
    conductor.clearcoat_override, conductor.clearcoat_roughness_override,
  ], [0.8, 0.2, 0.9, 0.4, 0.3]);
  const dielectric = after.layers[1].appearance;
  assert.deepEqual([
    dielectric.opacity_override, dielectric.roughness_override, dielectric.metalness_override,
    dielectric.ior_override, dielectric.clearcoat_override, dielectric.clearcoat_roughness_override,
  ], [0.5, 0.7, 0.1, 1.7, 0.8, 0.6]);
  assert.deepEqual(dielectric.custom, before.layers[1].appearance.custom, "custom colour and Pantone identity remain intact");
});

test("scoped scalar gradient preserves source finish, clears active identity, and changes only selected assignments", () => {
  const before = recipe();
  before.zones = [
    { ...newZone("part-zone-0", "Part 0", "groups"), groups: [0], appearance: { mode: "plated", finish_id: "nickel", custom: null } },
    { ...newZone("zone-a", "Zone A", "groups"), groups: [2], appearance: { mode: "paint", finish_id: null, custom: { pantone: null, hex: "#AA5500" } } },
  ];
  const assignments = [
    ...planScopedMaterialScalarGradient([target("part", "0"), target("zone", "zone-a")], "opacity", 1, 0.45, true),
    ...planScopedMaterialScalarGradient([target("part", "0"), target("zone", "zone-a")], "roughness", 0.2, 0.8),
    ...planScopedMaterialScalarGradient([target("part", "0"), target("zone", "zone-a")], "metalness", 0, 1, true),
  ].reduce((combined, item) => {
    const key = `${item.target.kind}:${item.target.id}`;
    const entry = combined.find(value => `${value.target.kind}:${value.target.id}` === key);
    if (entry) Object.assign(entry, { ...(item.opacity !== undefined ? { opacity: item.opacity } : {}), ...(item.roughness !== undefined ? { roughness: item.roughness } : {}), ...(item.metalness !== undefined ? { metalness: item.metalness } : {}) });
    else combined.push(item);
    return combined;
  }, []);
  const after = applyBulkScopedMaterialGradient(before, assignments);
  assert.equal(after.zones[0].appearance.finish_id, null);
  assert.equal(after.zones[0].appearance.source_finish_id, "nickel");
  assert.equal(after.zones[0].appearance.source_finish_mode, "plated");
  assert.equal(after.zones[0].appearance.roughness_override, 0.2);
  assert.equal(after.zones[0].appearance.metalness_override, 1);
  assert.ok(Math.abs(after.zones[0].appearance.opacity_override - 0.45) < 1e-12);
  assert.equal(after.zones[1].appearance.roughness_override, 0.8);
  assert.equal(after.zones[1].appearance.metalness_override, 0);
  assert.equal(after.zones[1].appearance.opacity_override, 1);
  assert.equal(after.layers, before.layers);
  assert.equal(after.base_colour_hex, before.base_colour_hex);
});

test("scoped IOR and coat gradients persist in the same appearance recipe and clear official identity", () => {
  const before = recipe();
  before.zones = [
    { ...newZone("zone-a", "Zone A", "groups"), groups: [0], appearance: { mode: "paint", finish_id: null, custom: { pantone: null, hex: "#AA5500" } } },
    { ...newZone("zone-b", "Zone B", "groups"), groups: [1], appearance: { mode: "plated", finish_id: "nickel", custom: null, clearcoat_override: 0.5 } },
  ];
  const assignments = [
    { target: target("zone", "zone-a"), ior: 1.3, clearcoat: 0.2 },
    { target: target("zone", "zone-b"), ior: 1.7, clearcoat: 0.8, clearcoatRoughness: 0.7 },
  ];
  const after = applyBulkScopedMaterialGradient(before, assignments);
  assert.equal(after.zones[0].appearance.ior_override, 1.3);
  assert.equal(after.zones[0].appearance.clearcoat_override, 0.2);
  assert.equal(after.zones[1].appearance.finish_id, null);
  assert.equal(after.zones[1].appearance.source_finish_id, "nickel");
  assert.equal(after.zones[1].appearance.clearcoat_override, 0.8);
  assert.equal(after.zones[1].appearance.clearcoat_roughness_override, 0.7);
});

test("store applies scoped material gradients as one undoable history entry and rejects stale targets", () => {
  const initial = recipe();
  initial.zones = [
    { ...newZone("part-zone-0", "Part 0", "groups"), groups: [0], appearance: { mode: "plated", finish_id: "nickel", custom: null } },
    { ...newZone("part-zone-1", "Part 1", "groups"), groups: [1], appearance: { mode: "paint", finish_id: null, custom: { pantone: null, hex: "#AA5500" } } },
  ];
  state().initialize(initial, "scoped-material-gradient");
  state().setPartsReport({ groups: [{ index: 0, sourceIndex: 0 }, { index: 1, sourceIndex: 1 }] });
  state().select(target("part", "0"));
  state().select(target("part", "1"), true);
  const assignments = [
    { target: target("part", "0"), opacity: 0.9, roughness: 0.2, metalness: 0.1, ior: 1.2, clearcoat: 0.3 },
    { target: target("part", "1"), opacity: 0.4, roughness: 0.8, metalness: 0.9, ior: 1.8, clearcoat: 0.9, clearcoatRoughness: 0.7 },
  ];
  state().applyScopedMaterialGradientToSelection(assignments, ["nickel"]);
  assert.equal(state().recipe.zones[0].appearance.opacity_override, 0.9);
  assert.equal(state().recipe.zones[0].appearance.roughness_override, 0.2);
  assert.equal(state().recipe.zones[0].appearance.metalness_override, 0.1);
  assert.equal(state().recipe.zones[1].appearance.metalness_override, 0.9);
  assert.equal(state().recipe.zones[0].appearance.ior_override, 1.2);
  assert.equal(state().recipe.zones[1].appearance.ior_override, 1.8);
  assert.equal(state().recipe.zones[0].appearance.clearcoat_override, 0.3);
  assert.equal(state().recipe.zones[1].appearance.clearcoat_override, 0.9);
  assert.equal(state().recipe.zones[1].appearance.opacity_override, 0.4);
  assert.equal(state().recipe.zones[1].appearance.roughness_override, 0.8);
  assert.equal(state().recipe.zones[1].appearance.clearcoat_roughness_override, 0.7);
  assert.equal(state().past.length, 1);
  state().undo();
  assert.equal(state().recipe.zones[0].appearance.finish_id, "nickel");
  assert.equal(state().recipe.zones[0].appearance.opacity_override, undefined);
  assert.equal(state().recipe.zones[0].appearance.roughness_override, undefined);
  assert.equal(state().recipe.zones[0].appearance.metalness_override, undefined);
  assert.equal(state().recipe.zones[0].appearance.ior_override, undefined);
  assert.equal(state().recipe.zones[0].appearance.clearcoat_override, undefined);
  assert.equal(state().recipe.zones[1].appearance.opacity_override, undefined);
  assert.equal(state().recipe.zones[1].appearance.roughness_override, undefined);
  assert.equal(state().recipe.zones[1].appearance.metalness_override, undefined);
  assert.equal(state().recipe.zones[1].appearance.ior_override, undefined);
  assert.equal(state().recipe.zones[1].appearance.clearcoat_override, undefined);
  assert.equal(state().recipe.zones[1].appearance.clearcoat_roughness_override, undefined);
  state().redo();
  assert.equal(state().recipe.zones[1].appearance.roughness_override, 0.8);
  assert.equal(state().recipe.zones[0].appearance.opacity_override, 0.9);
  assert.equal(state().recipe.zones[0].appearance.metalness_override, 0.1);
  assert.equal(state().recipe.zones[1].appearance.ior_override, 1.8);
  assert.equal(state().recipe.zones[0].appearance.clearcoat_override, 0.3);
  assert.equal(state().recipe.zones[1].appearance.clearcoat_roughness_override, 0.7);
  state().applyScopedMaterialGradientToSelection([{ ...assignments[0], target: target("part", "99") }], ["nickel"]);
  assert.equal(state().recipe.zones[0].appearance.roughness_override, 0.2, "stale assignments cannot mutate a current selection");
});

test("a whole-model colour replaces scoped tints and reset restores the original material choices", () => {
  const before = recipe();
  let edited = applyScopedColour(before, target("part", "1"), "#FF0000");
  edited = applyScopedColour(edited, target("layer", "a"), "#00FF00");
  edited = applyScopedColour(edited, target("zone", "zone"), "#0000FF");
  assert.equal(hasColourOverride(edited, null), true);
  const all = applyScopedColour(edited, null, "#ABCDEF");
  assert.equal(all.part_colours, undefined);
  assert.equal(colourOverride(all, target("layer", "a")), undefined);
  assert.equal(colourOverride(all, target("zone", "zone")), undefined);
  assert.equal(all.base_colour_hex, "#ABCDEF");
  assert.deepEqual(applyScopedColour(all, null, null), before);
});

test("selected-part reset leaves the global colour and other selections unchanged, with undo/redo", () => {
  state().setBaseColourHex("#123456");
  state().commit();
  state().select(target("part", "1"));
  state().setColourForTarget(state().selection, "#AABBCC");
  state().commit();
  state().setColourForTarget(state().selection, null);
  state().commit();
  assert.equal(state().recipe.base_colour_hex, "#123456");
  assert.equal(state().recipe.part_colours, undefined);
  state().undo();
  assert.equal(state().recipe.part_colours["1"], "#AABBCC");
  assert.deepEqual(state().selection, target("part", "1"));
  state().redo();
  assert.equal(state().recipe.part_colours, undefined);
});

test("modifier selection toggles arbitrary targets while normal selection returns to one target", () => {
  state().select(target("part", "0"));
  state().select(target("part", "1"), true);
  state().select(target("layer", "a"), true);
  assert.deepEqual(state().multiSelection, [target("part", "0"), target("part", "1"), target("layer", "a")]);
  assert.deepEqual(state().selection, target("layer", "a"));
  state().select(target("part", "1"), true);
  assert.deepEqual(state().multiSelection, [target("part", "0"), target("layer", "a")]);
  assert.deepEqual(state().selection, target("layer", "a"));
  state().select(target("part", "1"));
  assert.deepEqual(state().multiSelection, [target("part", "1")]);
  state().clearSelection();
  assert.deepEqual(state().multiSelection, []);
  assert.equal(state().selection, null);
});

test("range selection adds a contiguous same-kind range without duplicating mixed selections", () => {
  state().select(target("layer", "a"));
  state().selectRange([target("layer", "b"), target("layer", "c")]);
  assert.deepEqual(state().multiSelection, [target("layer", "a"), target("layer", "b"), target("layer", "c")]);
  assert.deepEqual(state().selection, target("layer", "c"));
  state().selectRange([target("zone", "zone")]);
  assert.deepEqual(state().multiSelection, [target("layer", "a"), target("layer", "b"), target("layer", "c"), target("zone", "zone")]);
  assert.deepEqual(state().selection, target("zone", "zone"));
  const before = state().multiSelection;
  state().selectRange([target("part", "0"), target("layer", "b")]);
  assert.deepEqual(state().multiSelection, before);
});

test("removing one selected recipe object leaves the other selection active", () => {
  state().select(target("layer", "a"));
  state().select(target("zone", "zone"), true);
  state().removeZone("zone");
  assert.deepEqual(state().multiSelection, [target("layer", "a")]);
  assert.deepEqual(state().selection, target("layer", "a"));
  state().select(target("layer", "b"), true);
  state().removeLayer("a");
  assert.deepEqual(state().multiSelection, [target("layer", "b")]);
  assert.deepEqual(state().selection, target("layer", "b"));
});

test("scoped colours survive recipe read-back while malformed colours and targets are ignored", () => {
  let current = applyScopedColour(recipe(), target("part", "1"), "#f00");
  current = applyScopedColour(current, target("layer", "a"), "#abc");
  current = applyScopedColour(current, target("zone", "zone"), "#123456");
  current.part_colours["-1"] = "#000000";
  current.part_colours.other = "#FFFFFF";
  current.part_colours["2"] = "bad-colour";
  const restored = normalizeRecipe(JSON.parse(JSON.stringify(current)));
  assert.deepEqual(restored.part_colours, { "1": "#FF0000" });
  assert.equal(restored.layers[0].appearance.colour_hex, "#AABBCC");
  assert.equal(restored.zones[0].appearance.colour_hex, "#123456");
  assert.equal(applyScopedColour(restored, target("layer", "missing"), "#FF0000"), restored);
  assert.equal(applyScopedColour(restored, target("part", "wrong"), "#FF0000"), restored);
  assert.equal(applyScopedColour(restored, null, "bad-colour"), restored);
});
