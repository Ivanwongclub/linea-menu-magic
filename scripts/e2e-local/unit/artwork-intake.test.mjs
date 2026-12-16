import test from "node:test";
import assert from "node:assert/strict";
import {inventory,inspect,transfer} from "../../../src/features/admin/artwork/intake.ts";
const obj="mtllib metal.mtl\nv 0 0 0\nv 1 0 0\nv 1 1 0\nf 1 2 3";
const files=[new File([obj],"A.obj"),new File(["map_Kd metal.png"],"metal.mtl"),new File(["texture"],"metal.png")];
test("no intake with a missing dependency or duplicate path",async()=>{
  for(const set of [files.slice(0,1),files.slice(0,2),files.concat(files[1])]){
    await assert.rejects(inspect(inventory(set)[0],"A",null));
  }
});
test("fingerprint binds the original and companions to the selected SKU",async()=>{
  const job=inventory(files)[0];
  const {manifest:m}=await inspect(job,"A",null);
  assert.equal(m.files.length,3);
  assert.notEqual(m.fingerprint,(await inspect(job,"B",null)).manifest.fingerprint);
  assert.match(m.files[0].sha,/^[a-f0-9]{64}$/);
});
test("only record a complete intake, skip an existing manifest",async()=>{
  const bundle=await inspect(inventory(files)[0],"A",null);
  let committed=false,puts=0;
  const target={exists:async()=>committed,put:async()=>{puts++;},finish:async()=>{committed=true;}};
  const run=stop=>transfer(target,bundle,()=>{},stop);
  assert.equal(await run(()=>puts===1),"paused");
  assert.equal(committed,false);
  assert.equal(await run(()=>false),"done");
  assert.equal(await run(()=>false),"duplicate");
  assert.equal(puts,4);
});
