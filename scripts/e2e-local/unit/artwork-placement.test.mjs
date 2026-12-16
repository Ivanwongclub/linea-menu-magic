import test from "node:test";
import assert from "node:assert/strict";
import { PlaneGeometry, BufferGeometry, BufferAttribute } from "three";
import { displayFace,fitPath,fitsMarks,translate,usableFace } from "../../../src/features/editor/lib/artworkPlacement.ts";
import { examples,exampleGeometry } from "../../../src/features/editor/lib/artworkExamples.ts";
import { rulesSchema,template } from "../../../src/features/editor/lib/processingRules.ts";

const centred={x:191.5,y:191.5};
const mark={...centred,w:20,h:20,angle:0};
const ink=Array.from({length:4},()=>({w:25,h:35}));
test("four real through holes block even a logo covering their entire perimeter",()=>{
  const g=exampleGeometry(examples[0]);
  const map=displayFace([g],examples[0].layers);
  for(const dx of [-1,1])for(const dy of [-1,1]){
    assert.equal(fitsMarks(map,[{...mark,x:191.5+dx*2.6*map.scale,y:191.5+dy*2.6*map.scale,w:60,h:60}],.5),-1);
  }
  const result=fitPath(map,ink,.5,"curve");
  assert.ok(result&&result.marks[0].angle!==result.marks[1].angle);
  assert.equal(translate(map,result,centred,.5),null);
  assert.equal(translate(map,result,{x:-10,y:0},.5),null);
  assert.equal(fitsMarks(map,result.marks,.5),0);
});
test("sample paths fit a plate and an asymmetric pull without using the suspension hole",()=>{
  for(const model of examples.slice(1)){
    const map=displayFace([exampleGeometry(model)],model.layers);
    const fit=fitPath(map,ink,.5);
    assert.ok(fit);
    assert.equal(fitsMarks(map,fit.marks,.5),0);
    assert.equal(fitPath(map,ink,.5,"auto",5),null);
  }
});
test("one component can span chunks but distinct components cannot be bridged",()=>{
  const plane=new PlaneGeometry(24,24).toNonIndexed();
  const halves=[0,9].map(i=>new BufferGeometry().setAttribute("position",new BufferAttribute(plane.attributes.position.array.slice(i,i+9),3)));
  assert.equal(fitsMarks(displayFace(halves,[2]),[mark],.5),0);
  assert.equal(fitsMarks(displayFace([plane],[1,1]),[mark],.5),-1);
  assert.throws(()=>displayFace([plane],[1]));
});
test("fixed physical clearances, process permissions and denials survive resizing",()=>{
  const base=displayFace([new PlaneGeometry(24,24)],[2]);
  const rules=template("full");
  rules.areas[0].logo=false;
  assert.equal(fitPath(usableFace(base,rules,"printLogo",24),ink,.5),null);
  const edge={...mark,x:25};
  assert.equal(fitsMarks(usableFace(base,rules,"print",24),[edge],.5),0);
  assert.equal(fitsMarks(usableFace(base,rules,"print",8),[edge],.5),-1);
  rules.areas.push({...rules.areas[0],mode:"deny",x:.48,y:.48,w:.04,h:.04});
  assert.equal(fitsMarks(usableFace(base,rules,"print",24),[mark],.5),-1);
  assert.throws(()=>rulesSchema.parse({...rules,minText:-1}));
});
