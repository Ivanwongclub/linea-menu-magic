import assert from "node:assert/strict";
import test from "node:test";
import { centre, drawingPoints, neutral, transformPoint } from "../../../src/features/editor/lib/contourEdit.ts";

test("rectangular drawing maps top-left and removes a repeated closing handle",()=>{
  const points=drawingPoints([[-1,1],[1,1],[1,-1],[-1,1],[-1,1]],1600,800);
  assert.deepEqual(points,[[0,0],[1600,0],[1600,800]]);
  assert.deepEqual(centre(points),[800,400]);
});
test("rotate clockwise and scale before nudging, invert for point dragging",()=>{
  const options={scale:150,angle:90,x:2,y:-3};
  const pivot=[800,400];
  assert.deepEqual(transformPoint([900,400],pivot,options),[802,547]);
  assert.deepEqual(transformPoint([802,547],pivot,options,true),[900,400]);
  assert.deepEqual(transformPoint([900,400],pivot,neutral),[900,400]);
});
