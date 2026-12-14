import assert from "node:assert/strict";
import { test } from "node:test";
import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial } from "three";
import { detectModelParts, expandPartIndices, matchesPart, sourceFace } from "../../../src/features/editor/lib/modelParts.ts";
import { groupFromModelData } from "../../../src/features/editor/lib/ModelFileLoader.ts";

function mesh(positions, material) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions.flat(2), 3));
  return new Mesh(geometry, material);
}

const a = [[0, 0, 0], [1, 0, 0], [0, 1, 0]];
const b = [[3, 0, 0], [4, 0, 0], [3, 1, 0]];
const aJoin = [[1.000001, 0, 0], [1, 1, 0], [0, 1.000001, 0]];

test("STL recognizes disconnected components across exporter rounding without moving faces", () => {
  const original = mesh([a, b, aJoin]);
  const parts = detectModelParts([original], "stl");
  assert.deepEqual(parts.map(({ index, sourceIndex }) => [index, sourceIndex]), [[1, 0], [2, 0]]);
  assert.deepEqual(parts.map(part => part.sourceFaces.map((_, face) => sourceFace(part, face))), [[0, 2], [1]]);
  assert.deepEqual([...parts[0].mesh.geometry.attributes.position.array], [
    ...original.geometry.attributes.position.array.slice(0, 9),
    ...original.geometry.attributes.position.array.slice(18, 27),
  ]);
  assert.ok(parts.every(part => matchesPart(part, new Set([0]))));
  assert.deepEqual([...expandPartIndices([0], parts)], [1, 2]);
  assert.ok(!matchesPart(parts[1], new Set([1])));
});

test("material regions combine repeated assignments while preserving source attributes and face IDs", () => {
  const brass = new MeshBasicMaterial({ name: "Brass" });
  const enamel = new MeshBasicMaterial({ name: "Enamel" });
  const original = mesh([a, b, aJoin], [brass, enamel, brass]);
  original.geometry.setAttribute("uv", new Float32BufferAttribute(Array.from({ length: 18 }, (_, i) => i), 2));
  for (let i = 0; i < 3; i++) original.geometry.addGroup(i * 3, 3, i);
  const following = mesh([b], enamel);
  const parts = detectModelParts([original, following], "materials");
  assert.deepEqual(parts.map(part => part.index), [2, 3, 1]);
  assert.deepEqual(parts.map(part => part.mesh.material), [brass, enamel, enamel]);
  assert.deepEqual(parts.map(part => part.mesh.name), ["Object 1 · Brass", "Object 1 · Enamel", "Object 2 · Enamel"]);
  assert.deepEqual([...parts[0].mesh.geometry.attributes.uv.array], [0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17]);
  assert.deepEqual([sourceFace(parts[0], 1), sourceFace(parts[1], 0), sourceFace(parts[2], 0)], [2, 1, 3]);
  assert.deepEqual([...expandPartIndices([0, 1], parts)], [1, 2, 3]);
  assert.equal(original.geometry.groups.length, 3);
});

test("OBJ + MTL material segments become independently selectable Editor parts", () => {
  const obj = `v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nusemtl Brass\nf 1 2 3\nusemtl Enamel\nf 1 3 4\n`;
  const mtl = "newmtl Brass\nKd 0.8 0.4 0.1\nnewmtl Enamel\nKd 0.9 0.9 0.9\n";
  const imported = groupFromModelData(obj, "obj", mtl);
  const parts = detectModelParts(imported.children, "materials");

  assert.equal(imported.userData.hasSourceMaterials, true);
  assert.deepEqual(parts.map(({ index, sourceIndex, mesh }) => [index, sourceIndex, mesh.name, mesh.material.name]), [
    [0, 0, "Brass", "Brass"],
    [1, 1, "Enamel", "Enamel"],
  ]);
  assert.deepEqual(parts.map(({ mesh }) => mesh.geometry.getAttribute("position").count / 3), [1, 1]);
});
