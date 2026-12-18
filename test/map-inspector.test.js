import test from 'node:test';
import assert from 'node:assert/strict';
import { MapInspector } from '../src/ui/map-inspector.js';

function preview(options={}) {
  const calls=[];
  const ui=/** @type {any} */({panel:{addEventListener(){},classList:{add(){},remove(){}}},canvas:{getContext:()=>({})},angles:{},clock:{},stepCount:{},onError:error=>{throw error;}});
  const inspector=new MapInspector(ui);
  inspector.view.draw=()=>{};
  let steps=0;
  const gpu={resetStates(){steps=0;},destroy(){},async advance(count,p,dt){steps+=count;calls.push({count,dt});return new Float32Array([steps,steps,0,0]);}};
  inspector.open({fork:()=>gpu},1,2,{l1:1,l2:1,m1:1,m2:1},options);
  return {inspector,calls,ui};
}

test('fixed preview keeps running and freezes an exact 2000-step ghost',async()=>{
  const {inspector,calls,ui}=preview({dt:1/240});
  for(let i=0;i<100;i++)await inspector.tick(.1,false,1);
  assert.ok(inspector.steps>2000);
  assert.ok(calls.every(c=>c.dt===1/240));
  assert.deepEqual(Array.from(inspector.ghost),[2000,2000,0,0]);
  const frozen=inspector.ghost.slice();
  await inspector.tick(1,false,1);
  assert.deepEqual(inspector.ghost,frozen);
  assert.equal(ui.clock.textContent,`t = ${(inspector.steps/240).toFixed(3)} s`);
  assert.equal(ui.stepCount.textContent,`${inspector.steps} steps`);
  inspector.restart();
  assert.equal(inspector.ghost,null);
  await inspector.tick(1,true,1);
  assert.equal(inspector.steps,0);
  await inspector.tick(.01,false,1);
  assert.ok(inspector.steps>0&&inspector.steps<2000);
});

test('catch-up batches stop exactly at the ghost boundary before continuing',async()=>{
  const {inspector}=preview();
  for(let i=0;i<4;i++)await inspector.tick(0,true,1,2500);
  assert.equal(inspector.steps,2000);
  assert.equal(inspector.ghost[0],2000);
  await inspector.tick(0,true,1,2500);
  assert.equal(inspector.steps,2500);
  assert.equal(inspector.ghost[0],2000);
});

test('live preview catches up while paused and follows completed map steps without overshooting',async()=>{
  const {inspector,ui}=preview();
  await inspector.tick(0,true,1,1300);
  assert.equal(inspector.steps,512);
  assert.equal(ui.stepCount.textContent,'512 steps');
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


test('outside point previews remain at zero angles without allocating or advancing GPU state',async()=>{
  const {inspector,calls,ui}=preview();
  inspector.open({fork(){assert.fail('Outside points need no GPU simulation');}},Math.PI+.1,0,{l1:1,l2:1,m1:1,m2:1});
  await inspector.tick(100,false,1);
  assert.deepEqual(Array.from(inspector.states),[0,0,0,0]);
  assert.equal(calls.length,0);assert.equal(inspector.steps,0);
  assert.equal(ui.clock.textContent,'t = 0.000 s');
  assert.equal(ui.stepCount.textContent,'0 steps');
  inspector.restart();await inspector.tick(100,false,1,5000);
  assert.equal(inspector.steps,0);assert.equal(inspector.ghost,null);
});
