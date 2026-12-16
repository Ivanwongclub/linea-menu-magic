import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BufferAttribute, BufferGeometry, PlaneGeometry } from "three";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import { displayLayers } from "../../../src/features/editor/lib/displayLayers.ts";
import { analyseFace, fitsFace, fitLayer } from "../../../src/features/editor/lib/faceSafety.ts";
import { newLogoLayer, newTextLayer, normalizeRecipe, emptyRecipe } from "../../../src/features/editor/lib/recipe.ts";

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

import { displayBatches, visibleRuns } from "../../../src/features/editor/lib/displayBatch.ts";
import { useEditorStore, selectSelectedPartIndex, selectHiddenGroups, hiddenGroupsForView } from "../../../src/features/editor/store/useEditorStore.ts";

test("packed display runs keep every vertex and exclude selected, hidden and recoloured parts",()=>{
  const meshes=displayLayers([chunk(0,6)],[1,1,1,1,1,1],[]).children;
  const batches=displayBatches(meshes);
  assert.equal(batches.length,1);
  const batch=batches[0];
  assert.equal(batch.geometry.attributes.position.array.buffer,meshes[0].geometry.attributes.position.array.buffer);
  const material=meshes[0].material;
  meshes[2].visible=false;
  meshes[5].material=material.clone();
  visibleRuns(batch,meshes,new Set([meshes[3]]),material);
  assert.deepEqual(batch.geometry.groups.map(g=>[g.start,g.count]),[[0,6],[12,3]]);
  assert.equal(meshes[3].layers.mask,1);
  assert.equal(meshes[5].layers.mask,1);
  assert.equal(meshes[0].layers.mask,1<<29);
});

test("draw ranges stop at buffer boundaries including a layer spanning chunks",()=>{
  const meshes=displayLayers([chunk(0,3),chunk(27,4)],[1,1,2,2,1],[]).children;
  const batches=displayBatches(meshes);
  assert.deepEqual(batches.map(b=>[b.first,b.end]),[[0,2],[2,3],[3,5]]);
  assert.deepEqual(batches.flatMap(b=>Array.from(b.geometry.attributes.position.array)),Array.from({length:63},(_,i)=>i));
});

test("every part in the supplied display manifest can be selected, hidden, restored and isolated",()=>{
  const models=process.env.DISPLAY_MANIFEST ? JSON.parse(readFileSync(process.env.DISPLAY_MANIFEST)) : [{key:"sample",layers:[1,10,1]}];
  const state=useEditorStore.getState;
  let checked=0;
  for(const m of models) {
    state().initialize({...emptyRecipe(),artwork_key:m.key},m.key);
    const groups=m.layers.map((faces,index)=>({index,sourceIndex:index,faces,visible:true}));
    state().setPartsReport({groups,overlaps:[],zoneFaces:[],totalFaces:m.faces});
    const ids=groups.map(g=>g.index);
    for(const i of ids){
      state().select({kind:"part",id:String(i)});
      assert.equal(selectSelectedPartIndex(state()),i);
      state().toggleHiddenGroup(i);
      assert.deepEqual(selectHiddenGroups(state()),[i]);
      state().toggleHiddenGroup(i);
      assert.deepEqual(selectHiddenGroups(state()),[]);
      state().toggleIsolatePart(i);
      const hidden=hiddenGroupsForView(ids,[],state().isolatedPartIndex);
      assert.equal(hidden.length,ids.length-1);
      assert.ok(!hidden.includes(i));
      state().toggleIsolatePart(i);
      checked++;
    }
  }
  console.log("Verified",models.length,"models and",checked,"part controls");
});

test("reselecting the same artwork finish clears whole-model colour and still supports undo",()=>{
  const state=useEditorStore.getState;
  const initial={...emptyRecipe(),artwork_key:"1234567890abcdef",finish_id:"rose",size_variant_id:"24"};
  state().initialize(initial,"artwork");
  state().setBaseColour({hex:"#BB0000",pantone:null});
  state().setFinishId("rose");
  assert.equal(state().recipe.base_colour_hex,undefined);
  assert.equal(state().recipe.base_colour,undefined);
  state().undo();
  assert.equal(state().recipe.base_colour_hex,"#BB0000");
  state().setSizeVariantId("30",1.25);
  state().loadRecipe(initial);
  assert.equal(state().recipe.size_variant_id,"24");
  state().undo();
  assert.equal(state().recipe.size_variant_id,"30");
});

test("branding visibility is independent, undoable and survives artwork draft restore", () => {
  const state = useEditorStore.getState;
  const layers = [newTextLayer("word", 24, "WINC"), newLogoLayer("mark", 24, 1.5, "logo-file")];
  state().initialize({ ...emptyRecipe(), artwork_key: "1234567890abcdef", layers }, "test-branding");
  state().updateLayer("mark", { visible: false });
  state().commit();
  assert.deepEqual(state().recipe.layers.map(l => l.visible), [true, false]);
  state().updateLayer("word", { visible: false });
  state().commit();
  assert.deepEqual(state().recipe.layers.map(l => l.visible), [false, false]);
  state().undo();
  const restored = normalizeRecipe(JSON.parse(JSON.stringify(state().recipe)));
  assert.deepEqual(restored.layers.map(l => l.visible), [true, false]);
  assert.equal(restored.layers[0].content.value, "WINC");
  assert.equal(restored.layers[1].content.asset_id, "logo-file");
});

import { smoothNormals, shadeLayers } from "../../../src/features/editor/lib/materials/surfaceNormals.ts";
test("smooth only same-layer shallow corners, preserving engraving walls and triangle coordinates",()=>{
  const vertices = new Float32Array([0,0,0,1,0,0,0,1,0, 0,0,0,0,1,0,-1,0,0.2, 0,0,0,0,1,0,0,0,1]);
  const normals = new Float32Array([0,0,1, 0,0,1, 0,0,1, .196,0,.981, .196,0,.981, .196,0,.981, 1,0,0, 1,0,0, 1,0,0]);
  const raw=vertices.slice(),original=normals.slice();
  const smooth=smoothNormals(vertices,normals,25);
  assert.ok(smooth[0]>0 && smooth[0]<.196);
  assert.equal(smooth[0],smooth[9]);
  assert.deepEqual(smooth.slice(18),original.slice(18));
  assert.deepEqual(smoothNormals(vertices,normals,0),original);
  shadeLayers([0,9,18].map(i=>({position:vertices.subarray(i,i+9),normal:normals.subarray(i,i+9)})),25);
  assert.deepEqual(vertices,raw);
  assert.deepEqual(normals,original);
});
