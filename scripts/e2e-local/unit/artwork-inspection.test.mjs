import test from "node:test";
import assert from "node:assert/strict";
import { Mesh, BoxGeometry, Vector3 } from "three";
import { artworkDirection, spreadLayout, partLabel } from "../../../src/features/editor/lib/artworkInspection.ts";

const part = (x,y,z,offset=0) => new Mesh(new BoxGeometry(x,y,z).toNonIndexed().translate(offset,0,0));

test("home frames the broad surface, including side-on models and reverse relief",()=>{
  assert.ok(artworkDirection([part(.1,5,4)],"").x>.8);
  assert.ok(artworkDirection([part(8,.2,4)],"").y>.8);
  assert.ok(artworkDirection([part(8,7,.2)],"").z>.8);
  assert.ok(artworkDirection([part(8,7,.2)],"0158419cd139cadd").z<0);
});

test("explosion preserves geometry and the assembled size ratio, including a page with one point",()=>{
  for(const n of [1,2,5,7,8,16]){
    const meshes=Array.from({length:n},(_,i)=>i===0?part(0,0,0):part(i,i,1,i));
    const snapshots=meshes.map(m=>m.geometry.attributes.position.array.slice());
    const joined=spreadLayout(meshes,0);
    assert.ok(joined.every(item=>item.scale===joined[0].scale && item.position.equals(joined[0].position)));
    const centres=spreadLayout(meshes,1).map(({scale,position},i)=>{
      const m=meshes[i];
      assert.deepEqual(m.geometry.attributes.position.array,snapshots[i]);
      assert.equal(m.position.length(),0);
      const c=m.geometry.boundingBox.getCenter(new Vector3()).multiplyScalar(scale).add(position);
      assert.ok(Number.isFinite(c.length()));
      return c.toArray().join();
    });
    assert.equal(new Set(centres).size,n);
  }
});

test("known bow names remain scoped to their verified artwork key",()=>{
  const m=part(1,1,1);
  assert.equal(partLabel("3e57ded079ebeadf",2,m,1,false),"#3 字母 S");
  assert.equal(partLabel("other",2,m,1,true),"#3 Part");
  m.userData.pointLayer=true;
  assert.equal(partLabel("other",2,m,1,true),"#3 Points");
});
