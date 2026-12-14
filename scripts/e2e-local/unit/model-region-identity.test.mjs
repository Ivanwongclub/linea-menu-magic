import { test } from "node:test";
import assert from "node:assert/strict";
import { mapLegacyIndexValues, modelRegionId } from "../../../src/features/editor/lib/modelRegionIdentity.ts";

const glb = {
  kind: "glb-primitive",
  nodePath: [0, 2, 1],
  primitiveIndex: 0,
  materialSlot: 1,
  sourceFaceRuns: [120, 24, 148, 24],
};

test("region ID is deterministic for an immutable revision, topology and GLB locator", async () => {
  const input = { assetRevisionId: "sha256:abc123", topologyVersion: "gltf-r162-v1", locator: glb };
  assert.equal(await modelRegionId(input), await modelRegionId(structuredClone(input)));
  assert.match(await modelRegionId(input), /^region-v1:[a-f0-9]{64}$/);
});

test("region ID changes when asset revision, topology version or source locator changes", async () => {
  const base = { assetRevisionId: "asset-a", topologyVersion: "parser-1", locator: glb };
  const id = await modelRegionId(base);
  assert.notEqual(await modelRegionId({ ...base, assetRevisionId: "asset-b" }), id);
  assert.notEqual(await modelRegionId({ ...base, topologyVersion: "parser-2" }), id);
  assert.notEqual(await modelRegionId({ ...base, locator: { ...glb, materialSlot: 0 } }), id);
  assert.notEqual(await modelRegionId({ ...base, locator: { ...glb, sourceFaceRuns: [121, 24, 149, 24] } }), id);
});

test("OBJ and STL locators require importer-specific deterministic source coordinates", async () => {
  const revision = { assetRevisionId: "asset", topologyVersion: "topology-1" };
  const obj = await modelRegionId({ ...revision, locator: { kind: "obj-material-region", objectPath: [0, 3], groupPath: [2], regionIndex: 1, sourceFaceRuns: [10, 2, 16, 2] } });
  const stl = await modelRegionId({ ...revision, locator: { kind: "stl-component", geometryFingerprint: "sha256:component", duplicateOrdinal: 0, sourceFaceRuns: [10, 2, 16, 2] } });
  const duplicateStl = await modelRegionId({ ...revision, locator: { kind: "stl-component", geometryFingerprint: "sha256:component", duplicateOrdinal: 1, sourceFaceRuns: [12, 4] } });
  assert.notEqual(obj, stl);
  assert.notEqual(stl, duplicateStl);
});

test("region identity rejects missing revision and invalid importer coordinates", async () => {
  await assert.rejects(modelRegionId({ assetRevisionId: "", topologyVersion: "v1", locator: glb }), /assetRevisionId/);
  await assert.rejects(modelRegionId({ assetRevisionId: "asset", topologyVersion: "", locator: glb }), /topologyVersion/);
  await assert.rejects(modelRegionId({ assetRevisionId: "asset", topologyVersion: "v1", locator: { ...glb, nodePath: [0, -1] } }), /nodePath/);
  await assert.rejects(modelRegionId({ assetRevisionId: "asset", topologyVersion: "v1", locator: { ...glb, sourceFaceRuns: [120, 2, 121, 1] } }), /disjoint/);
  await assert.rejects(modelRegionId({ assetRevisionId: "asset", topologyVersion: "v1", locator: { ...glb, sourceFaceRuns: [120, 2, 122, 1] } }), /canonical/);
});

test("legacy map preserves unambiguous aliases and reports missing indices", () => {
  const result = mapLegacyIndexValues({ "2": "#FF0000", "7": "#00FF00", "99": "#0000FF" }, [
    { legacyIndex: 2, regionId: `region-v1:${"a".repeat(64)}`, sourceFaceRuns: [0, 20] },
    { legacyIndex: 7, regionId: `region-v1:${"b".repeat(64)}`, sourceFaceRuns: [20, 15] },
  ]);
  assert.deepEqual(result, {
    values: { [`region-v1:${"a".repeat(64)}`]: "#FF0000", [`region-v1:${"b".repeat(64)}`]: "#00FF00" },
    unmappedLegacyIndices: [99],
    conflicts: [],
  });
});

test("many-to-one legacy aliases require identical values and never choose a winner", () => {
  const aliases = [
    { legacyIndex: 3, regionId: `region-v1:${"c".repeat(64)}`, sourceFaceRuns: [0, 10] },
    { legacyIndex: 4, regionId: `region-v1:${"c".repeat(64)}`, sourceFaceRuns: [10, 10] },
    { legacyIndex: 5, regionId: `region-v1:${"d".repeat(64)}`, sourceFaceRuns: [20, 10] },
    { legacyIndex: 6, regionId: `region-v1:${"d".repeat(64)}`, sourceFaceRuns: [30, 10] },
  ];
  const result = mapLegacyIndexValues({
    "3": { from: "#111111", to: "#EEEEEE" },
    "4": { to: "#EEEEEE", from: "#111111" },
    "5": { roughness: 0.2, metalness: 0.6 },
    "6": { roughness: 0.8, metalness: 0.6 },
  }, aliases);
  assert.deepEqual(result.values, { [`region-v1:${"c".repeat(64)}`]: { from: "#111111", to: "#EEEEEE" } });
  assert.deepEqual(result.conflicts, [{ regionId: `region-v1:${"d".repeat(64)}`, legacyIndices: [5, 6] }]);
  assert.deepEqual(result.unmappedLegacyIndices, []);
});

test("legacy alias list rejects duplicate source indices", () => {
  assert.throws(() => mapLegacyIndexValues({ "1": "x" }, [
    { legacyIndex: 1, regionId: `region-v1:${"e".repeat(64)}`, sourceFaceRuns: [0, 1] },
    { legacyIndex: 1, regionId: `region-v1:${"f".repeat(64)}`, sourceFaceRuns: [1, 1] },
  ]), /Duplicate legacy index alias/);
});

test("legacy adapter rejects malformed numeric keys instead of silently losing values", () => {
  assert.throws(() => mapLegacyIndexValues({ "01": "#FF0000" }, []), /Invalid legacy part index/);
  assert.throws(() => mapLegacyIndexValues({ "9007199254740992": "#FF0000" }, []), /Invalid legacy part index/);
});
