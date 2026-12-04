import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { resolveBulkPartStyleTargets } from "../../../src/features/editor/lib/bulkAppearance.ts";
import { emptyRecipe, newZone } from "../../../src/features/editor/lib/recipe.ts";
import { MAX_ZONES } from "../../../src/features/editor/lib/shaderPatch.ts";
import { useEditorStore } from "../../../src/features/editor/store/useEditorStore.ts";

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
