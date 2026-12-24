import test from "node:test";
import assert from "node:assert/strict";
import { Mesh, BoxGeometry, OctahedronGeometry, PlaneGeometry } from "three";
import { detailParts } from "../../../src/features/editor/lib/detailParts.ts";

test("unseen upload keeps original indices and geometry at different scales", () => {
  for (const scale of [0.01, 1, 100]) {
    const meshes = [
      new Mesh(new BoxGeometry(20,10,1)), new Mesh(new OctahedronGeometry(1)),
      new Mesh(new PlaneGeometry(1,1)), new Mesh(new OctahedronGeometry(1)),
    ];
    meshes[3].userData.pointLayer = true;
    const positions = meshes.map(({geometry}) =>
      geometry.scale(scale,scale,scale).attributes.position.array.slice());
    const result = detailParts(meshes);
    assert.deepEqual([...result.small], [1,2,3]);
    assert.deepEqual([...result.faceted], [1]);
    meshes.forEach(({geometry},i) => assert.deepEqual(geometry.attributes.position.array,positions[i]));
  }
});

test("no details invented for an empty or single mesh", () => {
  assert.equal(detailParts([]).small.size, 0);
  assert.equal(detailParts([new Mesh(new OctahedronGeometry(1))]).faceted.size, 0);
});

test("reviewed groups override inferred stones for new uploads", () => {
  const model = [new Mesh(new BoxGeometry(30,15,2)),new Mesh(new OctahedronGeometry(1)),
    new Mesh(new OctahedronGeometry(1)),new Mesh(new PlaneGeometry(1,1))];
  const result = detailParts(model, [
    {name:"Base",indices:[0,1],partType:"metal"},
    {name:"Stone",indices:[3],partType:"gem"},
    {name:"Pending",indices:[2]},
  ]);
  assert.deepEqual([...result.gem],[3]);
  assert.deepEqual([...result.faceted],[2]);
});
