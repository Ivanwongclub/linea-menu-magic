import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nearestGaps,rotateSet,inkBounds,moveInk,snapInk,transformSet,validSet} from '../../../src/features/editor/lib/artworkAlignment.ts';
import {newLogoLayer,newTextLayer,emptyRecipe} from '../../../src/features/editor/lib/recipe.ts';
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

import {Mesh, BoxGeometry} from 'three';
import {structureSets} from '../../../src/features/editor/lib/structureSets.ts';

test('group rotation respects the ink pivot and circular text convention',()=>{
  const a=mark('a',-3), b=mark('b',3);
  const [left,right]=rotateSet([a,b],measure,90);
  assert.ok(Math.abs(left.placement.centre_mm.y-3)<1e-8);
  assert.ok(Math.abs(right.placement.centre_mm.y+3)<1e-8);
  assert.equal(right.placement.rotation_deg,90);
  assert.equal(a.placement.rotation_deg,0);
  const text=newTextLayer('c',24,'AB');
  text.placement.layout='circle';
  const [arc]=rotateSet([text,b],l=>measure(l===text?a:l),-15);
  assert.equal(arc.placement.arc_position_deg,345);
  assert.equal(arc.placement.rotation_deg,0);
  assert.deepEqual(rotateSet([a,b],measure,NaN),[]);
});

test('gap readout measures nearest aligned faces and ignores diagonal peers',()=>{
  const box=(x,y=0)=>inkBounds(measure(mark('a',x,2,y)));
  const gaps=nearestGaps(box(0),[box(8),box(3),box(-3),box(0,4),box(4,4)]);
  assert.deepEqual(gaps.map(g=>[g.axis,g.to-g.from]),[['x',1],['x',1],['y',3]]);
});

test('structure navigation keeps every source id, separates styles and part-specific processing',()=>{
  const recipe={...emptyRecipe(),artwork_key:'source',finish_id:'A',part_finishes:{3:'B'}};
  const geo=new BoxGeometry(2,2,2);
  const meshes=Array.from({length:80},(_,i)=>{
    const m=new Mesh(geo);m.userData.sourceParent=Math.floor(i/20);return m;
  });
  const groups=structureSets(meshes,recipe,{areas:[{part:4}]});
  assert.equal(groups.length,6);
  assert.equal(groups.find(g=>g.scoped).indices[0],4);
  assert.equal(groups.find(g=>g.indices.includes(3)).indices.length,1);
  assert.deepEqual(groups.flatMap(g=>g.indices).sort((a,b)=>a-b),meshes.map((_,i)=>i));
  for(const m of meshes)delete m.userData.sourceParent;
  assert.ok(structureSets(meshes,recipe).every(g=>!g.useSource));
  assert.deepEqual(structureSets(meshes.slice(0,4),recipe),[]);
  geo.dispose();
});

import { transfer, validLayout } from "../../../src/features/editor/lib/structureLayout.ts";

test("published groups partition every source part and preserve designer and processing boundaries",()=>{
  const source=[{name:"Shell",indices:[0,1,2]},{name:"Loop",indices:[3]}];
  assert.ok(validLayout(source,4));
  assert.ok(!validLayout(source,5));
  assert.ok(!validLayout([source[0],{name:"Other",indices:[2]}],4));
  assert.ok(!validLayout([source[0],{name:" shell ",indices:[3]}],4));
  const split=transfer(source,new Set([1]),-1,"Insert");
  const moved=transfer(split,new Set([0]),1,"");
  assert.deepEqual(moved.map(g=>g.indices),[[2],[0,3],[1]]);
  assert.deepEqual(transfer(split,new Set([1]),0,""),source);
  const recipe={...emptyRecipe(),artwork_key:"source",finish_id:"A",part_finishes:{1:"B"}};
  const rows=structureSets([{}, {}, {}, {}],recipe,{areas:[{part:2}]},source);
  assert.deepEqual(rows.map(g=>g.indices),[[0],[1],[2],[3]]);
  assert.equal(rows[2].scoped,true);
  assert.equal(rows[3].name,"Loop");
  assert.deepEqual(structureSets([{},{}],recipe,null,source),[]);
});

import {describeParts,matchPattern,suggestedNames} from "../../../src/features/editor/lib/structureProfile.ts";

test("structure suggestions distinguish positions and template transfer respects reordered source parts",()=>{
  const meshes=[-4,0,4].map(x=>new Mesh(new BoxGeometry(1,5,1).toNonIndexed().translate(x,0,0)));
  const profile=describeParts(meshes);
  const layout=suggestedNames(profile,[{indices:[0]},{indices:[1]},{indices:[2]}],true);
  assert.ok(validLayout(layout,3));
  assert.match(layout[0].name,/Left.*Strip/);
  const pattern={profile,layout};
  const target=profile.slice().reverse();
  assert.deepEqual(matchPattern(pattern,target).map(g=>g.indices),[[2],[1],[0]]);
  assert.equal(matchPattern(pattern,target.slice(1)),null);
  assert.equal(matchPattern(pattern,target.map(r=>r.map((v,i)=>i===3?v*2:v))),null);
  const duplicate=[profile[0],profile[0],profile[2]];
  assert.equal(matchPattern({layout,profile:duplicate},duplicate),null);
  assert.ok(matchPattern({layout:[{name:"Pair",indices:[0,1]},layout[2]],profile:duplicate},duplicate));
  assert.equal(matchPattern({profile:[null],layout:[layout[0]]},[profile[0]]),null);
  meshes.forEach(m=>{m.geometry.dispose();m.material.dispose()});
});

test('box selection includes overlapping centres, honours isolation and moves across groups',async()=>{
 const {inStructureBox}=await import('../../../src/features/editor/lib/structureProfile.ts');
 const {transfer,validLayout}=await import('../../../src/features/editor/lib/structureLayout.ts');
 const centres=[[.1,.1],[.4,.3],[.4,.3],[.8,.9]];
 const hits=inStructureBox(centres,[.6,.6],[.2,.2]);
 assert.deepEqual(hits,[1,2]);
 assert.deepEqual(inStructureBox(centres,[0,0],[1,1],new Set([1,3])),[1,3]);
 const rows=[{name:'A',indices:[0,1]},{name:'B',indices:[2]},{name:'C',indices:[3]}];
 const moved=transfer(rows,new Set(hits),2,'C');
 assert.deepEqual(moved,[{name:'A',indices:[0]},{name:'C',indices:[1,2,3]}]);
 assert(validLayout(moved,4));
 assert.deepEqual(rows[0].indices,[0,1]);
});
