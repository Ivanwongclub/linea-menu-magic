import test from "node:test";
import assert from "node:assert/strict";
import {BoxGeometry,BufferGeometry,Float32BufferAttribute} from "three";
import {allocateAtlas} from "../../../src/features/editor/lib/exportAtlas.ts";

test("independent UV islands preserve all input vertices including coincident parts",()=>{
  const g=new BoxGeometry(15,2,1).toNonIndexed();
  const before=g.attributes.position.array.slice();
  const {islands,size}=allocateAtlas([g,g]);
  const boxes=[];
  for(const uv of islands) {
    assert.equal(uv.length,g.attributes.position.count*2);
    for(let i=0;i<uv.length;i+=6){
      const [x,y,r,, ,b]=uv.slice(i,i+6);
      assert.ok(x>=0 && y>=0 && r<=1 && b<=1);
      assert.ok((r-x)*size>=3);
      for(const [left,top,right,bottom] of boxes) assert.ok(x>=right||y>=bottom||r<=left||b<=top);
      boxes.push([x,y,r,b]);
    }
  }
  assert.deepEqual(g.attributes.position.array,before);
  assert.equal(boxes.length,24);
});
test("invalid and indexed surfaces fail before the renderer is allocated",()=>{
  assert.throws(()=>allocateAtlas([]));
  assert.throws(()=>allocateAtlas([new BoxGeometry()]));
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute([0,0,0,1,0,0,0,NaN,0],3));
  assert.throws(()=>allocateAtlas([g]));
});

test("a planar face shares coordinates along the diagonal even with duplicated vertices",()=>{
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute([
    0,0,1, 1,0,1, 1,1,1, 0,0,1, 1,1,1, 0,1,1,
  ],3));
  g.computeBoundingBox();
  const {islands:[uv],planar}=allocateAtlas([g]);
  assert.deepEqual([...planar],[1,1]);
  assert.deepEqual(uv.slice(0,2),uv.slice(6,8));
  assert.deepEqual(uv.slice(4,6),uv.slice(8,10));
});

test("stacked plates share a texel grid on both outer faces before equally sized inner faces",()=>{
  // Each cap occupies 1/12 of the area. The diagonal must not break the
  // brush pattern even when the interior faces come first in the input.
  const plates=[0.5,-0.5,1,-1].map(z=>{
    const g=new BufferGeometry();
    g.setAttribute("position",new Float32BufferAttribute([
      0,0,z, 1,0,z, 1,1,z, 0,0,z, 1,1,z, 0,1,z,
    ],3));
    g.computeBoundingBox();
    return g;
  });
  const side=new BufferGeometry();
  side.setAttribute("position",new Float32BufferAttribute([0,0,-1, 8,0,-1, 0,0,1],3));
  side.computeBoundingBox();
  const {planar,islands}=allocateAtlas([...plates,side]);
  assert.deepEqual([...planar],[0,0,0,0,1,1,1,1,0]);
  for(const uv of islands.slice(2,4)) {
    assert.deepEqual(uv.slice(0,2),uv.slice(6,8));
    assert.deepEqual(uv.slice(4,6),uv.slice(8,10));
  }
  assert.notDeepEqual(islands[2],islands[3]);
});

import {Matrix4} from "three";
import {atlasSteps} from "../../../src/features/editor/lib/exportAtlas.ts";
test("an opening gives thin triangles more texels without changing vertices or triangle order",()=>{
  const g=new BufferGeometry();
  const points=[0,0,0,10,0,0,10,.001,0];
  for(let i=0;i<32;i++)points.push(0,5,0,10,5,0,10,6,0);
  g.setAttribute("position",new Float32BufferAttribute(points,3));
  const before=g.attributes.position.array.slice();
  const normal=allocateAtlas([g]).islands[0];
  const steps=atlasSteps([g],[[{matrix:new Matrix4(),x:3,right:5,y:-1,top:1,floor:-.1}]]);
  let result=steps.next();
  while(!result.done)result=steps.next();
  const uv=result.value.islands[0];
  assert.ok(uv[2]-uv[0]>normal[2]-normal[0]);
  assert.deepEqual(g.attributes.position.array,before);
});
