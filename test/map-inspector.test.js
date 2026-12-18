import { MapPreviews } from '../src/ui/map-previews.js';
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

test('fixed preview keeps running and freezes an exact 1000-step ghost',async()=>{
  const {inspector,calls,ui}=preview({dt:1/120});
  for(let i=0;i<100;i++)await inspector.tick(.1,false,1);
  assert.ok(inspector.steps>1000);
  assert.ok(calls.every(c=>c.dt===1/120));
  assert.deepEqual(Array.from(inspector.ghost),[1000,1000,0,0]);
  const frozen=inspector.ghost.slice();
  await inspector.tick(1,false,1);
  assert.deepEqual(inspector.ghost,frozen);
  assert.equal(ui.clock.textContent,`t = ${(inspector.steps/120).toFixed(3)} s`);
  assert.equal(ui.stepCount.textContent,`${inspector.steps} steps`);
  inspector.restart();
  assert.equal(inspector.ghost,null);
  await inspector.tick(1,true,1);
  assert.equal(inspector.steps,0);
  await inspector.tick(.01,false,1);
  assert.ok(inspector.steps>0&&inspector.steps<1000);
});

test('catch-up batches stop exactly at the ghost boundary before continuing',async()=>{
  const {inspector}=preview();
  for(let i=0;i<2;i++)await inspector.tick(0,true,1,1500);
  assert.equal(inspector.steps,1000);
  assert.equal(inspector.ghost[0],1000);
  await inspector.tick(0,true,1,1500);
  assert.equal(inspector.steps,1500);
  assert.equal(inspector.ghost[0],1000);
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


test('Shift selections keep independent previews and a normal selection closes all previous panels',async()=>{
  const created=[],removed=[];
  function fake(){return {initial:null,closed:0,ticks:0,open(_source,a,b){this.initial=[a,b];},close(){this.initial=null;this.closed++;},async tick(){this.ticks++;}};}
  const primary=fake();
  const group=new MapPreviews(/** @type {any} */(primary),()=>{
    const inspector=fake();created.push(inspector);
    return {inspector:/** @type {any} */(inspector),remove(){removed.push(inspector);}};
  });
  group.open({},1,2,{},{});
  group.open({},2,1,{},{},true);group.open({},.5,.6,{},{},true);
  assert.deepEqual(primary.initial,[1,2]);assert.equal(created.length,2);
  await group.tick(.1,false,1);
  assert.equal(primary.ticks,1);assert.ok(created.every(inspector=>inspector.ticks===1));
  group.closeOne(/** @type {any} */(created[0]));
  assert.equal(group.extra.length,1);assert.equal(removed.length,1);
  group.open({},.3,.4,{},{});
  assert.equal(group.extra.length,0);assert.equal(removed.length,2);
  assert.deepEqual(primary.initial,[.3,.4]);assert.ok(created.every(inspector=>inspector.initial===null));
  group.close();assert.equal(primary.initial,null);
});
