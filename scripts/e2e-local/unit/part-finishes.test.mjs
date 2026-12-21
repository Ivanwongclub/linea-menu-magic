import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, BufferAttribute, Mesh, MeshBasicMaterial } from "three";
import profiles from "../../../docs/project/WINC-10.json" with { type: "json" };
import { emptyRecipe, normalizeRecipe } from "../../../src/features/editor/lib/recipe.ts";
import { finishTargets, assignPartFinish } from "../../../src/features/editor/lib/partFinishes.ts";
import { applyDiscrete, startHistory, undoHistory, redoHistory } from "../../../src/features/editor/lib/recipeHistory.ts";
import { displayBatches, visibleRuns } from "../../../src/features/editor/lib/displayBatch.ts";

const base = {...emptyRecipe(),artwork_key:"abcde123456789ab",finish_id:"WINC-ROSE-GOLD"};
const black = "WINC-MATT-BLACK";
const parts = Array.from({length:8},(_,index)=>({index,sourceIndex:index}));

test("targeting ignores unrelated, stale, duplicated, locked, hidden and paint-group members",()=>{
  const recipe = {...base,hidden_groups:[1],colour_locks:["part:3"],
    paint_groups:[{members:[{kind:"part",id:"5"}]}]};
  assert.deepEqual(finishTargets(recipe,parts,[0,0,1,2,3,5,9]),[0,2]);
});

test("all ten Lab IDs survive a draft round trip and unrecognized IDs are discarded",()=>{
  const ids = Object.keys(profiles.finishes);
  assert.equal(ids.length,10);
  for(const id of ids) {
    const result = assignPartFinish(base,[1,3],id);
    assert.deepEqual(normalizeRecipe(JSON.parse(JSON.stringify(result))).part_finishes,{1:id,3:id});
  }
  assert.equal(assignPartFinish(base,[1],"unknown"),base);
  assert.equal(normalizeRecipe({...base,part_finishes:{"-1":black,2:"unknown"}}).part_finishes,undefined);
});

test("an overlapping set changes only its own members and undo restores previous fills in one step",()=>{
  const prior = {...base,part_colours:{0:"#445566",2:"#ABCDEF"},part_finishes:{1:"WINC-BRIGHT-NICKEL",3:black}};
  const h = applyDiscrete(startHistory(prior),r=>assignPartFinish(r,[0,1],black));
  assert.equal(h.past.length,1);
  assert.deepEqual(h.recipe.part_colours,{2:"#ABCDEF"});
  assert.deepEqual(h.recipe.part_finishes,{0:black,1:black,3:black});
  assert.equal(h.recipe.finish_id,base.finish_id);
  assert.equal(assignPartFinish(h.recipe,[1],black),h.recipe);
  assert.deepEqual(undoHistory(h).recipe,prior);
  assert.deepEqual(redoHistory(undoHistory(h)).recipe,h.recipe);
  assert.deepEqual(assignPartFinish(h.recipe,[0,1],null).part_finishes,{3:black});
});

test("contiguous display buffers retain material boundaries in editor and component review",()=>{
  const a=new MeshBasicMaterial(),b=new MeshBasicMaterial();
  const buffer = new Float32Array(36);
  const meshes=[a,b,b,a].map((m,i)=>{
    const g=new BufferGeometry();
    for(const key of ["position","normal"]) g.setAttribute(key,new BufferAttribute(buffer.subarray(i*9,i*9+9),3));
    return new Mesh(g,m);
  });
  const [batch]=displayBatches(meshes);
  visibleRuns(batch,meshes,new Set(),new Map([[a,0],[b,1]]));
  assert.deepEqual(batch.geometry.groups.map(g=>[g.start,g.count,g.materialIndex]),[[0,3,0],[3,6,1],[9,3,0]]);
  assert.deepEqual(displayBatches(meshes,["a","b","b","a"]).map(g=>[g.first,g.end]),[[0,1],[1,3],[3,4]]);
});
