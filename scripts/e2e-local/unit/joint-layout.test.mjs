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
