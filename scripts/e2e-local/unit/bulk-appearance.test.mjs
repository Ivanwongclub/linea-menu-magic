import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { applyBulkCustomColour, applyBulkLayerOpacity, applyBulkOfficialFinish, applyBulkPaintGroupStyle, planLayerColourGradient, planLayerOpacityGradient, planLayerToneSaturationGradient, resolveBulkFinishTargets, resolveBulkLayerOpacityTargets, resolveBulkLayerStyleTargets, resolveBulkPartStyleTargets, resolveBulkPaintGroupStyleTargets, resolveBulkZoneStyleTargets } from "../../../src/features/editor/lib/bulkAppearance.ts";
import { emptyRecipe, newTextLayer, newZone, normalizeRecipe } from "../../../src/features/editor/lib/recipe.ts";
import { MAX_ZONES } from "../../../src/features/editor/lib/shaderPatch.ts";
import { useEditorStore } from "../../../src/features/editor/store/useEditorStore.ts";
import { interpolateColour } from "../../../src/features/editor/lib/materials/colour.ts";
import { appearanceKey } from "../../../src/features/editor/hooks/useLayerMaterials.ts";

const target = (kind, id) => ({ kind, id });
const state = () => useEditorStore.getState();
const groups = [0, 1, 2, 3].map(index => ({ index, sourceIndex: index < 3 ? index : 30, name: `Part ${index}` }));
const clip = { sourceIndex: 0, sourceName: "Part 0", hex: "#FF0000", gradient: null, material: null };

beforeEach(() => state().initialize({ ...emptyRecipe(), colour_locks: ["part:3"] }, "bulk-appearance-test"));

test("bulk part style review separates visible unlocked targets from skipped items", () => {
  const result = resolveBulkPartStyleTargets([
    target("part", "0"), target("part", "1"), target("part", "2"), target("part", "3"), target("layer", "a"), target("part", "99"),
  ], clip, groups, [2], state().recipe);
  assert.deepEqual(result.eligibleIndices, [1]);
  assert.deepEqual(result.excluded.map(item => item.reason), ["source_part", "hidden", "locked", "unsupported_target", "part_unavailable"]);
});

test("material-bearing part styles are excluded when a new zone would exceed renderer capacity", () => {
  const fullRecipe = { ...state().recipe, zones: Array.from({ length: MAX_ZONES }, (_, index) => newZone(`z${index}`, `Zone ${index}`, "groups")) };
  const materialClip = { ...clip, material: { mode: "paint", finish_id: null, custom: { hex: "#FF0000" } } };
  const result = resolveBulkPartStyleTargets([target("part", "1")], materialClip, groups, [], fullRecipe);
  assert.deepEqual(result.eligibleIndices, []);
  assert.deepEqual(result.excluded.map(item => item.reason), ["zone_capacity"]);
});

test("copied layer styles resolve only visible, unlocked selected layer targets", () => {
  const recipe = {
    ...state().recipe,
    colour_locks: ["layer:locked"],
    layers: [
      newTextLayer("source", 20, "Source"),
      newTextLayer("target", 20, "Target"),
      { ...newTextLayer("hidden", 20, "Hidden"), visible: false },
      newTextLayer("locked", 20, "Locked"),
    ],
  };
  const result = resolveBulkLayerStyleTargets("source", [
    target("layer", "source"), target("layer", "target"), target("layer", "hidden"),
    target("layer", "locked"), target("zone", "zone-a"), target("layer", "missing"),
  ], recipe);
  assert.deepEqual(result.eligibleLayerIds, ["target"]);
  assert.deepEqual(result.excluded.map(item => item.reason), ["source_layer", "hidden", "locked", "unsupported_target", "target_unavailable"]);
});

test("layer style copy changes only selected targets as one undoable edit and preserves target content and placement", () => {
  const source = { ...newTextLayer("source", 20, "Source words"), appearance: { mode: "paint", finish_id: null, custom: { pantone: null, hex: "#1A2B3C" }, roughness_override: 0.72 }, opacity: 0.65 };
  const targetLayer = { ...newTextLayer("target", 20, "Keep these words"), placement: { ...newTextLayer("target", 20).placement, centre_mm: { x: 4, y: 7 } }, appearance: { mode: "plated", finish_id: "old-finish", custom: null } };
  const untouched = { ...newTextLayer("untouched", 20, "Do not change"), appearance: { mode: "plated", finish_id: "other-finish", custom: null } };
  state().initialize({ ...emptyRecipe(), layers: [source, targetLayer, untouched] }, "copy-layer-style-selection-test");
  state().select(target("layer", "source"));
  state().select(target("layer", "target"), true);
  state().applyLayerStyleToSelection("source", []);
  const after = state().recipe.layers;
  assert.equal(after.find(layer => layer.id === "target").content.value, "Keep these words");
  assert.deepEqual(after.find(layer => layer.id === "target").placement.centre_mm, { x: 4, y: 7 });
  assert.deepEqual(after.find(layer => layer.id === "target").appearance, source.appearance);
  assert.equal(after.find(layer => layer.id === "target").opacity, 0.65);
  assert.deepEqual(after.find(layer => layer.id === "untouched").appearance, untouched.appearance);
  state().undo();
  assert.deepEqual(state().recipe.layers.find(layer => layer.id === "target").appearance, targetLayer.appearance);
  state().redo();
  assert.deepEqual(state().recipe.layers.find(layer => layer.id === "target").appearance, source.appearance);
});

