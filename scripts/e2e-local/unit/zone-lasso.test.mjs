import test from "node:test";
import assert from "node:assert/strict";
import { moveZones, lassoHits } from "../../../src/features/editor/lib/zones.ts";

test("zones move as ordered blocks without changing the input or overwriting neighbours", () => {
  const zones = [..."abcde"].map(id => ({id}));
  const order = (ids, d) => moveZones(zones, [...ids], d).map(z=>z.id).join("");
  assert.equal(order("bc",1),"adbce");
  assert.equal(order("ac",-1),"acbde");
  assert.equal(order("de",1),"abcde");
  assert.equal(order("abcde",-1),"abcde");
  assert.equal(order("bde",-1),"badec");
  assert.equal(zones.map(z=>z.id).join(""),"abcde");
});

test("lasso flips GPU rows, ignores empty pixels and respects majority coverage", () => {
  const ids = new Uint8Array([2,0,0,0, 2,0,0,0, 0,0,0,0, 1,0,0,0, 2,0,0,0, 0,1,0,1]);
  const mask = new Uint8ClampedArray(24);
  mask.fill(255,0,12);
  assert.deepEqual(lassoHits(ids,mask,3,2),[0,16777471]);
  mask.fill(255);
  assert.deepEqual(lassoHits(ids,mask,3,2),[1,0,16777471]);
});

import { scaleContour } from "../../../src/features/editor/lib/zones.ts";

test("outline uses touched triangles even on a broad flat plate, excluding unseen IDs", () => {
  const ids = new Uint8Array([1,0,0,0,1,0,0,0,1,0,0,0,2,0,0,0]);
  const mask = new Uint8ClampedArray(16);
  mask[3] = 255;
  assert.deepEqual(lassoHits(ids,mask,4,1,true),[0]);
  assert.deepEqual(lassoHits(ids,mask,4,1),[]);
});

test("contour projection follows a change of scale without changing camera translation", () => {
  const original = {matrix:Array(16).fill(1),size:24,points:[]};
  const resized = scaleContour(original,48);
  assert.deepEqual(resized.matrix,[...Array(12).fill(0.5),1,1,1,1]);
  assert.equal(original.matrix[0],1);
});
