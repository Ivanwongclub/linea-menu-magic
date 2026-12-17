import assert from "node:assert/strict";
import test from "node:test";
import {Mesh, BoxGeometry, Group, Points} from "three";
import {convertSurface,projectedOpenings,parseSurface} from "../../../src/features/admin/artwork/conversion.ts";
import {digest} from "../../../src/features/admin/artwork/intake.ts";

test("release preserves indexed vertices, translations, layers and every triangle",async()=>{
  const source=new Group();
  const a=new Mesh(new BoxGeometry(4.125,2,1));
  const b=a.clone(); b.position.x=10;
  source.add(a,b);
  const packed=[];
  const result=await convertSurface(source,async blob=>{
    const stream=blob.stream().pipeThrough(new DecompressionStream("gzip"));
    packed.push(...new Float32Array(await new Response(stream).arrayBuffer()));
    return digest(await blob.arrayBuffer());
  });
  assert.deepEqual(result.layers,[12,12]);
  assert.equal(packed.length,24*18);
  assert.equal(packed[0],2.0625);
  assert.equal(packed[12*18],12.0625);
  assert.equal(a.geometry.attributes.position.getX(0),2.0625);
});
test("reject incomplete STL and unsupported point clouds",async()=>{
  const bytes=new ArrayBuffer(134);
  await assert.rejects(parseSurface({paths:["test.stl"],bytes:134,sha:await digest(bytes)},bytes),/STL/);
  await assert.rejects(convertSurface(new Points(),async()=>""),/Static/);
});
test("projected voids exclude exterior and tiny raster gaps",()=>{
  const owner=new Int32Array(100);
  for(let i=0;i<3;i++)owner.fill(-1,22+i*10,25+i*10);
  owner.fill(-1,0,10);owner[88]=-1;
  assert.equal(projectedOpenings({owner,size:10}),1);
});