test("copied zone appearances resolve only selected unlocked zone targets", () => {
  const recipe = {
    ...state().recipe,
    colour_locks: ["zone:locked"],
    zones: [newZone("source", "Source zone", "groups"), newZone("target", "Target zone", "groups"), newZone("locked", "Locked zone", "groups")],
  };
  const result = resolveBulkZoneStyleTargets("source", [
    target("zone", "source"), target("zone", "target"), target("zone", "locked"), target("part", "1"), target("zone", "missing"),
  ], recipe);
  assert.deepEqual(result.eligibleZoneIds, ["target"]);
  assert.deepEqual(result.excluded.map(item => item.reason), ["source_zone", "locked", "unsupported_target", "target_unavailable"]);
});

test("Paint Group style copy preserves target identity and members, clears child paint, and is undoable", () => {
  const recipe = {
    ...emptyRecipe(),
    colour_locks: ["group:locked", "part:5"],
    paint_groups: [
      { id: "source", name: "Source", members: [{ kind: "part", id: "0" }], colour_hex: "#AA3311" },
      { id: "target", name: "Keep target name", members: [{ kind: "part", id: "1" }, { kind: "layer", id: "text" }], gradient: { from: "#000000", to: "#FFFFFF", angle: 35, midpoint: 0.4 }, gradient_mode: "members" },
      { id: "locked", name: "Locked", members: [{ kind: "part", id: "2" }] },
      { id: "unstyled", name: "Unstyled", members: [{ kind: "part", id: "3" }] },
      { id: "hidden", name: "Hidden", members: [{ kind: "part", id: "4" }] },
      { id: "raster", name: "Raster", members: [{ kind: "layer", id: "raster-layer" }] },
      { id: "member-locked", name: "Member locked", members: [{ kind: "part", id: "5" }] },
    ],
    part_colours: { "1": "#FF0000" },
    layers: [
      { ...newTextLayer("text", 20, "Keep text"), appearance: { mode: "paint", finish_id: null, custom: { hex: "#00FF00", pantone: null } } },
      newTextLayer("raster-layer", 20, "Raster layer"),
    ],
  };
  const selection = [target("group", "source"), target("group", "target"), target("group", "locked"), target("group", "unstyled"), target("group", "hidden"), target("group", "raster"), target("group", "member-locked"), target("zone", "zone-a"), target("group", "missing")];
  const testParts = [0, 1, 2, 3, 4, 5].map(index => ({ index, name: `Part ${index}`, sourceIndex: index }));
  const result = resolveBulkPaintGroupStyleTargets("source", selection, recipe, testParts, [4], new Set(["raster-layer"]));
  assert.deepEqual(result.eligibleGroupIds, ["target", "unstyled"]);
  assert.deepEqual(result.excluded.map(item => item.reason), ["source_group", "locked", "hidden", "raster_ink", "locked", "unsupported_target", "target_unavailable"]);
  const overlapping = resolveBulkPaintGroupStyleTargets("source", [target("group", "source"), target("group", "target"), target("part", "1")], recipe, testParts);
  assert.deepEqual(overlapping.eligibleGroupIds, []);
  assert.deepEqual(overlapping.excluded.map(item => item.reason), ["source_group", "overlap", "unsupported_target"]);
  const unassignedSource = resolveBulkPaintGroupStyleTargets("unstyled", [target("group", "unstyled"), target("group", "target")], recipe, testParts);
  assert.deepEqual(unassignedSource.eligibleGroupIds, []);
  assert.deepEqual(unassignedSource.excluded.map(item => item.reason), ["source_group", "source_style_unassigned"]);
  state().initialize(recipe, "copy-paint-group-style-test");
  state().setPartsReport({ groups: testParts, totalFaces: 4, hasSourceAppearance: false, bounds: { minX: 0, maxX: 1, minY: 0, maxY: 1, minZ: 0, maxZ: 1 }, zoneFaces: [], overlaps: [] });
  state().select(target("group", "source"));
  state().select(target("group", "target"), true);
  state().applyPaintGroupStyleToSelection("source");
  const copied = state().recipe.paint_groups.find(group => group.id === "target");
  assert.equal(copied.name, "Keep target name");
  assert.deepEqual(copied.members, recipe.paint_groups[1].members);
  assert.equal(copied.colour_hex, "#AA3311");
  assert.equal(copied.gradient, undefined);
  assert.equal(copied.gradient_mode, undefined);
  assert.equal(state().recipe.part_colours?.["1"], undefined);
  assert.equal(state().recipe.layers[0].appearance.colour_hex, undefined);
  assert.deepEqual(state().recipe.layers[0].appearance.custom, { hex: "#00FF00", pantone: null }, "group fill preserves the member's material assignment");
  state().undo();
  assert.equal(state().recipe.paint_groups.find(group => group.id === "target").gradient.from, "#000000");
  assert.equal(state().recipe.part_colours["1"], "#FF0000");
  assert.deepEqual(state().recipe.layers[0].appearance.custom, { hex: "#00FF00", pantone: null });
  state().redo();
  assert.equal(state().recipe.paint_groups.find(group => group.id === "target").colour_hex, "#AA3311");
});

