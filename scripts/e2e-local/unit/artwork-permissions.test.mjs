import test from "node:test";
import assert from "node:assert/strict";
import {BoxGeometry} from "three";
import {FontLoader} from "three/examples/jsm/loaders/FontLoader.js";
import {readFileSync} from "node:fs";
import {analyseArtwork} from "../../../src/features/admin/artwork/analysis.ts";
import {projection,measureTrial} from "../../../src/features/editor/lib/surfaceTrial.ts";
import {restrictFace,rulesSchema,storedRules,template} from "../../../src/features/editor/lib/processingRules.ts";
import {attachTrials,matchesTrial} from "../../../src/features/editor/lib/trialIndex.ts";
import {obscured} from "../../../src/features/editor/lib/surfaceText.ts";

const font=new FontLoader().parse(JSON.parse(readFileSync("public/fonts/poppins-semibold.typeface.json","utf8")));
const parts=[new BoxGeometry(24,15,1),new BoxGeometry(6,6,1).translate(0,0,1)];
const get=projection(parts,[12,12]);
const base=template("full"),a=base.areas[0];
test("legacy rules stay front only, scoped release must not downgrade to v1",()=>{
  assert.equal(storedRules(base).version,1);
  assert.equal(storedRules({...base,areas:[{...a,part:0}]}).version,2);
  assert.equal(storedRules({...base,areas:[{...a,face:"back"}]}).version,2);
  for(const bad of [{part:-1},{part:1.2},{face:"rear"}])
    assert.equal(rulesSchema.safeParse({...base,areas:[{...a,...bad}]}).success,false);
  assert.ok(!restrictFace(get("back"),base,"engrave","back").cells.some(Boolean));
});
test("visible owner, hidden rear piece, full and partial denials, separated process grants",()=>{
  assert.equal(get("back").owner.includes(1),false);
  const rules={...base,areas:[{...a,part:1,mode:"deny"},a,{...a,face:"back",part:1}]};
  const m=restrictFace(get("front"),rules,"printLogo");
  assert.ok(m.cells.some(Boolean));
  assert.ok(m.cells.every((v,i)=>!v||m.owner[i]===0));
  assert.ok(obscured(m,0,0,0,{x:0,y:0,z:-24}));
  for(const op of ["print","engrave","printLogo","engraveLogo"])
    assert.ok(!restrictFace(get("back"),rules,op,"back").cells.some(Boolean));
  const split={...base,areas:[{...a,logo:false},{...a,print:false}]};
  assert.ok(!restrictFace(m,split,"printLogo").cells.some(Boolean));
  assert.ok(restrictFace(m,split,"engraveLogo").cells.some(Boolean));
});
test("unseen upload IDs follow worker trial, live rules, replacement, missing data and rollback",()=>{
  const models=[{key:"aabbccddeeff0011",cards:[]},{key:"aabbccddeeff0022",cards:[]}];
  const [first,second]=models.map(m=>m.key);
  const initial=analyseArtwork(parts,[12,12],"New Plate",font).trial;
  const report=measureTrial(get,font,{...base,sizeMm:32,areas:[{...a,face:"back",part:0}]});
  assert.equal(report.face,"back");assert.equal(report.logo,0);
  const index={[first]:{...initial,revision:0},[second]:{...report,revision:2}};
  const [one,two]=attachTrials(models,index);
  assert.ok(matchesTrial(one,"front")&&matchesTrial(one,"logo"));
  assert.ok(matchesTrial(two,"text")&&!matchesTrial(two,"front")&&!matchesTrial(two,"logo"));
  assert.equal(two.trial.extent,32);
  assert.ok(matchesTrial(attachTrials([two],{})[0],"pending"));
  assert.ok(matchesTrial(attachTrials([one],{[first]:{revision:3}})[0],"pending"));
  assert.equal(attachTrials([one],index).length,1);
  assert.deepEqual(attachTrials(models,index),[one,two]);
  assert.equal(measureTrial(get,font,{...base,areas:[]}).size,0);
});
