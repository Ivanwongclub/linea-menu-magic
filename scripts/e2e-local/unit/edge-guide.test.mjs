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

import {clearance} from "../../../src/features/editor/lib/faceSafety.ts";
import {drape,obscured,surfaceZ} from "../../../src/features/editor/lib/surfaceText.ts";

test("surface fit allows shallow returning ribs, rejects steps, seams and holes",()=>{
  const view=analyseFace([new PlaneGeometry(24,24)],24);
  const k=192*384+192;
  for(let y=0;y<384;y++)view.depth[y*384+192]+=3;
  assert.ok(clearance(view,true).cells[k]>12);
  assert.equal(clearance(view,false).cells[k],0);
  view.owner[k]=1;
  assert.equal(clearance(view,true).cells[k],0);
  view.owner[k]=-1;
  assert.equal(clearance(view,true).cells[k],0);
  view.owner[k]=0;
  for(let y=0;y<384;y++)for(let x=193;x<384;x++)view.depth[y*384+x]+=3;
  assert.equal(clearance(view,true).cells[k],0);
  view.depth[k]+=12;
  assert.equal(clearance(view,true).cells[k],0);
});
test("draping samples the front surface without modifying cached glyphs",()=>{
  const m=analyseFace([new PlaneGeometry(24,24).rotateY(.3)],24);
  const original=new PlaneGeometry(1,1);
  const g=drape(m,original,0,0,0,0,.3);
  assert.ok(g.boundingBox.max.z>.1 && g.boundingBox.min.z<-.1);
  assert.ok(Math.abs(surfaceZ(m,0,0,10))<.001);
  assert.equal(original.attributes.position.getZ(0),0);
  assert.equal(obscured(m,0,0,.3,{x:0,y:0,z:25}),false);
  assert.equal(obscured(m,0,0,.3,{x:0,y:0,z:-25}),true);
  for(let j=0;j<384;j++)m.depth[j*384+200]+=40;
  assert.equal(obscured(m,0,0,.3,{x:20,y:0,z:25}),true);
});
test("multiple suggestions respect the same target, minimum and CMS mask",()=>{
  const map=restrictFace(analyseFace([new PlaneGeometry(24,24)],24),template("full"),"engrave");
  const text=newTextLayer("multi",24,"WINC");
  text.placement.surfaceFit=true;
  const choices=[];
  assert.equal(fitLayer(map,text,font,.5,1,0,true,choices),choices[0]);
  assert.equal(choices.length,3);
  for(const c of choices){
    assert.ok(c.style.text_size_mm>=1 && c.placement.surfaceFit);
    assert.equal(fitsFace(map,c,font,.5,0),true);
  }
});

import {layoutText} from "../../../src/features/editor/lib/textLayout.ts";

test("two rows preserve the source, split at a space and scale with the recipe",()=>{
  const text=newTextLayer("split",24,"WIN CY");
  text.placement.twoRows=true;
  const glyphs=layoutText(font.data,text);
  assert.equal(glyphs.map(g=>g.char).join(""),text.content.value);
  assert.ok(glyphs[2].y>glyphs[4].y);
  assert.equal(glyphs[0].y,glyphs[2].y);
  const bigger=scaleLayers([text],2)[0];
  const scaled=layoutText(font.data,bigger);
  assert.equal(scaled[1].y,2*glyphs[1].y);
  assert.equal(scaled[4].x,2*glyphs[4].x);
  assert.ok(!applyLayerPatch(text,{placement:{layout:"circle"}}).placement.twoRows);
  assert.equal(normalizeRecipe(JSON.parse(JSON.stringify({...emptyRecipe(),layers:[text]}))).layers[0].placement.twoRows,true);
});