test("Paint Group gradient copy clones gradient values while preserving target membership", () => {
  const sourceGradient = { from: "#123456", to: "#ABCDEF", angle: 125, midpoint: 0.6, brightness: { from: -10, to: 15 } };
  const recipe = { ...emptyRecipe(), paint_groups: [
    { id: "source", name: "Source", members: [{ kind: "part", id: "0" }], gradient: sourceGradient, gradient_mode: "members" },
    { id: "target", name: "Target", members: [{ kind: "part", id: "1" }], colour_hex: "#FF0000" },
  ] };
  const copied = applyBulkPaintGroupStyle(recipe, "source", ["target"]);
  const targetGroup = copied.paint_groups.find(group => group.id === "target");
  assert.equal(targetGroup.name, "Target");
  assert.deepEqual(targetGroup.members, [{ kind: "part", id: "1" }]);
  assert.deepEqual(targetGroup.gradient, sourceGradient);
  assert.notEqual(targetGroup.gradient, sourceGradient);
  assert.notEqual(targetGroup.gradient.brightness, sourceGradient.brightness);
  assert.equal(targetGroup.gradient_mode, "members");
});

test("official finish applies atomically to all compatible Paint Group members and clears group overrides", () => {
  const recipe = {
    ...emptyRecipe(),
    paint_groups: [{ id: "gp", name: "Mixed group", members: [{ kind: "part", id: "1" }, { kind: "layer", id: "text" }], gradient: { from: "#000000", to: "#FFFFFF", angle: 0, midpoint: 0.5 } }],
    part_colours: { "1": "#FF0000" },
    layers: [{ ...newTextLayer("text", 20, "Keep material target"), appearance: { mode: "paint", finish_id: null, custom: { hex: "#00FF00", pantone: null } } }],
  };
  const parts = [0, 1, 2, 3].map(index => ({ index, name: `Part ${index}`, sourceIndex: index }));
  const selection = [target("group", "gp")];
  const finish = { id: "official-brass", processCode: "HP" };
  assert.deepEqual(resolveBulkFinishTargets(selection, finish, parts, [], recipe).eligible, selection);
  const guardedRecipe = {
    ...recipe,
    colour_locks: ["part:2"],
    hidden_groups: [3],
    layers: [...recipe.layers, newTextLayer("raster-layer", 20, "Raster")],
    paint_groups: [
      ...recipe.paint_groups,
      { id: "locked-group", name: "Locked", members: [{ kind: "part", id: "2" }] },
      { id: "hidden-group", name: "Hidden", members: [{ kind: "part", id: "3" }] },
      { id: "raster-group", name: "Raster", members: [{ kind: "layer", id: "raster-layer" }] },
      { id: "empty-group", name: "Empty", members: [] },
    ],
  };
  const guarded = resolveBulkFinishTargets(
    [target("group", "gp"), target("group", "locked-group"), target("group", "hidden-group"), target("group", "raster-group"), target("group", "empty-group"), target("group", "missing-group")],
    { id: "official-paint", processCode: "PAINT" }, parts, [3], guardedRecipe, new Set(["raster-layer"]),
  );
  assert.deepEqual(guarded.eligible, [target("group", "gp")]);
  assert.deepEqual(guarded.excluded.map(item => item.reason), ["locked", "hidden", "raster_ink", "target_unavailable", "target_unavailable"]);
  const overlap = resolveBulkFinishTargets([target("group", "gp"), target("part", "1")], finish, parts, [], recipe);
  assert.deepEqual(overlap.eligible, [target("part", "1")]);
  assert.deepEqual(overlap.excluded.map(item => item.reason), ["overlap"]);
  const fullZones = { ...recipe, zones: Array.from({ length: MAX_ZONES }, (_, index) => newZone(`z${index}`, `Zone ${index}`, "groups")) };
  assert.deepEqual(resolveBulkFinishTargets(selection, finish, parts, [], fullZones).excluded.map(item => item.reason), ["zone_capacity"]);

  state().initialize(recipe, "bulk-official-paint-group-test");
  state().setPartsReport({ groups: parts, totalFaces: 4, hasSourceAppearance: false, bounds: { minX: 0, maxX: 1, minY: 0, maxY: 1, minZ: 0, maxZ: 1 }, zoneFaces: [], overlaps: [] });
  state().select(target("group", "gp"));
  state().applyOfficialFinishToSelection(finish, []);
  const applied = state().recipe;
  const partZone = applied.zones.find(zone => zone.method === "groups" && zone.groups?.[0] === 1);
  assert.equal(partZone.appearance.finish_id, "official-brass");
  assert.equal(partZone.appearance.mode, "plated");
  assert.equal(applied.layers[0].appearance.finish_id, "official-brass");
  assert.equal(applied.layers[0].appearance.mode, "plated");
  assert.equal(applied.layers[0].appearance.custom, null);
  assert.equal(applied.paint_groups[0].colour_hex, undefined);
  assert.equal(applied.paint_groups[0].gradient, undefined);
  assert.equal(applied.paint_groups[0].gradient_mode, undefined);
  assert.equal(applied.part_colours, undefined);
  state().undo();
  assert.deepEqual(state().recipe.paint_groups[0], recipe.paint_groups[0]);
  assert.deepEqual(state().recipe.layers[0].appearance, recipe.layers[0].appearance);
  assert.equal(state().recipe.part_colours["1"], "#FF0000");
  state().redo();
  assert.equal(state().recipe.layers[0].appearance.finish_id, "official-brass");
  assert.equal(state().recipe.paint_groups[0].colour_hex, undefined);
});

