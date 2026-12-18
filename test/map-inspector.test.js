import test from 'node:test';
import assert from 'node:assert/strict';
import { MapInspector } from '../src/ui/map-inspector.js';

function preview(options={}) {
  const calls=[];
  const ui=/** @type {any} */({panel:{addEventListener(){},classList:{add(){},remove(){}}},canvas:{getContext:()=>({})},angles:{},clock:{},onError:error=>{throw error;}});
  const inspector=new MapInspector(ui);
  inspector.view.draw=()=>{};
  const gpu={resetStates(){},destroy(){},async advance(count,p,dt){calls.push({count,dt});return new Float32Array(4);}};
  inspector.open({fork:()=>gpu},1,2,{l1:1,l2:1,m1:1,m2:1},options);
  return {inspector,calls,ui};
}

test('static preview uses the map timestep and stops at exactly its fixed count',async()=>{
  const {inspector,calls,ui}=preview({dt:1/960,limit:1000});
  for(let i=0;i<100;i++)await inspector.tick(.1,false,1);
  assert.equal(calls.reduce((sum,c)=>sum+c.count,0),1000);
  assert.ok(calls.every(c=>c.dt===1/960));
  assert.match(ui.clock.textContent,/1.042 s.*1000 steps.*complete/);
  inspector.restart();
  await inspector.tick(1,true,1);
  assert.equal(inspector.steps,0);
  await inspector.tick(.01,false,1);
  assert.ok(inspector.steps>0&&inspector.steps<1000);
});

test('live preview catches up while paused and follows completed map steps without overshooting',async()=>{
  const {inspector,ui}=preview();
  await inspector.tick(0,true,1,1300);
  assert.equal(inspector.steps,512);
  assert.match(ui.clock.textContent,/catching up/);
  await inspector.tick(0,true,1,1300);
  await inspector.tick(0,true,1,1300);
  assert.equal(inspector.steps,1300);
  await inspector.tick(10,false,8,1300);
  assert.equal(inspector.steps,1300);
  await inspector.tick(0,false,1,1317);
  assert.equal(inspector.steps,1317);
  inspector.close();
  await inspector.tick(1,false,1,1400);
  assert.equal(inspector.steps,1317);
});
