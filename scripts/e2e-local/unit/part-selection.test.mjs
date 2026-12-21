import {test} from "node:test";
import assert from "node:assert/strict";
import {PerspectiveCamera} from "three";
import {emptyRecipe} from "../../../src/features/editor/lib/recipe.ts";
import {nextHit, inMarquee, materialKey} from "../../../src/features/editor/lib/partSelection.ts";

test("Alt cycles in ray order, de-duplicates faces and wraps around",()=>{
  const hits=[12,12,5,18,5];
  assert.equal(nextHit([],null),null);
  assert.deepEqual(nextHit(hits,99),{index:12,position:1,total:3});
  assert.deepEqual(nextHit(hits,12),{index:5,position:2,total:3});
  assert.equal(nextHit(hits,5).index,18);
  assert.equal(nextHit(hits,18).index,12);
  assert.equal(nextHit([0],0).index,0);
});

test("box selects projected centres in either direction and ignores clipped objects",()=>{
  const camera=new PerspectiveCamera(60,1,.1,20);
  camera.position.set(0,0,5);
  const a={x:-.2,y:-.2},b={x:.2,y:.2};
  const parts=[[0,0],[0,-3],[3,0],[0,6],[0,-20]].map(([x,z],index)=>({
    index,bounds:{minX:x-1,maxX:x+1,minY:-1,maxY:1,minZ:z,maxZ:z}
  }));
  assert.deepEqual(inMarquee(parts,camera,a,b),[0,1]);
  assert.deepEqual(inMarquee(parts,camera,b,a),[0,1]);
  camera.position.x=3;
  assert.deepEqual(inMarquee(parts,camera,a,b),[2]);
});

test("match compares effective inherited finish, tint, gradient and material controls",()=>{
  const recipe={...emptyRecipe(),artwork_key:"ffeeddccbbaa2211",finish_id:"WINC-ROSE-GOLD",
    part_finishes:{1:"WINC-ROSE-GOLD",2:"WINC-MATT-BLACK"},part_colours:{3:"#123456"},
    part_gradients:{4:{angle:25,from:"#112233",to:"#445566",midpoint:50},5:{midpoint:50,from:"#112233",to:"#445566",angle:25}},
    zones:[6,7].map(i=>({method:"groups",groups:[i],appearance:{mode:"plated",roughness_override:i/10}}))};
  const key=i=>materialKey(recipe,i);
  assert.equal(key(0),key(1));
  assert.equal(key(4),key(5));
  assert.equal(new Set([0,2,3,4,6,7].map(key)).size,6);
});