test("zone style copy changes selected appearances only and preserves each zone's surface definition through undo and redo", () => {
  const source = { ...newZone("source", "Source zone", "groups"), groups: [1], appearance: { mode: "paint", finish_id: null, custom: { pantone: "123 C", hex: "#FFCC00" }, roughness_override: 0.66 } };
  const targetZone = { ...newZone("target", "Target zone", "groups"), groups: [2], appearance: { mode: "plated", finish_id: "old-finish", custom: null } };
  const untouched = { ...newZone("untouched", "Untouched zone", "plane"), appearance: { mode: "plated", finish_id: "other-finish", custom: null } };
  state().initialize({ ...emptyRecipe(), zones: [source, targetZone, untouched] }, "copy-zone-style-selection-test");
  state().select(target("zone", "source"));
  state().select(target("zone", "target"), true);
  state().applyZoneStyleToSelection("source");
  const after = state().recipe.zones;
  assert.deepEqual(after.find(zone => zone.id === "target").appearance, source.appearance);
  assert.deepEqual(after.find(zone => zone.id === "target").groups, [2]);
  assert.equal(after.find(zone => zone.id === "untouched").appearance.finish_id, "other-finish");
  state().undo();
  assert.deepEqual(state().recipe.zones.find(zone => zone.id === "target").appearance, targetZone.appearance);
  state().redo();
  assert.deepEqual(state().recipe.zones.find(zone => zone.id === "target").appearance, source.appearance);
});

test("bulk layer opacity previews compatible visible unlocked layers and applies as one undoable edit", () => {
  const recipe = {
    ...state().recipe,
    colour_locks: ["layer:locked"],
    layers: [
      { id: "text", kind: "text", visible: true, opacity: 1 },
      { id: "hidden", kind: "logo", visible: false, opacity: 1 },
      { id: "locked", kind: "text", visible: true, opacity: 1 },
      { id: "middle", kind: "text", visible: true, opacity: 1 },
      { id: "third", kind: "logo", visible: true, opacity: 1 },
    ],
  };
  state().initialize(recipe, "bulk-opacity-test");
  const selection = [target("layer", "third"), target("layer", "text"), target("layer", "middle"), target("layer", "hidden"), target("layer", "locked"), target("part", "1")];
  const resolution = resolveBulkLayerOpacityTargets(selection, state().recipe);
  assert.deepEqual(resolution.eligibleLayerIds, ["text", "middle", "third"]);
  assert.deepEqual(resolution.excluded.map(item => item.reason), ["hidden", "locked", "unsupported_target"]);
  assert.deepEqual(planLayerOpacityGradient(resolution.eligibleLayerIds, 0.2, 0.8), [
    { id: "text", opacity: 0.2 }, { id: "middle", opacity: 0.5 }, { id: "third", opacity: 0.8 },
  ]);
  assert.deepEqual(planLayerOpacityGradient(resolution.eligibleLayerIds, 0.2, 0.8, true), [
    { id: "third", opacity: 0.2 }, { id: "middle", opacity: 0.5 }, { id: "text", opacity: 0.8 },
  ]);
  state().select(target("layer", "text"));
  state().select(target("layer", "hidden"), true);
  state().select(target("layer", "locked"), true);
  state().select(target("layer", "middle"), true);
  state().select(target("layer", "third"), true);
  state().select(target("part", "1"), true);
  state().applyLayerOpacityGradientToSelection(0.2, 0.8);
  assert.equal(state().recipe.layers[0].opacity, 0.2);
  assert.equal(state().recipe.layers[1].opacity, 1);
  assert.equal(state().recipe.layers[2].opacity, 1);
  assert.equal(state().recipe.layers[3].opacity, 0.5);
  assert.equal(state().recipe.layers[4].opacity, 0.8);
  const restored = normalizeRecipe(JSON.parse(JSON.stringify(state().recipe)));
  assert.deepEqual(restored.layers.map(layer => layer.opacity ?? 1), [0.2, 1, 1, 0.5, 0.8]);
  state().undo();
  assert.equal(state().recipe.layers[0].opacity, 1);
  state().redo();
  assert.equal(state().recipe.layers[0].opacity, 0.2);
});

test("bulk opacity review excludes unavailable selected layers and ignores stale assignments", () => {
  const recipe = {
    ...emptyRecipe(),
    layers: [{ id: "live", kind: "text", visible: true, opacity: 1 }],
  };
  const selection = [target("layer", "removed"), target("layer", "live"), target("layer", "removed")];
  const resolution = resolveBulkLayerOpacityTargets(selection, recipe);

  assert.deepEqual(resolution.eligibleLayerIds, ["live"]);
  assert.deepEqual(resolution.excluded, [{ target: target("layer", "removed"), reason: "target_unavailable" }]);

  // A layer may disappear after a review is built. Applying its stale assignment
  // must not create it or affect any other layer.
  const applied = applyBulkLayerOpacity(recipe, [
    { id: "removed", opacity: 0.25 },
    { id: "live", opacity: 0.75 },
  ]);
  assert.deepEqual(applied.layers.map(layer => [layer.id, layer.opacity]), [["live", 0.75]]);
});

