import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BufferAttribute, BufferGeometry, PlaneGeometry } from "three";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import { displayLayers } from "../../../src/features/editor/lib/displayLayers.ts";
import { analyseFace, fitsFace, fitLayer } from "../../../src/features/editor/lib/faceSafety.ts";
import { newTextLayer, normalizeRecipe, emptyRecipe } from "../../../src/features/editor/lib/recipe.ts";

function chunk(offset,faces) {
  const g=new BufferGeometry();
  for (const key of ["position","normal"]) g.setAttribute(key,new BufferAttribute(Float32Array.from({length:9*faces},(_,i)=>i+offset),3));
  return g;
}
test("split and join exact vertices and normals by original layer",()=>{
  const parts=[chunk(0,2),chunk(18,2)];
  const group=displayLayers(parts,[1,2,1],[2]);
  assert.equal(group.children.length,3);
  assert.equal(group.children[2].userData.pointLayer,true);
  for (const key of ["position","normal"]) {
    const restored=group.children.flatMap(m=>Array.from(m.geometry.attributes[key].array));
    assert.deepEqual(restored,Array.from({length:36},(_,i)=>i));
  }
  assert.throws(()=>displayLayers(parts,[3],[]));
  assert.throws(()=>displayLayers(parts,[5],[]));
});
test("draft restores artwork binding, size, finish and text, without permitting arbitrary paths",()=>{
  const recipe={...emptyRecipe(),artwork_key:"0123456789abcdef",size_variant_id:"32",finish_id:"WINC-ROSE-GOLD",layers:[newTextLayer("a",32,"WINC")]};
  const saved=normalizeRecipe(JSON.parse(JSON.stringify(recipe)));
  for(const k of ["artwork_key","size_variant_id","finish_id"]) assert.equal(saved[k],recipe[k]);
  assert.equal(saved.layers[0].content.value,"WINC");
  assert.equal(normalizeRecipe({...recipe,artwork_key:"../models"}).artwork_key,undefined);
  assert.equal(normalizeRecipe({...recipe,artwork_key:"example-plate"}).artwork_key,"example-plate");
});
test("auto fit uses real outlines on a diagonal strip and respects the minimum",()=>{
  const font=new FontLoader().parse(JSON.parse(readFileSync(new URL("../../../public/fonts/poppins-semibold.typeface.json",import.meta.url))));
  const map=analyseFace([new PlaneGeometry(23,4).rotateZ(Math.PI/4)],24);
  const original=newTextLayer("a",24,"WINC");
  assert.equal(fitsFace(map,original,font,.5),false);
  const fit=fitLayer(map,original,font,.5,1);
  assert.ok(fit && fit.style.text_size_mm>=1);
  assert.equal(fitsFace(map,fit,font,.5),true);
  assert.equal(fitLayer(map,original,font,.5,8),null);
});
