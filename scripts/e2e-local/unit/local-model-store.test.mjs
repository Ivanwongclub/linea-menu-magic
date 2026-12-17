// Drive the real Zustand store: importing a temporary OBJ/STL must never
// borrow another model's face indices or overwrite the catalogue draft.
// Run: node --experimental-strip-types --test scripts/e2e-local/unit/local-model-store.test.mjs
import { afterEach, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { useEditorStore } from "../../../src/features/editor/store/useEditorStore.ts";
import { emptyRecipe, newTextLayer, newZone, normalizeRecipe } from "../../../src/features/editor/lib/recipe.ts";

const state = () => useEditorStore.getState();
const logo = (name) => ({ filename: `${name}.svg`, mimeType: "image/svg+xml", svg: `<svg id="${name}"/>` });
const frame = { productKey: "catalogue.obj", transform: { quaternion: [0, 0, 0, 1], scale: 1, offset: [1, 2, 3] }, markedGlyphCentres: [[1, 2]] };
const report = { groups: [{ index: 0, name: "Body", faces: 2, visible: true }], bounds: { minX: 0, maxX: 10, minY: 0, maxY: 10, minZ: 0, maxZ: 1 }, zoneFaces: [1], overlaps: [], totalFaces: 2 };
let revoked;

test('appearance choice survives stored-recipe normalization', () => {
  for (const mode of ['source', 'finish', 'colour']) {
    const recipe = emptyRecipe();
    recipe.view.model_appearance_mode = mode;
    assert.equal(normalizeRecipe(recipe).view.model_appearance_mode, mode);
  }
});

test('hovering a part previews it without changing selection, recipe or undo history', () => {
  state().select({ kind: 'part', id: '0' });
  const original = catalogueState();
  state().setHoveredPart(2);
  assert.equal(state().hoveredPartIndex, 2);
  assert.deepEqual(catalogueState(), original);
  state().setHoveredPart(null);
  assert.deepEqual(catalogueState(), original);
  assert.equal(state().hoveredPartIndex, null);
});

test('committing a selection clears the transient preview and retains the chosen part', () => {
  state().setHoveredPart(1);
  state().select({ kind: 'part', id: '1' });
  assert.equal(state().hoveredPartIndex, null);
  assert.deepEqual(state().selection, { kind: 'part', id: '1' });
});

test('hiding a hovered part and starting a paint operation clear its preview', () => {
  state().setHoveredPart(2);
  state().toggleHiddenGroup(2);
  assert.equal(state().hoveredPartIndex, null);
  state().setHoveredPart(1);
  state().setHiddenGroups([1, 2]);
  assert.equal(state().hoveredPartIndex, null);
  state().setHoveredPart(0);
  state().setPaintZone('zone');
  assert.equal(state().hoveredPartIndex, null);
});

test('alternate model part visibility is isolated from the saved recipe and expands disconnected STL pieces', () => {
  state().initialize(emptyRecipe(), 'preview-parts');
  const parts = [
    { index: 2, sourceIndex: 0, name: 'Piece 1', faces: 1, visible: true },
    { index: 3, sourceIndex: 0, name: 'Piece 2', faces: 1, visible: true },
    { index: 1, sourceIndex: 1, name: 'Other', faces: 1, visible: true },
  ];
  state().setPartsReport({ ...report, groups: parts });
  state().toggleHiddenGroup(0, true);
  assert.deepEqual(state().previewHiddenParts, [2, 3]);
  assert.deepEqual(state().recipe.hidden_groups ?? [], []);
  state().resetPreviewParts();
  state().setPartsReport({ ...report, groups: parts });
  state().isolatePart(2, true);
  assert.deepEqual(state().previewHiddenParts, [1, 3]);
  assert.deepEqual(state().recipe.hidden_groups ?? [], []);
  state().resetPreviewParts();
});

test('hover never carries across imported files, restored catalogue models or loaded versions', () => {
  state().setHoveredPart(2);
  state().setLocalModel({ url: 'blob:hover-test', name: 'preview.obj' });
  assert.equal(state().hoveredPartIndex, null);
  state().setHoveredPart(1);
  state().setLocalModel(null);
  assert.equal(state().hoveredPartIndex, null);
  state().setHoveredPart(0);
  state().loadRecipe(emptyRecipe());
  assert.equal(state().hoveredPartIndex, null);
  state().setHoveredPart(3);
  state().initialize(emptyRecipe(), 'next-product');
  assert.equal(state().hoveredPartIndex, null);
});

test('source appearance can be overridden and undone, and companion URLs are released with the model', () => {
  state().setLocalModel({url:'blob:source-obj',name:'source.obj',materialText:'newmtl Red\nKd 1 0 0',resourceUrls:['blob:source-texture'],hasSourceAppearance:true});
  assert.equal(state().localModel.appearanceMode,'source');
  state().setLocalAppearanceMode('colour');
  assert.equal(state().localModel.appearanceMode,'colour');
  state().undo();
  assert.equal(state().localModel.appearanceMode,'source');
  state().setLocalModel(null);
  assert.ok(revoked.includes('blob:source-obj'));
  assert.ok(revoked.includes('blob:source-texture'));
});

test('supplementing local OBJ materials retains geometry, design edits, selection and the catalogue snapshot', () => {
  state().setLocalModel({ url: 'blob:original', name: 'model.obj' });
  state().addLayer(newTextLayer('test-layer', 20, 'Test'));
  state().setHiddenGroups([1]);
  state().select({ kind: 'part', id: '0' });
  const before = state();
  const materials = { modelUrl: 'blob:original', materialText: 'newmtl Body\nKd 1 0 0', resourceUrls: ['blob:material-image'], files: [], warnings: [] };
  state().setModelMaterialOverride(materials);
  assert.equal(state().localModel.url, before.localModel.url);
  assert.equal(state().localModel.appearanceMode, 'source');
  assert.deepEqual(state().recipe.layers, before.recipe.layers);
  assert.deepEqual(state().recipe.hidden_groups, before.recipe.hidden_groups);
  assert.deepEqual(state().selection, before.selection);
  assert.equal(state().localCatalogueSnapshot, before.localCatalogueSnapshot);
  assert.ok(!revoked.includes('blob:original'));
  state().setLocalModel(null);
  assert.equal(state().modelMaterialOverride, null);
  assert.ok(revoked.includes('blob:material-image'));
});

test('catalogue MTL supplements stay temporary and release resources when changing products', () => {
  const before = state().recipe;
  state().setModelMaterialOverride({ modelUrl: 'https://example.test/model.obj', materialText: 'newmtl Body', resourceUrls: ['blob:old-image'], files: [], warnings: [] });
  assert.equal(state().localModel, null);
  assert.equal(state().recipe.view.model_appearance_mode, 'source');
  assert.equal(state().recipe.layers, before.layers);
  state().setModelMaterialOverride({ modelUrl: 'https://example.test/model.obj', materialText: 'newmtl Body', resourceUrls: ['blob:new-image'], files: [], warnings: [] });
  assert.ok(revoked.includes('blob:old-image'));
  state().initialize(emptyRecipe(), 'next-product');
  assert.equal(state().modelMaterialOverride, null);
  assert.ok(revoked.includes('blob:new-image'));
});

beforeEach(() => {
  state().initialize(emptyRecipe(), "test:empty");
  state().setPendingLogos({});
  revoked = [];
  mock.method(URL, "revokeObjectURL", (url) => revoked.push(url));
});
afterEach(() => {
  state().initialize(emptyRecipe(), "test:cleanup");
  mock.restoreAll();
});

function catalogueState() {
  const { recipe, checkpoint, past, future, versionContext, pastVersionContexts, futureVersionContexts, checkpointVersionContext, selection, multiSelection, pendingLogos, flushSeq } = state();
  return { recipe, checkpoint, past, future, versionContext, pastVersionContexts, futureVersionContexts, checkpointVersionContext, selection, multiSelection, pendingLogos, flushSeq };
}

function populatedCatalogue() {
  const recipe = emptyRecipe();
  recipe.size_variant_id = "catalogue-size";
  recipe.finish_id = "catalogue-finish";
  recipe.colour_id = "catalogue-colour";
  recipe.view = { ruler: true, original_lettering: true };
  recipe.layers = [newTextLayer("catalogue-brand", 20, "Original")];
  recipe.hidden_groups = [1, 5];
  recipe.zones = [{ ...newZone("catalogue-zone", "Rim", "groups"), groups: [2], faces: [50, 10] }];
  state().initialize(recipe, "design:catalogue");
  state().beginDrag();
  state().endDrag();
  state().setFinishId("catalogue-finish-2");
  state().setColourId("catalogue-colour-2");
  state().undo();
  state().updateLayer("catalogue-brand", { content: { value: "Uncommitted original" } });
  state().setPendingLogos({ "catalogue-brand": logo("catalogue") });
  state().setPaintZone("catalogue-zone");
  state().select({ kind: "layer", id: "catalogue-brand" });
  state().setModelFrame(frame);
  state().setModelSizeMm(20);
  state().setPartsReport(report);
  state().beginDrag();
  return structuredClone(catalogueState());
}

function assertModelStateReset(expectedSelection = null) {
  assert.equal(state().modelFrame, null);
  assert.equal(state().modelSizeMm, null);
  assert.equal(state().partsReport, null);
  assert.deepEqual(state().selection, expectedSelection);
  assert.equal(state().paintZoneId, null);
  assert.equal(state().dragging, false);
}

test("first import isolates layers, source-face zones, hidden parts, appearance and undo history; only ruler carries over", () => {
  const original = populatedCatalogue();
  assert.ok(original.past.length && original.future.length, "fixture has both undo and redo history");
  assert.notDeepEqual(original.recipe, original.checkpoint, "fixture also has an uncommitted edit");
  state().setLocalModel({ url: "blob:local-a", name: "MO06.obj" });

  const expected = emptyRecipe();
  expected.view.ruler = true;
  assert.deepEqual(state().recipe, expected);
  assert.deepEqual(state().past, []);
  assert.deepEqual(state().future, []);
  assert.equal(state().checkpoint, state().recipe);
  assert.deepEqual(state().pendingLogos, {});
  assert.deepEqual(state().localModel, { url: "blob:local-a", name: "MO06.obj", appearanceMode: "finish" });
  assert.deepEqual(state().localCatalogueSnapshot, original);
  assert.equal(state().hydratedFor, "design:catalogue");
  assertModelStateReset();
  assert.deepEqual(revoked, []);
});

test("clearing a local file restores the full catalogue history, live edit, selection and pending logo files", () => {
  const original = populatedCatalogue();
  state().setLocalModel({ url: "blob:local-a", name: "new-model.obj" });
  state().addLayer(newTextLayer("local-brand", 30, "Local"), logo("local"));
  state().addZone({ ...newZone("local-zone", "Local rim", "groups"), groups: [0] });
  state().setHiddenGroups([0]);
  state().setFinishId("local-gold");
  state().setColourId("local-red");
  state().setRuler(false);
  state().endDrag();
  state().setModelFrame({ ...frame, productKey: "blob:local-a" });
  state().setModelSizeMm(30);
  state().setPartsReport(report);
  state().setPaintZone("local-zone");
  state().beginDrag();
  state().setLocalModel(null);

  assert.deepEqual(catalogueState(), original, "all local edits are discarded, including local undo/redo state");
  assert.equal(state().localModel, null);
  assert.equal(state().localCatalogueSnapshot, null);
  assert.equal(state().hydratedFor, "design:catalogue");
  assertModelStateReset(original.selection);
  assert.deepEqual(revoked, ["blob:local-a"]);
});

test("a second import retains the first catalogue snapshot and starts another clean local recipe", () => {
  const original = populatedCatalogue();
  state().setLocalModel({ url: "blob:local-a", name: "first.obj" });
  const snapshot = state().localCatalogueSnapshot;
  state().setLocalAppearanceMode("colour");
  state().setColourId("local-blue");
  state().setHiddenGroups([0]);
  state().addLayer(newTextLayer("local-brand", 10, "First local"), logo("local"));
  state().setRuler(false);
  state().setPartsReport(report);
  state().setModelFrame(frame);
  state().setModelSizeMm(10);
  state().setPaintZone("local-zone");
  state().beginDrag();
  state().setLocalModel({ url: "blob:local-b", name: "second.stl" });

  assert.equal(state().localCatalogueSnapshot, snapshot, "repeated imports never snapshot the previous local file");
  assert.deepEqual(state().localCatalogueSnapshot, original);
  assert.deepEqual(state().recipe, emptyRecipe(), "only the most recent ruler setting carries over");
  assert.deepEqual(state().localModel, { url: "blob:local-b", name: "second.stl", appearanceMode: "finish" });
  assert.deepEqual(state().past, []);
  assert.deepEqual(state().future, []);
  assert.deepEqual(state().pendingLogos, {});
  assertModelStateReset();
  assert.deepEqual(revoked, ["blob:local-a"]);
  state().setLocalModel(null);
  assert.deepEqual(catalogueState(), original);
  assert.deepEqual(revoked, ["blob:local-a", "blob:local-b"]);
});

test("local finish and colour changes undo their mode and selection in one step without touching catalogue state", () => {
  const initial = state();
  state().setLocalAppearanceMode("colour");
  assert.equal(state(), initial, "changing a local-only control outside an import is a no-op");
  populatedCatalogue();
  state().setLocalModel({ url: "blob:local-a", name: "first.obj" });
  const snapshot = state().localCatalogueSnapshot;
  state().setFinishId("nickel");
  const beforeColour = state().recipe;
  const previousSteps = state().past.length;
  state().setColourId("local-red");
  assert.equal(state().localModel.appearanceMode, "colour");
  assert.equal(state().recipe.view.local_appearance_mode, "colour");
  assert.equal(state().past.length, previousSteps + 1, "colour and mode form one edit");
  state().undo();
  assert.deepEqual(state().recipe, beforeColour);
  assert.equal(state().localModel.appearanceMode, "finish");
  state().redo();
  assert.equal(state().recipe.colour_id, "local-red");
  assert.equal(state().localModel.appearanceMode, "colour");

  state().setFinishId("nickel");
  assert.equal(state().localModel.appearanceMode, "finish", "choosing the same finish still switches mode");
  state().undo();
  assert.equal(state().localModel.appearanceMode, "colour");

  state().setLocalAppearanceMode("finish");
  state().undo();
  assert.equal(state().localModel.appearanceMode, "colour", "mode buttons participate in undo");
  state().redo();
  assert.deepEqual(state().localModel, { url: "blob:local-a", name: "first.obj", appearanceMode: "finish" });
  assert.equal(state().localCatalogueSnapshot, snapshot);
  assert.equal(snapshot.recipe.view.local_appearance_mode, undefined, "local-only mode never changes the protected recipe");
  assert.deepEqual(revoked, []);
});

test("loading a local recipe synchronizes appearance mode and retains undo to the prior mode", () => {
  state().setLocalModel({ url: "blob:local-a", name: "first.obj" });
  const loaded = emptyRecipe();
  loaded.view.local_appearance_mode = "colour";
  loaded.colour_id = "local-red";
  state().loadRecipe(loaded);
  assert.equal(state().localModel.appearanceMode, "colour");
  state().undo();
  assert.equal(state().localModel.appearanceMode, "finish", "older recipes default to finish mode");
  state().redo();
  assert.equal(state().localModel.appearanceMode, "colour");
});

test("loading and leaving a saved version keeps its render context aligned with recipe Undo/Redo", () => {
  state().addLayer(newTextLayer('live-layer', 10, 'Live'));
  const liveRecipe = state().recipe;
  const snapshot = {
    snapshot_version: 2,
    saved_at: '2026-12-05T00:00:00.000Z',
    product: { id: 'product-1', slug: 'button', name: 'Button', item_code: 'BTN', is_metal: true },
    finish: null,
    size_variant: null,
    colour: null,
    model: { storage_path: 'models/product-1/old.obj', sha256: 'a'.repeat(64), scale_factor: 1, scale_status: 'confirmed', scale_reference_variant_id: null, scale_reference_size_primary_mm: null, branding_group_indices: [] },
  };
  const savedRecipe = emptyRecipe();
  savedRecipe.size_variant_id = null;
  state().loadVersion(savedRecipe, snapshot, 'version-1');
  assert.equal(state().versionContext, snapshot);
  assert.equal(state().recipe.source_version_id, 'version-1');
  state().undo();
  assert.equal(state().versionContext, null);
  assert.deepEqual(state().recipe, liveRecipe);
  state().redo();
  assert.equal(state().versionContext, snapshot);
  assert.deepEqual(state().recipe, { ...savedRecipe, source_version_id: 'version-1' });

  state().clearVersionContext();
  assert.equal(state().versionContext, null);
  assert.equal(state().recipe.source_version_id, undefined);
  state().undo();
  assert.equal(state().versionContext, snapshot, 'Undo returns to the pinned historical model');
  assert.equal(state().recipe.source_version_id, 'version-1');
  state().redo();
  assert.equal(state().versionContext, null, 'Redo returns to the live product binding');
  assert.equal(state().recipe.source_version_id, undefined);
});

test("initializing another product discards the local snapshot and all geometry state without leaking local logos", () => {
  populatedCatalogue();
  state().setLocalModel({ url: "blob:local-a", name: "first.obj" });
  state().addLayer(newTextLayer("local-brand", 10, "Temporary"), logo("local"));
  state().setPartsReport(report);
  state().setModelFrame(frame);
  state().setModelSizeMm(10);
  state().setPaintZone("local-zone");
  state().beginDrag();
  const incoming = emptyRecipe();
  incoming.layers = [newTextLayer("incoming-brand", 15, "Next product")];
  // Mirrors EditorNewPage: stage the incoming draft's files before initialize.
  state().setPendingLogos({ "local-brand": logo("local"), "incoming-brand": logo("incoming") });
  state().initialize(incoming, "design:incoming");

  assert.equal(state().recipe, incoming);
  assert.equal(state().checkpoint, incoming);
  assert.deepEqual(state().past, []);
  assert.deepEqual(state().future, []);
  assert.equal(state().localModel, null);
  assert.equal(state().localCatalogueSnapshot, null);
  assert.equal(state().hydratedFor, "design:incoming");
  assert.equal(state().flushSeq, 0);
  assert.deepEqual(state().pendingLogos, { "incoming-brand": logo("incoming") });
  assertModelStateReset();
  assert.deepEqual(revoked, ["blob:local-a"]);
  state().setLocalModel(null);
  assert.equal(state().recipe, incoming, "clear can never resurrect a previous product after initialize");
  assert.deepEqual(revoked, ["blob:local-a"]);
});

test("blob URLs are revoked only when replaced, cleared or discarded by initialize", () => {
  state().setLocalModel({ url: "blob:local-a", name: "first.obj" });
  state().setLocalModel({ url: "blob:local-a", name: "same-url.obj" });
  assert.deepEqual(revoked, [], "re-importing the same URL must not invalidate the live model");
  state().setLocalModel({ url: "blob:local-b", name: "second.obj" });
  state().setLocalModel(null);
  state().setLocalModel(null);
  state().setLocalModel({ url: "blob:local-c", name: "third.obj" });
  state().initialize(emptyRecipe(), "design:next");
  assert.deepEqual(revoked, ["blob:local-a", "blob:local-b", "blob:local-c"]);
});

test("leaving a local preview restores the catalogue multi-selection", () => {
  populatedCatalogue();
  state().select({ kind: "zone", id: "catalogue-zone" }, true);
  const before = structuredClone(state().multiSelection);
  assert.equal(before.length, 2);
  state().setLocalModel({ url: "blob:preview", name: "test.obj" });
  assert.deepEqual(state().multiSelection, []);
  state().setLocalModel(null);
  assert.deepEqual(state().multiSelection, before);
  assert.deepEqual(state().selection, before.at(-1));
});