test("changing model format retains artwork layer selection and clears geometry-bound state", () => {
  const recipe = {
    ...emptyRecipe(),
    layers: ["text-a", "text-b"].map(id => ({ id, kind: "text", visible: true })),
    zones: [newZone("zone-a", "Face zone", "groups")],
  };
  state().initialize(recipe, "format-selection-test");
  state().setPartsReport({
    groups: groups.map(group => ({ ...group })), totalFaces: 40, hasSourceAppearance: false,
    bounds: { minX: 0, maxX: 1, minY: 0, maxY: 1, minZ: 0, maxZ: 1 }, zoneFaces: [], overlaps: [],
  });
  state().copyPartStyle(0);
  state().select(target("part", "1"));
  state().select(target("layer", "text-a"), true);
  state().select(target("zone", "zone-a"), true);
  state().select(target("layer", "text-b"), true);
  assert.ok(state().copiedPartStyle);

  state().clearGeometrySelections();
  assert.deepEqual(state().multiSelection, [target("layer", "text-a"), target("layer", "text-b")]);
  assert.deepEqual(state().selection, target("layer", "text-b"));
  assert.equal(state().copiedPartStyle, null);
  assert.equal(state().partStylePastedOn, null);
  assert.equal(state().partStylePastedCount, null);
  assert.equal(state().paintZoneId, null);
});

test("bulk discrete colour gradient uses OKLab, persists per-layer tints, and preserves finish materials", () => {
  const recipe = {
    ...emptyRecipe(),
    colour_locks: ["layer:locked"],
    layers: [
      { id: "text", kind: "text", visible: true, opacity: 1, appearance: { mode: "plated", finish_id: "official-finish", custom: null, gradient: { from: "#FFFFFF", to: "#000000", angle: 0, midpoint: 0.5 } } },
      { id: "hidden", kind: "logo", visible: false, opacity: 1 },
      { id: "locked", kind: "text", visible: true, opacity: 1 },
      { id: "middle", kind: "text", visible: true, opacity: 1 },
      { id: "third", kind: "logo", visible: true, opacity: 1 },
    ],
  };
  state().initialize(recipe, "bulk-colour-gradient-test");
  state().select(target("layer", "third"));
  state().select(target("layer", "text"), true);
  state().select(target("layer", "middle"), true);
  state().select(target("layer", "hidden"), true);
  state().select(target("layer", "locked"), true);
  const ordered = resolveBulkLayerOpacityTargets(state().multiSelection, state().recipe).eligibleLayerIds;
  const assignments = planLayerColourGradient(ordered, "#ff0000", "#0000ff");
  assert.deepEqual(ordered, ["text", "middle", "third"]);
  assert.equal(assignments[0].hex, "#FF0000");
  assert.equal(assignments[2].hex, "#0000FF");
  assert.equal(assignments[1].hex, interpolateColour("#FF0000", "#0000FF", 0.5).toUpperCase());
  assert.deepEqual(planLayerColourGradient(ordered, "#ff0000", "#0000ff", true).map(item => item.id), ["third", "middle", "text"]);
  state().applyLayerAppearanceAssignmentsToSelection(assignments);
  const valuesById = Object.fromEntries(state().recipe.layers.map(layer => [layer.id, layer.appearance?.colour_hex]));
  assert.equal(valuesById.text, "#FF0000");
  assert.equal(valuesById.middle, assignments[1].hex);
  assert.equal(valuesById.third, "#0000FF");
  assert.equal(valuesById.hidden, undefined);
  assert.equal(valuesById.locked, undefined);
  const textLayer = state().recipe.layers.find(layer => layer.id === "text");
  assert.equal(textLayer.appearance.mode, "plated");
  assert.equal(textLayer.appearance.finish_id, null);
  assert.deepEqual(textLayer.appearance.custom, { hex: "#FF0000", pantone: null });
  assert.equal(textLayer.appearance.source_finish_id, "official-finish");
  assert.equal(textLayer.appearance.source_finish_mode, "plated");
  assert.equal(textLayer.appearance.gradient, undefined);
  state().moveLayer(0, 2);
  assert.equal(state().recipe.layers.find(layer => layer.id === "text").appearance.colour_hex, "#FF0000");
  const restored = normalizeRecipe(JSON.parse(JSON.stringify(state().recipe)));
  assert.equal(restored.layers.find(layer => layer.id === "text").appearance.colour_hex, "#FF0000");
  assert.equal(restored.layers.find(layer => layer.id === "text").appearance.finish_id, null);
  assert.equal(restored.layers.find(layer => layer.id === "text").appearance.source_finish_id, "official-finish");
  state().undo();
  assert.equal(state().recipe.layers.find(layer => layer.id === "text").appearance.colour_hex, "#FF0000");
  state().undo();
  assert.equal(state().recipe.layers.find(layer => layer.id === "text").appearance.gradient.from, "#FFFFFF");
  state().redo();
  assert.equal(state().recipe.layers.find(layer => layer.id === "text").appearance.colour_hex, "#FF0000");
});

