import test from "node:test";
import assert from "node:assert/strict";
import { Mesh, BoxGeometry } from "three";
import { componentGroups } from "../../../src/features/editor/lib/componentGroups.ts";

function piece(x,y,w=1,h=1) {
  return new Mesh(new BoxGeometry(w,h,1).translate(x,y,0));
}

test("preview groups use gaps, keep pins with their assembly, preserve source order",()=>{
  const pieces = [piece(0,-7,3,4), piece(0,9,3,2), piece(0,7,1,.5), piece(0,-4,1,.5)];
  const before = pieces.map(p=>p.geometry.attributes.position.array.slice());
  assert.deepEqual(componentGroups(pieces),[[1,2],[0,3]]);
  pieces.forEach((p,i)=>assert.deepEqual(p.geometry.attributes.position.array,before[i]));
});

test("dense layers are grouped top to bottom without merging layer identities",()=>{
  const pieces = Array.from({length:1279}, (_,i)=>piece(0,(i%6)*4,1,2));
  const groups=componentGroups(pieces);
  assert.equal(groups.length,6);
  assert.equal(groups[0][0],5);
  assert.deepEqual(groups.flat().sort((a,b)=>a-b),pieces.map((_,i)=>i));
});

test("a row reads left to right, touching and overlapping parts stay together",()=>{
  assert.deepEqual(componentGroups([piece(3,0),piece(-3,0)]),[[1],[0]]);
  assert.deepEqual(componentGroups([piece(0,0),piece(1,0),piece(.5,0)]),[]);
  assert.deepEqual(componentGroups([piece(0,0)]),[]);
  assert.deepEqual(componentGroups([]),[]);
});
