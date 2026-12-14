import { test } from "node:test";
import assert from "node:assert/strict";
import { appearanceKey } from "../../../src/features/editor/hooks/useLayerMaterials.ts";
import { applyClearcoatOverrides, applyIorOverride, applyMetalnessOverride, applyRoughnessOverride, finishMaterial } from "../../../src/features/editor/lib/finishMaterial.ts";
import { applyBulkLayerClearcoat, applyBulkLayerClearcoatRoughness, applyBulkLayerIor, applyBulkLayerMetalness, applyBulkLayerRoughness, applyBulkOfficialFinish, planLayerClearcoatGradient, planLayerClearcoatRoughnessGradient, planLayerIorGradient, planLayerMetalnessGradient, planLayerRoughnessGradient, resolveBulkLayerIorTargets, resolveBulkLayerRoughnessTargets, scopedGradientParameterSkips } from "../../../src/features/editor/lib/bulkAppearance.ts";
import { emptyRecipe, newTextLayer, normalizeRecipe } from "../../../src/features/editor/lib/recipe.ts";
import { useEditorStore } from "../../../src/features/editor/store/useEditorStore.ts";

const target = (kind, id) => ({ kind, id });
const state = () => useEditorStore.getState();

function materialLayer(id, finishId = "finish-gold") {
  return {
    ...newTextLayer(id, 18, id.toUpperCase()),
    appearance: { mode: "plated", finish_id: finishId, custom: null },
  };
}

test("finish material roughness override reaches the actual Three.js material without changing its other BRDF inputs", () => {
  const material = finishMaterial({
    base_color_hex: "#B8860B",
    hex_approx: "#B8860B",
    metalness: 1,
    roughness: 0.24,
    anisotropy: 0.6,
    clearcoat: 0.1,
    clearcoat_roughness: 0.2,
    two_tone: false,
    oxide_color_hex: null,
    surface: null,
  });
  const same = applyRoughnessOverride(material, undefined);
  assert.equal(same, material);
  assert.equal(material.roughness, 0.24);
  applyRoughnessOverride(material, 0.82);
  assert.equal(material.roughness, 0.82);
  assert.equal(material.metalness, 1);
  applyRoughnessOverride(material, 2);
  assert.equal(material.roughness, 0.82, "invalid roughness is ignored at the renderer boundary");
  material.dispose();
});

test("finish material metalness override reaches the actual Three.js material without changing its other BRDF inputs", () => {
  const material = finishMaterial({ base_color_hex: "#B8860B", hex_approx: "#B8860B", metalness: 1, roughness: 0.24, anisotropy: 0.6, clearcoat: 0.1, clearcoat_roughness: 0.2, two_tone: false, oxide_color_hex: null, surface: null });
  applyMetalnessOverride(material, 0.31);
  assert.equal(material.metalness, 0.31);
  assert.equal(material.roughness, 0.24);
  assert.equal(material.color.getHexString(), "b8860b");
  applyMetalnessOverride(material, 2);
  assert.equal(material.metalness, 0.31, "invalid metalness is ignored at the renderer boundary");
  material.dispose();
});

test("dielectric IOR override reaches the actual Three.js material and rejects values outside its physical range", () => {
  const material = finishMaterial({ base_color_hex: "#E8E8E8", hex_approx: "#E8E8E8", metalness: 0, roughness: 0.3, anisotropy: 0, clearcoat: 0, clearcoat_roughness: 0, two_tone: false, oxide_color_hex: null, surface: null });
  applyIorOverride(material, 2.1);
  assert.equal(material.ior, 2.1);
  assert.equal(material.metalness, 0);
  assert.equal(material.roughness, 0.3);
  applyIorOverride(material, 2.5);
  assert.equal(material.ior, 2.1, "invalid IOR is ignored at the renderer boundary");
  material.dispose();
});

