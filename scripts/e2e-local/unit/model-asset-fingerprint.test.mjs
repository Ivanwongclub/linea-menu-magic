import assert from "node:assert/strict";
import test from "node:test";
import { fingerprintStoredModel } from "../../../src/features/editor/lib/modelAssetFingerprint.ts";
import { verifySnapshotModelBinding } from "../../../src/features/editor/lib/versionSnapshot.ts";

const root = "models/product/revision-1";
const mainPath = `${root}/model.obj`;
const files = new Map([
  [mainPath, "mtllib materials.mtl\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n"],
  [`${root}/materials.mtl`, "newmtl Brass\nKd 0.6 0.3 0.1\nmap_Kd textures/albedo.png\n"],
  [`${root}/textures/albedo.png`, new Uint8Array([137, 80, 78, 71])],
]);

const download = async (path) => {
  if (!files.has(path)) throw new Error(`missing: ${path}`);
  const value = files.get(path);
  return new Blob([typeof value === "string" ? value : value]);
};

test("loose OBJ model fingerprint includes every referenced MTL and texture byte", async () => {
  const result = await fingerprintStoredModel(mainPath, download);
  assert.deepEqual(result.dependencies.map((item) => item.storage_path), [`${root}/materials.mtl`, `${root}/textures/albedo.png`]);
  assert.ok(result.dependencies.every((item) => /^[a-f0-9]{64}$/.test(item.sha256)));
  const matches = verifySnapshotModelBinding(
    { model: { storage_path: mainPath, scale_factor: 1, sha256: result.sha256, dependencies: result.dependencies } },
    { storage_path: mainPath, scale_factor: 1, sha256: result.sha256, dependencies: result.dependencies },
  );
  assert.equal(matches.ok, true);

  files.set(`${root}/materials.mtl`, "newmtl Brass\nKd 0.1 0.2 0.3\nmap_Kd textures/albedo.png\n");
  const changed = await fingerprintStoredModel(mainPath, download);
  assert.match(verifySnapshotModelBinding(
    { model: { storage_path: mainPath, scale_factor: 1, sha256: result.sha256, dependencies: result.dependencies } },
    { storage_path: mainPath, scale_factor: 1, sha256: changed.sha256, dependencies: changed.dependencies },
  ).reason, /sidecar files/i);
});

test("self-contained OBJ ZIP fingerprints only the archive object", async () => {
  const result = await fingerprintStoredModel(`${root}/model.obj.zip`, async () => new Blob(["archive"]));
  assert.match(result.sha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(result.dependencies, []);
});

test("missing and escaping loose OBJ dependencies fail closed", async () => {
  const missingObj = `${root}/missing.mtl.obj`;
  await assert.rejects(() => fingerprintStoredModel(missingObj, async (path) => {
    if (path === missingObj) return new Blob(["mtllib absent.mtl\n"]);
    throw new Error("missing sidecar");
  }), /missing sidecar/);
  await assert.rejects(() => fingerprintStoredModel(mainPath, async (path) => {
    if (path === mainPath) return new Blob(["mtllib ..\/outside.mtl\n"]);
    throw new Error("must reject the path before downloading");
  }), /escapes its asset folder/);
});
