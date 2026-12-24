import test from 'node:test';
import assert from 'node:assert/strict';
import {decorationDetails} from '../../../src/features/sales/decorationDetails.ts';
test('customer-facing proof excludes hidden parts, hidden text, and transparent logos',()=>{
 const text={kind:'text',placement:{targetPart:4},relief:{type:'deboss',depth_mm:0.12}};
 assert.deepEqual(decorationDetails([text,{...text,visible:false},{...text,kind:'logo',opacity:0},{...text,placement:{targetPart:3}}],[3]),
 [{kind:'text',method:'deboss',part:5,depth:0.12}]);
});
test('print has no physical depth and unspecified finishing remains unconfirmed',()=>{
 assert.deepEqual(decorationDetails([{kind:'logo',relief:{type:'printed',depth_mm:0.15}},{kind:'text'}]),
 [{kind:'logo',method:'printed',part:null,depth:null},{kind:'text',method:undefined,part:null,depth:null}]);
});
test("production placement retains zero coordinates and excludes hidden parts",()=>{
 const layer={kind:"logo",placement:{centre_mm:{x:0,y:-1.2},targetPart:1,face:"right",rotation_deg:45}};
 const [row]=decorationDetails([layer]);
 assert.deepEqual(row.position,{x:0,y:-1.2});
 assert.equal(row.face,"right");
 assert.equal(row.angle,45);
 assert.deepEqual(decorationDetails([layer],[1]),[]);
});