test("clearcoat amount and roughness overrides reach the actual Three.js material and reject invalid values", () => {
  const material = finishMaterial({ base_color_hex: "#E8E8E8", hex_approx: "#E8E8E8", metalness: 0, roughness: 0.3, anisotropy: 0, clearcoat: 0.2, clearcoat_roughness: 0.4, two_tone: false, oxide_color_hex: null, surface: null });
  applyClearcoatOverrides(material, 0.85, 0.12);
  assert.equal(material.clearcoat, 0.85);
  assert.equal(material.clearcoatRoughness, 0.12);
  assert.equal(material.roughness, 0.3);
  applyClearcoatOverrides(material, 2, -1);
  assert.equal(material.clearcoat, 0.85, "invalid clearcoat is ignored at the renderer boundary");
  assert.equal(material.clearcoatRoughness, 0.12, "invalid coat roughness is ignored at the renderer boundary");
  material.dispose();
});

test("roughness gradient follows stable layer order, clamps values, and supports reversal", () => {
  assert.deepEqual(planLayerRoughnessGradient(["a", "b", "c"], 0.1, 0.9), [
    { id: "a", roughness: 0.1 }, { id: "b", roughness: 0.5 }, { id: "c", roughness: 0.9 },
  ]);
  assert.deepEqual(planLayerRoughnessGradient(["a", "b", "c"], 0.1, 0.9, true), [
    { id: "c", roughness: 0.1 }, { id: "b", roughness: 0.5 }, { id: "a", roughness: 0.9 },
  ]);
  assert.deepEqual(planLayerRoughnessGradient(["a", "b"], -1, 2), [
    { id: "a", roughness: 0 }, { id: "b", roughness: 1 },
  ]);
});

test("metalness gradient follows stable layer order, clamps values, and supports reversal", () => {
  assert.deepEqual(planLayerMetalnessGradient(["a", "b", "c"], 0, 1), [
    { id: "a", metalness: 0 }, { id: "b", metalness: 0.5 }, { id: "c", metalness: 1 },
  ]);
  assert.deepEqual(planLayerMetalnessGradient(["a", "b", "c"], 0, 1, true), [
    { id: "c", metalness: 0 }, { id: "b", metalness: 0.5 }, { id: "a", metalness: 1 },
  ]);
  assert.deepEqual(planLayerMetalnessGradient(["a", "b"], -1, 2), [
    { id: "a", metalness: 0 }, { id: "b", metalness: 1 },
  ]);
});

test("dielectric IOR gradient clamps to the Three.js material range and reverses layer order", () => {
  assert.deepEqual(planLayerIorGradient(["a", "b", "c"], 1.1, 2.3), [
    { id: "a", ior: 1.1 }, { id: "b", ior: 1.7 }, { id: "c", ior: 2.3 },
  ]);
  assert.deepEqual(planLayerIorGradient(["a", "b"], 1, 2.333, true), [
    { id: "b", ior: 1 }, { id: "a", ior: 2.333 },
  ]);
  assert.deepEqual(planLayerIorGradient(["a", "b"], 0, 3), [
    { id: "a", ior: 1 }, { id: "b", ior: 2.333 },
  ]);
});

test("clearcoat gradients follow layer order, clamp values and reverse independently", () => {
  assert.deepEqual(planLayerClearcoatGradient(["a", "b", "c"], 0, 1), [
    { id: "a", clearcoat: 0 }, { id: "b", clearcoat: 0.5 }, { id: "c", clearcoat: 1 },
  ]);
  assert.deepEqual(planLayerClearcoatGradient(["a", "b"], -1, 2, true), [
    { id: "b", clearcoat: 0 }, { id: "a", clearcoat: 1 },
  ]);
  assert.deepEqual(planLayerClearcoatRoughnessGradient(["a", "b"], 0.2, 0.8), [
    { id: "a", clearcoatRoughness: 0.2 }, { id: "b", clearcoatRoughness: 0.8 },
  ]);
});

