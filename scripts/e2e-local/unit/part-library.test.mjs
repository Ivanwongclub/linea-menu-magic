import test from "node:test";
import assert from "node:assert/strict";
import { libraryKey, readLibrary, visibleSets, toggleFavorite } from "../../../src/features/editor/lib/partLibrary.ts";

test("shortcuts stay specific to browser identity and artwork", () => {
  const ids = [libraryKey(undefined,"alpha"), libraryKey("a","alpha"), libraryKey("b","alpha"), libraryKey("a","beta")];
  assert.equal(new Set(ids).size,4);
});

test("starred layers round-trip in source order without mutating the previous state", () => {
  const initial = readLibrary(null, 3);
  const saved = toggleFavorite(toggleFavorite(initial, 2), 0);
  assert.deepEqual(initial.favorites, []);
  assert.deepEqual(readLibrary(JSON.stringify(saved), 3).favorites, [0,2]);
  assert.deepEqual(toggleFavorite(saved, 0).favorites, [2]);
});

test("discard stale indices and keep overlapping named sets independent from automatic membership", () => {
  const library = readLibrary(JSON.stringify({favorites:[1,1,-1,"2",3],sets:[
    {id:"auto-0",name:"主體",indices:[1]},
    {id:"set-a",name:"兩側",indices:[2,0,0,5]},
    {id:"set-b",name:"上方",indices:[2],starred:true},
    {id:"set-c",name:"Expired",indices:[3]}
  ]}),3);
  assert.deepEqual(library.favorites,[1]);
  assert.deepEqual(visibleSets(library,[[0,2],[1]],false).map(s=>[s.name,s.indices]),
    [["上方",[2]],["兩側",[0,2]],["主體",[0,2]],["部件 2",[1]]]);
});

test("invalid stored data raises a recoverable read error", () => {
  for (const raw of ["{","null","{}"]) assert.throws(()=>readLibrary(raw,4));
});
