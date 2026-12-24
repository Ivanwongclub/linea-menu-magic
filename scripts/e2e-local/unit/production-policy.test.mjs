import test from 'node:test';
import assert from 'node:assert/strict';
import {free,units,expand,enforce,validPolicy,finishKeys} from '../../../src/features/editor/lib/productionPolicy.ts';

const policy={...free,mode:'linked',link:'Band',finishes:['01'],hide:false,text:false};
const groups=units([[3,7],[9]].map(indices=>({indices,policy})).concat([{indices:[11],policy:{...free,mode:'fixed'}}]));
const before={layers:[],finish_id:finishKeys[0],hidden_groups:[]};
const change=patch=>enforce(before,{...before,...patch},groups);

test('linked groups on a new upload use its own indices',()=>{
  assert.deepEqual(expand(groups,[9]).sort((a,b)=>a-b),[3,7,9]);
  assert.deepEqual(change({part_colours:{7:'#abc'}}).part_colours,{3:'#abc',7:'#abc',9:'#abc'});
  assert.equal(change({part_finishes:{3:finishKeys[1]}}),null);
  assert.equal(change({hidden_groups:[9]}),null);
  assert.equal(change({part_colours:{11:'#abc'}}),null);
  assert.equal(change({finish_id:finishKeys[1]}),null);
});
test('check individual decoration rights and deny ambiguous placement',()=>{
  const add=(kind,targetPart)=>change({layers:[{id:'new',kind,placement:{targetPart}}]});
  assert.ok(add('logo',7));
  assert.equal(add('logo',11),null);
  assert.equal(add('text',9),null);
  assert.equal(add('text',null),null);
  assert.ok(add('text',14));
});
test('reject malformed presets and preserve unrestricted recipes',()=>{
  assert.ok(validPolicy(policy));
  assert.equal(validPolicy({...policy,link:' '}),false);
  assert.equal(validPolicy({...policy,finishes:['99']}),false);
  assert.equal(enforce(before,before,[]),before);
  const edited={...before,hidden_groups:[3]};
  assert.equal(enforce(before,edited,[]),edited);
});