test("roughness eligibility rejects unassigned, hidden, locked and non-layer targets", () => {
  const recipe = {
    ...emptyRecipe(),
    colour_locks: ["layer:locked"],
    layers: [
      materialLayer("metal"),
      { ...newTextLayer("plain", 18, "PLAIN") },
      { ...materialLayer("hidden"), visible: false },
      materialLayer("locked"),
    ],
  };
  const resolution = resolveBulkLayerRoughnessTargets([
    target("layer", "metal"), target("layer", "plain"), target("layer", "hidden"), target("layer", "locked"), target("part", "0"), target("layer", "missing"),
  ], recipe);
  assert.deepEqual(resolution.eligibleLayerIds, ["metal"]);
  assert.deepEqual(resolution.excluded.map(item => item.reason), ["material_unassigned", "hidden", "locked", "unsupported_target", "target_unavailable"]);
});

test("IOR batch eligibility excludes conductors and keeps dielectric and custom paint layers", () => {
  const recipe = {
    ...emptyRecipe(),
    layers: [materialLayer("conductor"), materialLayer("dielectric", "finish-enamel"), { ...newTextLayer("custom", 18, "CUSTOM"), appearance: { mode: "paint", finish_id: null, custom: { hex: "#E0D0C0", pantone: null } } }],
  };
  const resolution = resolveBulkLayerIorTargets(
    [target("layer", "conductor"), target("layer", "dielectric"), target("layer", "custom"), target("part", "0")],
    recipe,
    new Map([["finish-gold", 1], ["finish-enamel", 0]]),
    new Set(["finish-gold", "finish-enamel"]),
  );
  assert.deepEqual(resolution.eligibleLayerIds, ["dielectric", "custom"]);
  assert.deepEqual(resolution.excluded.map(item => item.reason), ["not_dielectric", "unsupported_target"]);
});

test("scoped gradient review explains conditional parameters and accounts for planned BRDF endpoints", () => {
  const recipe = {
    ...emptyRecipe(),
    zones: [
      { id: "gold", method: "groups", groups: ["0"], appearance: { mode: "plated", finish_id: "gold", custom: null } },
      { id: "enamel", method: "groups", groups: ["1"], appearance: { mode: "paint", finish_id: "enamel", custom: null } },
    ],
  };
  const gold = target("part", "0");
  const enamel = target("part", "1");
  const metalness = new Map([["gold", 1], ["enamel", 0]]);
  const clearcoat = new Map([["gold", 0], ["enamel", 0.4]]);
  assert.deepEqual(scopedGradientParameterSkips(gold, recipe, metalness, clearcoat), ["not_dielectric", "clearcoat_inactive"]);
  assert.deepEqual(scopedGradientParameterSkips(enamel, recipe, metalness, clearcoat), []);
  assert.deepEqual(scopedGradientParameterSkips(gold, recipe, metalness, clearcoat, new Map([["part:0", 0.7]]), new Map([["part:0", 0.3]])), []);
});

test("roughness customization clears active CYC identity, retains source material and renders from that source", () => {
  const layer = materialLayer("gold");
  const recipe = { ...emptyRecipe(), layers: [layer] };
  const customized = applyBulkLayerRoughness(recipe, [{ id: "gold", roughness: 0.73 }]);
  assert.equal(customized.layers[0].appearance.finish_id, null);
  assert.equal(customized.layers[0].appearance.source_finish_id, "finish-gold");
  assert.equal(customized.layers[0].appearance.source_finish_mode, "plated");
  assert.equal(customized.layers[0].appearance.roughness_override, 0.73);
  assert.equal(appearanceKey(customized.layers[0].appearance), "plated:finish-gold:roughness:0.73:metalness:source:ior:source:clearcoat:source:clearcoatRoughness:source");
  const persisted = normalizeRecipe(JSON.parse(JSON.stringify(customized)));
  assert.equal(persisted.layers[0].appearance.finish_id, null);
  assert.equal(persisted.layers[0].appearance.source_finish_id, "finish-gold");
  assert.equal(persisted.layers[0].appearance.roughness_override, 0.73);
  const officialAgain = applyBulkOfficialFinish(customized, { id: "finish-new", processCode: "PAINT" }, [target("layer", "gold")], () => "unused");
  assert.equal(officialAgain.layers[0].appearance.finish_id, "finish-new");
  assert.equal(officialAgain.layers[0].appearance.source_finish_id, undefined);
  assert.equal(officialAgain.layers[0].appearance.roughness_override, undefined, "reselecting an official preset restores its complete recipe");
});

