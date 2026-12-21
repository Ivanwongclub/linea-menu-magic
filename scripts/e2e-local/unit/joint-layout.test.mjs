import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {BoxGeometry} from "three";
import {parseHK} from "../../../src/features/editor/lib/hkFont.ts";
import {glyphOutlines} from "../../../src/features/editor/lib/glyphOutlines.ts";
import {emptyRecipe,newLogoLayer,newTextLayer,applyLayerPatch} from "../../../src/features/editor/lib/recipe.ts";
import {missingGlyphs,pairAtSize,splitPair} from "../../../src/features/editor/lib/jointLayout.ts";
import {fitsFace,placementBoxes,overlapsArtwork} from "../../../src/features/editor/lib/faceSafety.ts";
import {sampleMask,projection,measureTrial} from "../../../src/features/editor/lib/surfaceTrial.ts";
import {template,previewRules} from "../../../src/features/editor/lib/processingRules.ts";
import {useEditorStore} from "../../../src/features/editor/store/useEditorStore.ts";
const font=parseHK(readFileSync("public/fonts/NotoSansCJKhk-Regular.otf").buffer);
const get=projection([new BoxGeometry(24,14,2)],[12]);
const word=newTextLayer("t",24,"香港"),logo=newLogoLayer("l",24,1.25);
const rules={...template("full"),sizeMm:24,minText:1};
test("Han input, mixed text, missing glyphs and counters",()=>{
  const latin=newTextLayer("t",24,"ABC");
  assert.equal(latin.content.font.key,"poppins-semibold");
  assert.equal(applyLayerPatch(latin,{content:{value:"設計 ABC"}}).content.font.key,"noto-hk");
  assert.deepEqual(missingGlyphs(font,"設計香港蝴蝶結繁體字ABC123"),[]);
  assert.ok(glyphOutlines(font,"口",1).some(o=>o.holes.length===1));
  assert.ok(missingGlyphs(font,"\u{10FFFF}").length);
  assert.equal(measureTrial(get,font,rules,"\u{10FFFF}").size,0);
});
test("unseen geometry respects independent grants, safe text height and part targets",()=>{
  const pair=pairAtSize(get("front"),rules,word,logo,font,24,24);
  assert.ok(pair&&pair.text.style.text_size_mm>=1);
  assert.ok(fitsFace(sampleMask(get("front"),rules,"front","engrave",true),pair.text,font,.5));
  assert.ok(fitsFace(sampleMask(get("front"),rules,"front","engraveLogo"),pair.logo,undefined,.5));
  assert.equal(overlapsArtwork(placementBoxes(pair.text,font),placementBoxes(pair.logo)),false);
  for(const patch of [{part:3},{logo:false},{mode:"deny"},{engrave:false}]){
    const restricted={...rules,areas:[{...rules.areas[0],...patch}]};
    assert.equal(pairAtSize(get("front"),restricted,word,logo,font,24,48),null);
  }
  assert.equal(pairAtSize(get("front"),rules,word,applyLayerPatch(logo,{placement:{targetPart:4}}),font,24,24),null);
  assert.equal(splitPair(get,rules,word,logo,font),null);
  assert.equal(splitPair(get,previewRules,word,logo,font).text.placement.face,"back");
});
test("two layers share one undo and a revoked permission blocks both",()=>{
  const pair=pairAtSize(get("front"),rules,word,logo,font,24,24);
  const state=useEditorStore.getState;
  state().initialize({...emptyRecipe(),artwork_key:"abdbf990312adc99",layers:[word,logo]},"test");
  const before=state().recipe.layers;
  useEditorStore.setState({faceCheck:l=>l.kind==="text"});
  state().applyPair(pair);
  assert.equal(state().recipe.layers,before);
  useEditorStore.setState({faceCheck:()=>true});
  state().applyPair(pair);
  assert.deepEqual(state().recipe.layers,[pair.text,pair.logo]);
  state().undo();
  assert.deepEqual(state().recipe.layers,before);
});