test("combined cross-layer colour and opacity gradients apply and undo as one transaction", () => {
  const recipe = {
    ...emptyRecipe(),
    layers: ["first", "middle", "last"].map((id, index) => ({
      id, kind: "text", visible: true, opacity: 1,
      appearance: { mode: "plated", finish_id: `finish-${index}`, custom: null },
    })),
  };
  state().initialize(recipe, "bulk-combined-gradient-test");
  for (const id of ["first", "middle", "last"]) state().select(target("layer", id), true);

  state().applyLayerAppearanceAssignmentsToSelection(planLayerColourGradient(["first", "middle", "last"], "#FF0000", "#0000FF"), 0.2, 0.8, false);
  const applied = state().recipe.layers;
  assert.deepEqual(applied.map(layer => layer.appearance.colour_hex), [
    "#FF0000", interpolateColour("#FF0000", "#0000FF", 0.5).toUpperCase(), "#0000FF",
  ]);
  assert.deepEqual(applied.map(layer => layer.opacity), [0.2, 0.5, 0.8]);
  assert.deepEqual(applied.map(layer => layer.appearance.finish_id), [null, null, null]);
  assert.deepEqual(applied.map(layer => layer.appearance.source_finish_id), ["finish-0", "finish-1", "finish-2"]);
  assert.deepEqual(applied.map(layer => layer.appearance.source_finish_mode), ["plated", "plated", "plated"]);
  assert.deepEqual(applied.map(layer => layer.appearance.custom?.hex), applied.map(layer => layer.appearance.colour_hex));

  state().undo();
  assert.deepEqual(state().recipe.layers.map(layer => layer.opacity), [1, 1, 1]);
  assert.deepEqual(state().recipe.layers.map(layer => layer.appearance.colour_hex), [undefined, undefined, undefined]);
  assert.deepEqual(state().recipe.layers.map(layer => layer.appearance.finish_id), ["finish-0", "finish-1", "finish-2"]);
  state().redo();
  assert.deepEqual(state().recipe.layers.map(layer => layer.opacity), [0.2, 0.5, 0.8]);
  assert.deepEqual(state().recipe.layers.map(layer => layer.appearance.colour_hex), applied.map(layer => layer.appearance.colour_hex));
});

test("tone and saturation gradients use OKLab, gamut-map outputs, and reverse independently", () => {
  const ids = ["first", "middle", "last"];
  const forward = planLayerToneSaturationGradient(ids, "#FF0000", 30, 70, 50, 150);
  assert.deepEqual(forward, [
    { id: "first", hex: "#5D0000" },
    { id: "middle", hex: "#BC0000" },
    { id: "last", hex: "#FF6553" },
  ]);
  assert.deepEqual(planLayerToneSaturationGradient(ids, "#FF0000", 30, 70, 50, 150, true, false), [
    { id: "first", hex: "#E37D6F" },
    { id: "middle", hex: "#BC0000" },
    { id: "last", hex: "#5D0000" },
  ]);
  assert.deepEqual(planLayerToneSaturationGradient(ids, "#FF0000", 30, 70, 50, 150, false, true), [
    { id: "first", hex: "#5D0000" },
    { id: "middle", hex: "#BC0000" },
    { id: "last", hex: "#E37D6F" },
  ]);
  assert.deepEqual(planLayerToneSaturationGradient(ids, "#FF0000", 30, 70, 50, 150).map(item => item.id), ids);
  assert.deepEqual(planLayerToneSaturationGradient(ids, "invalid", 30, 70, 50, 150), []);
});

test("custom layer assignments have no active CYC identity but render through the retained source", () => {
  const custom = { mode: "plated", finish_id: null, custom: { hex: "#B05134", pantone: null }, source_finish_id: "gold", source_finish_mode: "plated" };
  const official = { mode: "plated", finish_id: "gold", custom: null };
  assert.equal(appearanceKey(custom), appearanceKey(official));
  assert.equal(appearanceKey({ ...custom, mode: "paint" }), "custom:#B05134");
  assert.equal(appearanceKey({ ...custom, mode: "part", source_finish_id: undefined, source_finish_mode: undefined }), null, "inherited layers keep the part material");
  assert.equal(appearanceKey({ mode: "plated", finish_id: "gold", custom: null, source_finish_id: "stale", source_finish_mode: "plated" }), "plated:gold");
});

test("applying copied style to selected parts is one undoable recipe transaction", () => {
  state().setPartsReport({ groups: groups.map(group => ({ ...group, renderedMaterials: [{ colour: group.index === 0 ? "#FF0000" : "#0000FF" }] })), totalFaces: 40, hasSourceAppearance: false, bounds: { minX: 0, maxX: 1, minY: 0, maxY: 1, minZ: 0, maxZ: 1 }, zoneFaces: [], overlaps: [] });
  state().copyPartStyle(0);
  state().select(target("part", "0"));
  state().select(target("part", "1"), true);
  state().select(target("part", "2"), true);
  state().setHiddenGroups([2]);
  state().applyCopiedPartStyleToSelection();
  assert.deepEqual(state().recipe.part_colours, { "1": "#FF0000" });
  state().undo();
  assert.equal(state().recipe.part_colours, undefined);
  state().redo();
  assert.deepEqual(state().recipe.part_colours, { "1": "#FF0000" });
});

