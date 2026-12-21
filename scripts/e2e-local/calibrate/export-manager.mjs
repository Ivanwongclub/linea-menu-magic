// Local fixture directory must contain the public display index.json and <hash>.gz files.
// Bundle with node_modules/.bin/esbuild scripts/e2e-local/calibrate/export-manager.mjs --bundle --platform=node --define:import.meta.env={} --outfile=/tmp/check-export.cjs
// Run node --expose-gc /tmp/check-export.cjs FIXTURES [artwork IDs...]
import { readFileSync } from "node:fs";
import { loadDisplay } from "../../../src/features/editor/lib/displayGeometry.ts";
import { displayLayers } from "../../../src/features/editor/lib/displayLayers.ts";
import { prepareExport } from "../../../src/features/editor/lib/exportScope.ts";
import {
  EXPORT_PART_ID_USER_DATA_KEY as key,
  exportDesign,
} from "../../../src/features/editor/lib/exportScene.ts";
import { Mesh, Group, MeshStandardMaterial, BoxGeometry } from "three";
import assert from "node:assert/strict";
const d = process.argv[2];
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((result) => {
      this.result = result;
      this.onloadend?.({ target: this });
    });
  }
};
async function verify(m) {
  const parts = await loadDisplay(
    m,
    new AbortController().signal,
    () => {},
    async (hash) => new Response(readFileSync(d + "/" + hash + ".gz")),
  );
  const body = displayLayers(parts, m.layers, m.points);
  const root = new Group();
  root.add(body);
  body.children.forEach((o, i) => {
    o.userData[key] = i;
    o.name = "p" + i;
    o.visible = i === 0 || i % 3 !== 1;
  });
  const add = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ metalness: 0.77, roughness: 0.24 }));
  add.userData.layerId = "text";
  add.name = "text";
  root.add(add);
  const logo = add.clone();
  logo.userData = { logo: "logo" };
  logo.name = "logo";
  root.add(logo);
  const hidden = add.clone();
  hidden.name = "hidden";
  hidden.userData = { layerId: "hidden" };
  hidden.visible = false;
  root.add(hidden);
  const visible = body.children.filter((o) => o.visible);
  const members = [
    { kind: "part", id: "0" },
    { kind: "part", id: "1" },
    { kind: "layer", id: "text" },
    { kind: "layer", id: "hidden" },
  ];
  for (const scope of ["all", "selection", "group", "body", "branding"]) {
    const group = scope === "group",
      chosen = scope === "selection" || group;
    const plan = prepareExport(root, { scope, members: group ? members.slice(0, 2) : members });
    const expected = [
      ...(scope === "branding" ? [] : chosen ? [visible[0]] : visible),
      ...(scope === "body" || group ? [] : chosen ? [add] : [add, logo]),
    ];
    const list = [];
    plan.content.traverse((o) => {
      if (o.isMesh) list.push(o);
    });
    assert.equal(list.length, expected.length);
    list.forEach((o, i) => {
      assert.equal(o.geometry === expected[i].geometry, true);
      assert.equal(o.material === expected[i].material, true);
      assert.equal(o.name, expected[i].name);
    });
    assert.equal(
      plan.triangles,
      expected.reduce((s, o) => s + (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3, 0),
    );
    const bytes = await (await exportDesign(plan.content, "glb", "test")).blob.arrayBuffer();
    const json = JSON.parse(
      new TextDecoder().decode(new Uint8Array(bytes, 20, new DataView(bytes).getUint32(12, true))),
    );
    const start = 28 + new DataView(bytes).getUint32(12, true);
    const nodes = new Map(json.nodes.filter((o) => o.mesh !== undefined).map((o) => [o.name, o.mesh]));
    assert.equal(nodes.size, expected.length);
    for (const obj of expected) {
      const prim = json.meshes[nodes.get(obj.name)].primitives[0];
      const a = json.accessors[prim.attributes.POSITION],
        v = json.bufferViews[a.bufferView];
      const pos = obj.geometry.attributes.position;
      assert.equal(a.count, pos.count);
      assert.equal(a.componentType, 5126);
      const saved = Buffer.from(bytes, start + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), pos.array.byteLength);
      assert.ok(Buffer.from(pos.array.buffer, pos.array.byteOffset, pos.array.byteLength).equals(saved));
      if (obj === add) assert.equal(json.materials[prim.material].pbrMetallicRoughness.metallicFactor, 0.77);
    }
  }
  console.log(m.id, m.layers.length, visible.length, m.faces, "PASS");
}
(async () => {
  for (const m of JSON.parse(readFileSync(d + "/index.json"))) {
    if (!process.argv[3] || process.argv.slice(3).includes(m.id)) {
      await verify(m);
      global.gc?.();
    }
  }
})().catch((e) => {
  console.log(String(e.stack).slice(0, 450));
  process.exitCode = 1;
});