import {arrange,disjoint} from "../../../src/features/editor/lib/multiLayout.ts";
import {processFaces,toFace,toModel} from "../../../src/features/editor/lib/layoutFaces.ts";
import {Vector3} from "three";
const fonts={"noto-hk":font};
test("future upload: top and bottom transform and grant only the configured process",()=>{
  const project=projection([new BoxGeometry(24,12,9)],[12]);
  for(const face of processFaces){
    const p=new Vector3(1,2,3);
    assert.ok(toFace(toModel(p.clone(),face),face).distanceTo(p)<1e-8);
  }
  const area={...rules.areas[0],face:"top",part:0};
  const solve=areas=>arrange(project,{...rules,areas},[word,logo],fonts,24,24);
  assert.equal(solve([area]),null);
  const grant={...area,multiProcess:true};
  assert.deepEqual(solve([grant]).map(l=>l.placement.face),["top","top"]);
  assert.equal(solve([grant,{...grant,mode:"deny"}]),null);
  assert.equal(solve([{...grant,part:1}]),null);
  const report=measureTrial(project,font,{...rules,areas:[{...grant,logo:false},{...grant,face:"bottom"}]},"香港");
  assert.equal(report.face,"top");
  assert.equal(report.multiFaces,"top/bottom");
  assert.equal(report.combined,false);
});
test("one four-layer operation skips hidden work, rejects collisions and rechecks grants before applying",()=>{
  const layers=[word,logo,newTextLayer("t2",24,"設計"),newLogoLayer("l2",24,1.25),{...word,id:"hidden",visible:false}];
  const fit=arrange(get,previewRules,layers,fonts,24,24);
  assert.equal(fit.length,4);
  assert.ok(disjoint(fit,fonts));
  assert.ok(!disjoint([fit[0],fit[0]],fonts));
  const state=useEditorStore.getState;
  state().initialize({...emptyRecipe(),layers},"test");
  const before=state().recipe.layers;
  useEditorStore.setState({layoutFonts:{fonts,getMap:get},faceCheck:l=>l.id!=="l2"});
  state().applyLayout(fit);
  assert.equal(state().recipe.layers,before);
  useEditorStore.setState({faceCheck:()=>true});
  state().applyLayout(fit);
  assert.deepEqual(state().recipe.layers,[...fit,before[4]]);
  state().undo();
  assert.deepEqual(state().recipe.layers,before);
});

import {normalizeRecipe} from "../../../src/features/editor/lib/recipe.ts";
import {reviewSize,nearbyFaces} from "../../../src/features/editor/lib/layoutReview.ts";

test("layout groups on an unseen model retain names, pin, copy without collision and undo",()=>{
  const project=projection([new BoxGeometry(24,16,8)],[12]);
  const fit=arrange(project,previewRules,[word,logo],fonts,24,24);
  const state=useEditorStore.getState;
  state().initialize({...emptyRecipe(),layers:fit},"sets");
  useEditorStore.setState({faceCheck:()=>true,layoutFonts:{getMap:project,fonts}});
  state().groupLayout(["t","l"],"Brand");
  const id=state().recipe.layers[0].layoutGroup.id;
  state().editLayoutGroup(id,{name:" 正面 "});
  state().editLayoutGroup(id,"pin");
  const original=state().recipe.layers;
  assert.equal(normalizeRecipe(JSON.parse(JSON.stringify(state().recipe))).layers[0].layoutGroup.name,"正面");
  assert.equal(arrange(project,previewRules,original,fonts,24,32),null);
  assert.equal(state().copyLayoutGroup(id,24,{...rules,areas:[]}),false);
  assert.equal(state().copyLayoutGroup(id,24,previewRules),true);
  const next=state().recipe.layers;
  assert.equal(next.length,4);
  assert.equal(next[0],original[0]);
  assert.ok(disjoint(next,fonts));
  assert.equal(next[2].layoutGroup.pinned,false);
  assert.notEqual(next[2].layoutGroup.id,id);
  state().undo();
  assert.deepEqual(state().recipe.layers,original);
  state().editLayoutGroup(id,"unpack");
  assert.ok(state().recipe.layers.every(l=>!l.layoutGroup));
});
test("readability uses the short logo edge and checks recessed faces across thin material",()=>{
  const small={...logo,content:{...logo.content,width_mm:1.2,aspect:2}};
  assert.deepEqual(reviewSize(small,1,.0701),{small:true,span:.6,stroke:.07});
  const back={...small,placement:{...small.placement,face:"back"}};
  assert.equal(nearbyFaces([small,back],projection([new BoxGeometry(24,14,.25)],[12]),fonts,.5),true);
  assert.equal(nearbyFaces([small,back],get,fonts,.5),false);
});