test("metalness customization clears official identity while retaining source BRDF provenance", () => {
  const recipe = { ...emptyRecipe(), layers: [materialLayer("gold")] };
  const customized = applyBulkLayerMetalness(recipe, [{ id: "gold", metalness: 0.42 }]);
  assert.equal(customized.layers[0].appearance.finish_id, null);
  assert.equal(customized.layers[0].appearance.source_finish_id, "finish-gold");
  assert.equal(customized.layers[0].appearance.metalness_override, 0.42);
  const restored = normalizeRecipe(JSON.parse(JSON.stringify(customized)));
  assert.equal(restored.layers[0].appearance.metalness_override, 0.42);
  const officialAgain = applyBulkOfficialFinish(customized, { id: "finish-official", processCode: "PAINT" }, [target("layer", "gold")], () => "unused");
  assert.equal(officialAgain.layers[0].appearance.finish_id, "finish-official");
  assert.equal(officialAgain.layers[0].appearance.metalness_override, undefined);
});

test("IOR customization clears official identity, preserves provenance and normalizes its range", () => {
  const recipe = { ...emptyRecipe(), layers: [materialLayer("enamel")] };
  const customized = applyBulkLayerIor(recipe, [{ id: "enamel", ior: 1.72 }]);
  assert.equal(customized.layers[0].appearance.finish_id, null);
  assert.equal(customized.layers[0].appearance.source_finish_id, "finish-gold");
  assert.equal(customized.layers[0].appearance.ior_override, 1.72);
  const persisted = normalizeRecipe(JSON.parse(JSON.stringify(customized)));
  assert.equal(persisted.layers[0].appearance.ior_override, 1.72);
  const invalid = normalizeRecipe({ ...persisted, layers: [{ ...persisted.layers[0], appearance: { ...persisted.layers[0].appearance, ior_override: 3 } }] });
  assert.equal(invalid.layers[0].appearance.ior_override, undefined);
});

test("clearcoat customization clears official identity, preserves source provenance and resets on official selection", () => {
  const recipe = { ...emptyRecipe(), layers: [materialLayer("gold")] };
  const coated = applyBulkLayerClearcoat(recipe, [{ id: "gold", clearcoat: 0.7 }]);
  const customized = applyBulkLayerClearcoatRoughness(coated, [{ id: "gold", clearcoatRoughness: 0.3 }]);
  const appearance = customized.layers[0].appearance;
  assert.equal(appearance.finish_id, null);
  assert.equal(appearance.source_finish_id, "finish-gold");
  assert.equal(appearance.clearcoat_override, 0.7);
  assert.equal(appearance.clearcoat_roughness_override, 0.3);
  assert.match(appearanceKey(appearance), /clearcoat:0\.7:clearcoatRoughness:0\.3$/);
  const persisted = normalizeRecipe(JSON.parse(JSON.stringify(customized)));
  assert.equal(persisted.layers[0].appearance.clearcoat_override, 0.7);
  assert.equal(persisted.layers[0].appearance.clearcoat_roughness_override, 0.3);
  const invalid = normalizeRecipe({ ...persisted, layers: [{ ...persisted.layers[0], appearance: { ...persisted.layers[0].appearance, clearcoat_override: 2, clearcoat_roughness_override: -0.2 } }] });
  assert.equal(invalid.layers[0].appearance.clearcoat_override, undefined);
  assert.equal(invalid.layers[0].appearance.clearcoat_roughness_override, undefined);
  const officialAgain = applyBulkOfficialFinish(customized, { id: "finish-new", processCode: "PAINT" }, [target("layer", "gold")], () => "unused");
  assert.equal(officialAgain.layers[0].appearance.clearcoat_override, undefined);
  assert.equal(officialAgain.layers[0].appearance.clearcoat_roughness_override, undefined);
});