test("split layouts respect part ownership and never fall through to arcs or edge paths",()=>{
  const m=analyseFace([new PlaneGeometry(7,7)],24);
  const text=newTextLayer("split",24,"WINC");
  text.placement.twoRows=true;
  const choices=[];
  const fit=fitLayer(m,text,font,.5,1,0,true,choices);
  assert.ok(fit);
  assert.ok(choices.every(c=>c.placement.layout==="straight"&&!c.placement.edge&&c.placement.twoRows&&fitsFace(m,c,font,.5,0)));
  assert.equal(fitLayer(m,text,font,.5,1,2,true),null);
  assert.equal(fitLayer(m,text,font,.5,4,0,true),null);
  text.content.value="X";
  assert.equal(fitLayer(m,text,font,.5,1,0,true),null);
});

test("fine angle search fits a diagonal strip without shrinking below the minimum",()=>{
  const m=analyseFace([new PlaneGeometry(7,2.7).rotateZ(-35*Math.PI/180)],24);
  const text=newTextLayer("strip",24,"WINC");
  text.style.text_size_mm=1;
  const fit=fitLayer(m,text,font,.5,1,0,true);
  assert.ok(fit);
  assert.equal(fit.placement.rotation_deg,35);
  assert.equal(fit.style.text_size_mm,1);
  assert.equal(fitsFace(m,fit,font,.5,0),true);
  assert.equal(fitLayer(m,text,font,1,1,0,true),null);
});

import {BoxGeometry,Vector3} from "three";
import {toFace,toModel,faces,rankLayouts} from "../../../src/features/editor/lib/layoutFaces.ts";
import {fitSideEdge} from "../../../src/features/editor/lib/faceSafety.ts";

test("orthogonal projection and placement agree without mirroring the artwork",()=>{
  const mesh=new BoxGeometry(18,12,6);
  const point=new Vector3(2,-1,3);
  const source=mesh.attributes.position.array.slice();
  for(const side of faces){
    const world=toModel(point.clone(),side);
    assert.ok(toFace(world,side).distanceTo(point)<1e-7);
    const view=analyseFace([mesh],24,[],undefined,side);
    const expected=side==="front"||side==="back"?3:9;
    assert.ok(Math.abs(surfaceZ(view,0,0,-100)-expected)<.01);
    assert.ok(toModel(new Vector3(1,0,0),side).cross(new Vector3(0,1,0))
      .distanceTo(toModel(new Vector3(0,0,1),side))<1e-7);
  }
  assert.deepEqual(mesh.attributes.position.array,source);
});

test("rear and side projections keep the nearest source part and reject the hidden one",()=>{
  const pieces=[new BoxGeometry(8,10,3).translate(0,0,2),new BoxGeometry(8,10,2).translate(0,0,-2)];
  for(const [face,target] of [["front",0],["back",1]]){
    const map=analyseFace(pieces,24,[],undefined,face);
    const layer=newTextLayer(face,24,"WI");
    layer.placement.face=face;
    const fit=fitLayer(map,layer,font,.5,1,target,true);
    assert.ok(fit);
    assert.equal(fitsFace(map,fit,font,.5,1-target),false);
    const saved=normalizeRecipe(JSON.parse(JSON.stringify({...emptyRecipe(),layers:[fit]})));
    assert.equal(saved.layers[0].placement.face,face);
  }
});

test("vertical band follows the long contour and refuses excluded parts",()=>{
  const text=newTextLayer("strip",24,"WINC");
  text.style.text_size_mm=1.3;
  const m=analyseFace([new PlaneGeometry(4,18)],24);
  const fit=fitSideEdge(m,text,font,.5,0);
  assert.ok(fit);
  assert.equal(fit.placement.rotation_deg,-90);
  assert.ok(fitsFace(m,fit,font,.5,0));
  assert.equal(fitSideEdge(m,text,font,.5,2),null);
  assert.equal(fitSideEdge(m,text,font,3,0),null);
});