test("paint appearance preview accepts parts, printed text and zones but excludes raster ink and unavailable groups", () => {
  const recipe = {
    ...emptyRecipe(),
    layers: [
      { id: "text", kind: "text", relief: { type: "printed", depth_mm: 0, bevel_mm: 0 }, appearance: { mode: "part", finish_id: null, custom: null } },
      { id: "hidden-text", kind: "text", visible: false, appearance: { mode: "part", finish_id: null, custom: null } },
      { id: "raster", kind: "logo", relief: null, appearance: { mode: "part", finish_id: null, custom: null } },
    ],
    zones: [{ ...newZone("zone", "Zone", "groups"), groups: [2] }],
  };
  const resolution = resolveBulkFinishTargets(
    [target("part", "1"), target("layer", "text"), target("layer", "hidden-text"), target("layer", "raster"), target("zone", "zone"), target("group", "g")],
    { id: "paint-finish", processCode: "PAINT" }, groups, [], recipe, new Set(["raster"]),
  );
  assert.deepEqual(resolution.eligible, [target("part", "1"), target("layer", "text"), target("zone", "zone")]);
  assert.deepEqual(resolution.excluded.map(item => item.reason), ["hidden", "raster_ink", "target_unavailable"]);
});

test("bulk custom colour supports safe paint groups, preserves materials, and excludes hidden, locked, raster, or overlapping groups", () => {
  const recipe = {
    ...emptyRecipe(),
    colour_locks: ["part:3", "zone:locked-part-zone"],
    part_colours: { "1": "#112233" },
    layers: [
      { ...newTextLayer("text", 20, "Text"), appearance: { mode: "part", finish_id: null, custom: null, colour_hex: "#334455" } },
      { ...newTextLayer("hidden", 20, "Hidden"), visible: false },
      { ...newTextLayer("raster", 20, "Raster"), kind: "logo" },
    ],
    paint_groups: [
      { id: "safe", name: "Safe group", members: [{ kind: "part", id: "1" }, { kind: "layer", id: "text" }], gradient: { from: "#000000", to: "#FFFFFF", angle: 0, midpoint: 0.5 } },
      { id: "hidden", name: "Hidden group", members: [{ kind: "part", id: "2" }] },
      { id: "locked", name: "Locked group", members: [{ kind: "part", id: "3" }] },
      { id: "zone-locked", name: "Zone-locked group", members: [{ kind: "part", id: "0" }] },
      { id: "raster", name: "Raster group", members: [{ kind: "layer", id: "raster" }] },
    ],
    zones: [{ ...newZone("locked-part-zone", "Locked part zone", "groups"), groups: [0] }],
  };
  const customPaint = { id: "", processCode: "PAINT" };
  const safe = resolveBulkFinishTargets([target("group", "safe")], customPaint, groups, [], recipe, new Set(["raster"]), true);
  assert.deepEqual(safe.eligible, [target("group", "safe")]);
  const mixed = resolveBulkFinishTargets([
    target("group", "safe"), target("part", "1"), target("group", "hidden"),
    target("group", "locked"), target("group", "zone-locked"), target("group", "raster"), target("group", "missing"),
  ], customPaint, groups, [2], recipe, new Set(["raster"]), true);
  assert.deepEqual(mixed.eligible, [target("part", "1")]);
  assert.deepEqual(mixed.excluded.map(item => item.reason), ["overlap", "hidden", "locked", "locked", "raster_ink", "target_unavailable"]);
  const official = resolveBulkFinishTargets([target("group", "safe")], { id: "official-paint", processCode: "PAINT" }, groups, [], recipe, new Set(), true);
  assert.deepEqual(official.eligible, [target("group", "safe")], "an official finish is applied through the group's existing part and layer members");

  state().initialize(recipe, "bulk-group-colour-test");
  state().setPartsReport({ groups, totalFaces: 4, hasSourceAppearance: false, bounds: { minX: 0, maxX: 1, minY: 0, maxY: 1, minZ: 0, maxZ: 1 }, zoneFaces: [], overlaps: [] });
  state().select(target("group", "safe"));
  state().applyCustomColourToSelection({ hex: "#AABBCC", pantone: "123 C" }, []);
  const applied = state().recipe;
  const safeGroup = applied.paint_groups.find(group => group.id === "safe");
  assert.equal(safeGroup.colour_hex, "#AABBCC");
  assert.equal(safeGroup.gradient, undefined);
  assert.equal(applied.part_colours, undefined, "group tint replaces member-level tint");
  assert.equal(applied.layers.find(layer => layer.id === "text").appearance.colour_hex, undefined);
  assert.equal(applied.layers.find(layer => layer.id === "text").appearance.finish_id, null, "member material identity is retained");
  state().undo();
  assert.equal(state().recipe.paint_groups.find(group => group.id === "safe").gradient.from, "#000000");
  assert.equal(state().recipe.part_colours["1"], "#112233");
  state().redo();
  assert.equal(state().recipe.paint_groups.find(group => group.id === "safe").colour_hex, "#AABBCC");
});

