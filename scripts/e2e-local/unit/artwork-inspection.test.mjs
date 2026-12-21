import test from "node:test";
import assert from "node:assert/strict";
import { Box3, PerspectiveCamera, Mesh, BoxGeometry, Vector3 } from "three";
import { artworkDirection, artworkHome, spreadLayout, partLabel } from "../../../src/features/editor/lib/artworkInspection.ts";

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

test("the shared home fits separated, slender and reverse-facing artwork at desktop and mobile aspects", () => {
  for (const [meshes, key] of [
    [[part(1, 2, 1), part(3, 2, 1, 18)], ""],
    [[part(2, 20, 0.8)], ""],
    [[part(0.3, 5, 4)], ""],
    [[part(8, 7, 2)], "0158419cd139cadd"],
  ]) {
    const centre = new Box3();
    for (const m of meshes) centre.expandByObject(m);
    const target = centre.getCenter(new Vector3());
    const { direction, distance } = artworkHome(meshes, key);
    for (const aspect of [0.53, 1, 1.8]) {
      const camera = new PerspectiveCamera(35, aspect, 0.01, 1000);
      camera.position.copy(target).addScaledVector(direction, distance / Math.min(1, aspect));
      camera.lookAt(target);
      camera.updateMatrixWorld();
      let extent = 0;
      for (const m of meshes) {
        const p = m.geometry.getAttribute("position");
        for (let i = 0; i < p.count; i++) {
          const v = new Vector3().fromBufferAttribute(p, i).project(camera);
          extent = Math.max(extent, Math.abs(v.x), Math.abs(v.y));
          assert.ok(v.z > -1 && v.z < 1);
        }
      }
      assert.ok(extent <= 0.841);
      if (aspect === 1) assert.ok(extent > 0.83);
    }
  }
});

test("end faces remain visible when the walls of a round body dominate", () => {
  const walls = [part(0.01, 10, 9, -5), part(0.01, 10, 9, 5)];
  assert.ok(artworkDirection(walls, "").x > 0.9);
  assert.ok(artworkHome(walls, "").direction.z > 0.8);
});
