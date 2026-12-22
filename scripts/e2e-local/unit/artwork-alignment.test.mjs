import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inkBounds,moveInk,snapInk,transformSet,validSet} from '../../../src/features/editor/lib/artworkAlignment.ts';
import {newLogoLayer} from '../../../src/features/editor/lib/recipe.ts';
import {placementBoxes} from '../../../src/features/editor/lib/faceSafety.ts';

function mark(id, x, w=2, y=0) {
  const l = newLogoLayer(id,24,2);
  l.content.width_mm=w;
  return moveInk(l,x,y);
}
const measure=l=>placementBoxes(l);
const safe=l=>Math.abs(l.placement.centre_mm.x)<10;
test('rotated artwork and equal gaps use ink edges, not anchor distance',()=>{
  const items=[mark('a',-6),mark('b',0,4),mark('c',7)];
  items[1].placement.rotation_deg=90;
  const box=inkBounds(measure(items[1]));
  assert.ok(Math.abs(box.x.end-1)<1e-8);
  assert.equal(box.y.end,2);
  const out=transformSet(items,measure,'distribute','x');
  assert.deepEqual(out.map(l=>+l.placement.centre_mm.x.toFixed(8)),[-6,.5,7]);
  assert.equal(items[1].placement.centre_mm.x,0);
  assert.deepEqual(transformSet(items.slice(1),measure,'distribute','x'),[]);
});
test('centre and peer snapping, equal spacing and bypass',()=>{
  const bounds=x=>inkBounds(measure(mark('a',x)));
  const t={x:.2,y:.2};
  assert.equal(snapInk(bounds(1),[],{x:-.9,y:1},t).offset.x,-1);
  assert.equal(snapInk(bounds(1),[bounds(3)],{x:1.91,y:1},t).offset.x,2);
  const result=snapInk(bounds(1),[bounds(2),bounds(10)],{x:5.09,y:1},t);
  assert.equal(result.offset.x,5);
  assert.equal(result.lines[0].gap,2);
  assert.deepEqual(snapInk(bounds(1),[],{x:-.9,y:0},{x:0,y:0}).lines,[]);
});
test('group scaling keeps the centre and logo aspect, rejects unsafe members together',()=>{
  const items=[mark('a',2),mark('b',7)];
  const scaled=transformSet(items,measure,1.2);
  assert.ok(Math.abs(inkBounds(scaled.flatMap(measure)).x.middle-4.5)<1e-8);
  assert.equal(scaled[0].content.aspect,2);
  assert.equal(validSet(items,scaled,measure,safe),true);
  const moved=items.map(l=>moveInk(l,4,0));
  assert.equal(validSet(items,moved,measure,safe),false);
  assert.equal(validSet(items,scaled,measure,()=>null),false);
  assert.equal(validSet([...items,mark('other',8)],scaled,measure,safe),false);
  assert.equal(validSet(items,transformSet(items,measure,'middle','x'),measure,safe),false);
  items[1].placement.face='top';
  assert.equal(validSet(items,items,measure,safe),false);
  items[1].placement.face='front';
  items[0].layoutGroup={id:'set',pinned:true,name:'fixed'};
  assert.equal(validSet(items,scaled,measure,safe),false);
  delete items[0].layoutGroup;
  items[0].visible=false;
  assert.equal(validSet(items,scaled,measure,safe),false);
});