test("recommendations balance legibility and letter height without changing text",()=>{
  const make=(size,angle)=>{
    const l=newTextLayer("r",24,"WINC");
    l.style.text_size_mm=size;l.placement.rotation_deg=angle;return l;
  };
  const list=[make(1.1,90),make(1.0,0),make(2.0,90)];
  assert.deepEqual(rankLayouts(list).map(l=>l.style.text_size_mm),[2,1,1.1]);
  assert.ok(list.every(l=>l.content.value==="WINC"));
});

import {trialFit,trialOrder} from "../../../src/features/editor/lib/layoutTrials.ts";
import {slopes} from "../../../src/features/editor/lib/layoutFaces.ts";

test("trial search finishes the current size before proposing a resize",()=>{
  const trials=Array.from(trialOrder(24,"left","WINC"));
  assert.deepEqual(trials[0],{size:24,face:"left",twoRows:false});
  const larger=trials.findIndex(t=>t.size>24);
  assert.equal(larger,20);
  assert.ok(["top","bottom"].every(f=>trials.slice(0,larger).some(t=>t.face===f)));
  assert.equal(trials[larger].size,25);
  assert.ok(trials.slice(larger).every(t=>t.size>24));
  assert.equal([...trialOrder(24,"front"," ")].length,0);
  assert.ok([...trialOrder(499,"front","W")].every(t=>!t.twoRows && t.size<=500));
});

test("sloped frames preserve handedness, depth and original vertices",()=>{
  const g=new PlaneGeometry(14,10).translate(0,0,2);
  const snapshot=g.attributes.position.array.slice();
  for(const side of slopes){
    const normal=toModel(new Vector3(0,0,1),side);
    const right=toModel(new Vector3(1,0,0),side);
    const up=toModel(new Vector3(0,1,0),side);
    assert.ok(right.cross(up).distanceTo(normal)<1e-7);
    assert.ok(toFace(normal.clone(),side).distanceTo(new Vector3(0,0,1))<1e-7);
    const map=analyseFace([g],24,[],undefined,side);
    assert.ok(Math.abs(surfaceZ(map,0,0,-100)-2/normal.z)<.01);
  }
  assert.deepEqual(g.attributes.position.array,snapshot);
});

test("size proposals preserve owners, process rules and the original recipe",()=>{
  const map=analyseFace([new PlaneGeometry(4,2)],24);
  const l=newTextLayer("trial",24,"WINC");
  const before=JSON.stringify(l);
  const rules={...template("full"),minText:1};
  const fit=trialFit(map,l,font,rules,24,48,0);
  assert.ok(fit);
  assert.equal(fit.style.text_size_mm,1);
  assert.ok(fitsFace(analyseFace([new PlaneGeometry(8,4)],48),fit,font,.5,0));
  assert.equal(trialFit(map,l,font,rules,24,48,1),null);
  assert.equal(trialFit(map,l,font,{...rules,margin:2},24,48,0),null);
  assert.equal(trialFit(map,l,font,{...rules,minText:5},24,48,0),null);
  assert.equal(trialFit(map,l,font,{...rules,areas:[]},24,48,0),null);
  assert.equal(trialFit(map,l,font,rules,24,501,0),null);
  assert.equal(JSON.stringify(l),before);
});

import {gentleEdge} from "../../../src/features/editor/lib/faceSafety.ts";
test("grade local turns and cumulative bends independently of the overall slope",()=>{
  const edge=(...degrees)=>degrees.map(d=>({angle:d*Math.PI/180}));
  assert.ok(gentleEdge(edge(-80,-75,-80,-85)));
  assert.ok(!gentleEdge(edge(0,0,-27,-52)));
  assert.ok(!gentleEdge(edge(0,18,36,54,72)));
});

import {separatedLetters} from "../../../src/features/editor/lib/faceSafety.ts";
test("edge readability includes the inside corners of rotated glyph boxes",()=>{
  const box={x:0,y:0,w:1,h:2,angle:0};
  assert.ok(separatedLetters([box,{...box,x:1.2}]));
  assert.ok(!separatedLetters([box,{...box,x:1.2,angle:-Math.PI/8}]));
});