test("official finish assignment preserves catalogue identity and is one undoable mixed-target transaction", () => {
  const recipe = {
    ...emptyRecipe(),
    layers: [{ id: "text", kind: "text", relief: { type: "emboss", depth_mm: 0.3, bevel_mm: 0.05 }, appearance: { mode: "paint", finish_id: null, custom: { hex: "#FF0000", pantone: null }, source_finish_id: "old-source", source_finish_mode: "paint", colour_hex: "#FF0000" } }],
    zones: [{ ...newZone("existing", "Existing", "groups"), groups: [2], appearance: { mode: "paint", finish_id: null, custom: { hex: "#FF0000", pantone: null } } }],
  };
  state().initialize(recipe, "bulk-official-finish-test");
  state().setPartsReport({ groups: groups.map(group => ({ ...group })), totalFaces: 40, hasSourceAppearance: false, bounds: { minX: 0, maxX: 1, minY: 0, maxY: 1, minZ: 0, maxZ: 1 }, zoneFaces: [], overlaps: [] });
  state().select(target("layer", "text"));
  state().select(target("zone", "existing"), true);
  state().select(target("part", "1"), true);
  state().applyOfficialFinishToSelection({ id: "official-gold-id", processCode: "HP" }, []);
  const applied = state().recipe;
  assert.equal(applied.layers[0].appearance.finish_id, "official-gold-id");
  assert.equal(applied.layers[0].appearance.custom, null);
  assert.equal(applied.layers[0].appearance.source_finish_id, undefined);
  assert.equal(applied.layers[0].appearance.source_finish_mode, undefined);
  assert.equal(applied.layers[0].appearance.colour_hex, undefined);
  assert.equal(applied.layers[0].appearance.custom, null, "choosing an official preset replaces the custom tint");
  assert.equal(applied.layers[0].appearance.mode, "plated");
  assert.equal(applied.zones.find(zone => zone.id === "existing").appearance.finish_id, "official-gold-id");
  assert.equal(applied.zones.find(zone => zone.groups?.[0] === 1).appearance.finish_id, "official-gold-id");
  const restored = normalizeRecipe(JSON.parse(JSON.stringify(applied)));
  assert.equal(restored.layers[0].appearance.finish_id, "official-gold-id");
  assert.equal(restored.zones.find(zone => zone.groups?.[0] === 1).appearance.finish_id, "official-gold-id");
  state().undo();
  assert.equal(state().recipe.layers[0].appearance.finish_id, null);
  assert.equal(state().recipe.zones.some(zone => zone.groups?.[0] === 1), false);
  state().redo();
  assert.equal(state().recipe.layers[0].appearance.finish_id, "official-gold-id");
});

test("custom colour batch clears official finish identity and undoes as one mixed-target edit", () => {
  const recipe = {
    ...emptyRecipe(),
    layers: [{ id: "text", kind: "text", relief: { type: "emboss", depth_mm: 0.3, bevel_mm: 0.05 }, appearance: { mode: "plated", finish_id: "official-id", custom: null } }],
    zones: [{ ...newZone("zone", "Zone", "groups"), groups: [2], appearance: { mode: "plated", finish_id: "official-id", custom: null } }],
  };
  state().initialize(recipe, "bulk-custom-colour-test");
  state().setPartsReport({ groups: groups.map(group => ({ ...group })), totalFaces: 40, hasSourceAppearance: false, bounds: { minX: 0, maxX: 1, minY: 0, maxY: 1, minZ: 0, maxZ: 1 }, zoneFaces: [], overlaps: [] });
  state().select(target("layer", "text"));
  state().select(target("zone", "zone"), true);
  state().select(target("part", "1"), true);
  state().applyCustomColourToSelection({ hex: "#CC2233", pantone: "185 C" }, []);
  const applied = state().recipe;
  assert.equal(applied.layers[0].appearance.finish_id, null);
  assert.deepEqual(applied.layers[0].appearance.custom, { hex: "#CC2233", pantone: "185 C" });
  assert.equal(applied.layers[0].appearance.source_finish_id, "official-id");
  assert.equal(applied.layers[0].appearance.source_finish_mode, "plated");
  assert.equal(applied.zones.find(zone => zone.id === "zone").appearance.finish_id, null);
  assert.equal(applied.zones.find(zone => zone.groups?.[0] === 1).appearance.finish_id, null);
  const restored = normalizeRecipe(JSON.parse(JSON.stringify(applied)));
  assert.deepEqual(restored.layers[0].appearance.custom, { hex: "#CC2233", pantone: "185 C" });
  assert.equal(restored.layers[0].appearance.finish_id, null);
  assert.equal(restored.layers[0].appearance.source_finish_id, "official-id");
  state().undo();
  assert.equal(state().recipe.layers[0].appearance.finish_id, "official-id");
  assert.equal(state().recipe.zones.some(zone => zone.groups?.[0] === 1), false);
  state().redo();
  assert.deepEqual(state().recipe.layers[0].appearance.custom, { hex: "#CC2233", pantone: "185 C" });
});
