import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {FontLoader} from "three/examples/jsm/loaders/FontLoader.js";
import {CircleGeometry} from "three";
import {examples,exampleGeometry} from "../../../src/features/editor/lib/artworkExamples.ts";
import {analyseFace,fitEdge,fitsFace} from "../../../src/features/editor/lib/faceSafety.ts";
import {newTextLayer,scaleLayers,applyLayerPatch,normalizeRecipe,emptyRecipe} from "../../../src/features/editor/lib/recipe.ts";
import {recommendTemplate,template,restrictFace,rulesSchema} from "../../../src/features/editor/lib/processingRules.ts";
const font=new FontLoader().parse(JSON.parse(readFileSync(new URL("../../../public/fonts/poppins-semibold.typeface.json",import.meta.url))));
for (const model of [...examples,{id:"oval"}]) test("Trace "+model.id,()=>{
  const geometry=exampleGeometry(model)??new CircleGeometry(12,128).scale(1,.8,1);
  const map=analyseFace([geometry],24);
  const text=newTextLayer("x",24,"WINC");
  text.style.text_size_mm=2.88;
  const fit=fitEdge(map,text,font,.5);
  assert.ok(fit);
  assert.equal(fitsFace(map,fit,font,.5),true);
  assert.equal(fit.placement.edge.length,4);
  if(model.id==="oval")assert.ok(fit.placement.edge.some(p=>Math.abs(p.angle)>.05));
  const restored=normalizeRecipe(JSON.parse(JSON.stringify({...emptyRecipe(),layers:[fit]})));
  assert.deepEqual(restored.layers[0].placement.edge,fit.placement.edge);
  assert.equal(scaleLayers([fit],2)[0].placement.edge[0].x,2*fit.placement.edge[0].x);
  assert.equal(applyLayerPatch(fit,{content:{value:"NEW"}}).placement.edge,undefined);
  assert.equal(fitEdge(map,text,font,30),null);
  const kind=recommendTemplate(map);
  if(model.id==="plate")assert.equal(kind,"band");
  if(model.id==="oval")assert.equal(kind,"centre");
  assert.ok(restrictFace(map,template(kind),"engrave").cells.some(v=>v>map.scale*.5));
});
test("polygon denial overrides full permission and rejects crossings",()=>{
  const map=analyseFace([exampleGeometry(examples[1])],24);
  const rules=template("full");
  const polygon={...rules.areas[0],shape:"polygon",mode:"deny",points:[[.3,.3],[.7,.3],[.5,.7]]};
  rules.areas.unshift(polygon);
  const data=rulesSchema.parse(rules);
  for(const op of ["engrave","printLogo"]){
    const mask=restrictFace(map,data,op);
    assert.equal(mask.cells[192*384+192],0);
    assert.ok(mask.cells[192*384+80]>0);
  }
  polygon.points=[[0,0],[1,1],[0,1],[1,0]];
  assert.equal(rulesSchema.safeParse(rules).success,false);
});

import {PlaneGeometry,RingGeometry} from "three";
import {fitLayer} from "../../../src/features/editor/lib/faceSafety.ts";
test("Smart Layout confines the whole line to the requested visible part",()=>{
  const map=analyseFace([new PlaneGeometry(10,10).translate(-6,0,0),new PlaneGeometry(10,10).translate(6,0,0)],24);
  const text=newTextLayer("p",24,"WINC");
  text.placement.targetPart=1;
  const fit=fitLayer(map,text,font,.5,1,1,true);
  assert.ok(fit);
  assert.equal(fitsFace(map,fit,font,.5,1),true);
  assert.equal(fitsFace(map,fit,font,.5,0),false);
  assert.equal(fitLayer(map,text,font,.5,1,2,true),null);
  assert.equal(normalizeRecipe(JSON.parse(JSON.stringify({...emptyRecipe(),layers:[fit]}))).layers[0].placement.targetPart,1);
  assert.ok(fit.style.text_size_mm>=1);
});
test("shallow ridges retain clearance while deep grooves and through holes remain excluded",()=>{
  function clearance(depth){
    const g=new PlaneGeometry(24,24,380,1);
    for(const i of [190,571])g.attributes.position.setZ(i,-depth);
    return analyseFace([g],24).cells[192*384+192];
  }
  assert.ok(clearance(.15)>10);
  assert.equal(clearance(1),0);
  assert.equal(analyseFace([new RingGeometry(5,10,60)],24).cells[192*384+192],0);
});