test("normalizing material overrides validates ranges and converts an official identity into source provenance", () => {
  const raw = {
    ...emptyRecipe(),
    layers: [
      { ...materialLayer("valid"), appearance: { mode: "plated", finish_id: "gold", custom: null, roughness_override: 0.41 } },
      { ...materialLayer("invalid"), appearance: { mode: "plated", finish_id: "nickel", custom: null, roughness_override: 1.2 } },
      { ...materialLayer("invalid-metalness"), appearance: { mode: "plated", finish_id: "silver", custom: null, metalness_override: -0.1 } },
      { ...materialLayer("invalid-ior"), appearance: { mode: "paint", finish_id: "enamel", custom: null, ior_override: 0.5 } },
    ],
  };
  const normalized = normalizeRecipe(raw);
  assert.equal(normalized.layers[0].appearance.finish_id, null);
  assert.equal(normalized.layers[0].appearance.source_finish_id, "gold");
  assert.equal(normalized.layers[0].appearance.roughness_override, 0.41);
  assert.equal(normalized.layers[1].appearance.finish_id, "nickel");
  assert.equal(normalized.layers[1].appearance.roughness_override, undefined);
  assert.equal(normalized.layers[2].appearance.finish_id, "silver");
  assert.equal(normalized.layers[2].appearance.metalness_override, undefined);
  assert.equal(normalized.layers[3].appearance.finish_id, "enamel");
  assert.equal(normalized.layers[3].appearance.ior_override, undefined);
});

test("roughness is eligible only when a source finish is present in the effective public renderer catalogue", () => {
  const recipe = { ...emptyRecipe(), layers: [materialLayer("gold")] };
  const result = resolveBulkLayerRoughnessTargets([target("layer", "gold")], recipe, new Set(["other-finish"]));
  assert.deepEqual(result.eligibleLayerIds, []);
  assert.deepEqual(result.excluded.map(item => item.reason), ["material_unassigned"]);
});

test("combined appearance and clearcoat gradients are a single undoable history operation", () => {
  const recipe = {
    ...emptyRecipe(),
    layers: [materialLayer("a"), materialLayer("b")],
  };
  state().initialize(recipe, "roughness-gradient-test");
  state().select(target("layer", "a"));
  state().select(target("layer", "b"), true);
  state().applyLayerAppearanceAssignmentsToSelection(
    [{ id: "a", hex: "#FF0000" }, { id: "b", hex: "#0000FF" }],
    0.2,
    0.8,
    false,
    [{ id: "a", roughness: 0.15 }, { id: "b", roughness: 0.85 }],
    [{ id: "a", metalness: 0.25 }, { id: "b", metalness: 0.75 }],
    [{ id: "a", ior: 1.3 }, { id: "b", ior: 1.7 }],
    [{ id: "a", clearcoat: 0.2 }, { id: "b", clearcoat: 0.8 }],
    [{ id: "a", clearcoatRoughness: 0.1 }, { id: "b", clearcoatRoughness: 0.9 }],
  );
  const applied = state().recipe.layers;
  assert.deepEqual(applied.map(item => [item.appearance.finish_id, item.appearance.source_finish_id, item.appearance.colour_hex, item.opacity, item.appearance.roughness_override, item.appearance.metalness_override, item.appearance.ior_override, item.appearance.clearcoat_override, item.appearance.clearcoat_roughness_override]), [
    [null, "finish-gold", "#FF0000", 0.2, 0.15, 0.25, 1.3, 0.2, 0.1],
    [null, "finish-gold", "#0000FF", 0.8, 0.85, 0.75, 1.7, 0.8, 0.9],
  ]);
  state().undo();
  assert.deepEqual(state().recipe.layers, recipe.layers);
  state().redo();
  assert.deepEqual(state().recipe.layers, applied);
});
