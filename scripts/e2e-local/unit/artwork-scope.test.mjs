import test from "node:test";
import assert from "node:assert/strict";
import { emptyRecipe } from "../../../src/features/editor/lib/recipe.ts";
import { artworkScope, styleArtwork } from "../../../src/features/editor/lib/artworkScope.ts";
import { applyDiscrete, startHistory, undoHistory, redoHistory } from "../../../src/features/editor/lib/recipeHistory.ts";

const parts = Array.from({length:5},(_,index)=>({index,sourceIndex:index}));
const part = i=>({kind:"part",id:String(i)});
const base = {...emptyRecipe(),artwork_key:"abcde123456789ab",finish_id:"WINC-ROSE-GOLD",part_colours:{0:"#123456"}};
const finish = "WINC-MATT-BLACK";
const change = (recipe,ids,style)=>styleArtwork(recipe,artworkScope(recipe,parts,ids.at(-1),ids),style);

test("selection wins over the active row, with one undo step and no new zone",()=>{
  const ids = [part(1),part(3)];
  const h = applyDiscrete(startHistory(base),r=>change(r,ids,{colour:"#2771CD"}));
  assert.deepEqual(h.recipe.part_colours,{0:"#123456",1:"#2771CD",3:"#2771CD"});
  assert.deepEqual(h.recipe.zones,base.zones);
  assert.deepEqual(undoHistory(h).recipe,base);
  assert.deepEqual(redoHistory(undoHistory(h)).recipe,h.recipe);
  const styled = change(h.recipe,ids,{finish});
  assert.deepEqual(styled.part_colours,base.part_colours);
  assert.deepEqual(styled.part_finishes,{1:finish,3:finish});
  assert.deepEqual(change(styled,[part(1)],{reset:true}).part_finishes,{3:finish});
});

test("whole model respects hidden, locked and paint group members",()=>{
  const r = {...base,hidden_groups:[0],colour_locks:["part:1"],paint_groups:[{members:[part(3)]}]};
  const styled = change(r,[],{finish});
  assert.equal(styled.finish_id,r.finish_id);
  assert.deepEqual(styled.part_finishes,{2:finish,4:finish});
  assert.deepEqual(styled.part_colours,base.part_colours);
  for (const ids of [[part(0)],[part(1)],[part(3)],[part(10)],[part(4),{kind:"logo",id:"1"}]]) {
    assert.equal(change(r,ids,{finish}),r);
  }
});

test("whole finish clears individual overrides and rejects unknown IDs",()=>{
  assert.equal(change(base,[],{finish:"unknown"}),base);
  const styled = change(change(base,[part(1)],{finish}),[],{finish});
  assert.equal(styled.finish_id,finish);
  assert.equal(styled.part_colours,undefined);
  assert.equal(styled.part_finishes,undefined);
});
