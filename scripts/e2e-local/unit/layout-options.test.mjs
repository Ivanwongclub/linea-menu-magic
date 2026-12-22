import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PlaneGeometry} from "three";
import {FontLoader} from "three/examples/jsm/loaders/FontLoader.js";
import {analyseFace} from "../../../src/features/editor/lib/faceSafety.ts";
import {newTextLayer,newLogoLayer} from "../../../src/features/editor/lib/recipe.ts";
import {pairOptions,upright} from "../../../src/features/editor/lib/layoutOptions.ts";
import {disjoint} from "../../../src/features/editor/lib/multiLayout.ts";
import {previewRules,template} from "../../../src/features/editor/lib/processingRules.ts";

const text=newTextLayer("unseen",24,"WINC"),logo=newLogoLayer("mark",24,1.6);
const fonts={[text.content.font.key]:new FontLoader().parse(JSON.parse(readFileSync("public/fonts/poppins-semibold.typeface.json")))};
const plane=analyseFace([new PlaneGeometry(18,12)],24);
function options(rules,layers=[text,logo],size=24,keep=false){
  const job=pairOptions(()=>plane,rules,layers,fonts,24,size,keep);
  let step=job.next();
  while(!step.done)step=job.next();
  return step.value;
}
test("new upload produces distinct, upright, collision-free previews without editing sources",()=>{
  const original=structuredClone([text,logo]);
  const choices=options(previewRules);
  assert.equal(choices.length,3);
  assert.equal(new Set(choices.map(pair=>pair.map(l=>l.placement.face).join())).size,3);
  assert.ok(choices.every(pair=>pair.every(upright)&&disjoint(pair,fonts)));
  assert.deepEqual([text,logo],original);
});
test("independent process masks, deny zones, targets and pins remain binding",()=>{
  const area=template("full").areas[0];
  const rules={...previewRules,areas:[{...area,logo:false},{...area,face:"back",multiProcess:true}]};
  assert.ok(options(rules).every(([,mark])=>mark.placement.face==="back"));
  rules.areas.push({...area,face:"back",mode:"deny"});
  assert.deepEqual(options(rules),[]);
  assert.deepEqual(options(previewRules,[{...text,placement:{...text.placement,targetPart:99}},logo]),[]);
  assert.deepEqual(options(previewRules,[{...text,layoutGroup:{pinned:true}},logo]),[]);
});
test("explicit logo direction survives enlargement and size limit is enforced",()=>{
  const angled={...logo,placement:{...logo.placement,rotation_deg:32}};
  const choices=options(previewRules,[text,angled],36,true);
  assert.ok(choices.length&&choices.every(([,l])=>l.placement.rotation_deg===32&&l.content.aspect===1.6));
  assert.deepEqual(options(previewRules,[text,logo],501),[]);
});
