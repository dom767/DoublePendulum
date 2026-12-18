import test from 'node:test';
import assert from 'node:assert/strict';
import { productionPoints, compileProduction, importProduction, islandLocations } from '../src/story/production-timeline.js';
import { ProductionPlayer } from '../src/story/production-player.js';
import { createEnsemble, DEG, pixelInitial } from '../src/physics/ensemble.js';
import { step } from '../src/physics/integrator.js';
import { defaults, DT } from '../src/physics/pendulum.js';

function fixture() {
  const context=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),measureText:()=>({width:20})},{get:(t,k)=>k in t?t[k]:()=>{}});
  const canvas=()=>({width:0,height:0,clientWidth:40,clientHeight:32,getContext:()=>context});
  const calls=[],forks=[];
  const source={fork(){
    let states=new Float32Array(4);
    const gpu={destroyed:false,maxCount:131072,
      destroy(){this.destroyed=true;},
      resetStates(initial){states=initial.slice();calls.push({gpu,kind:'reset',states:states.slice()});},
      async advance(count,p,dt){calls.push({gpu,kind:'advance',count,p,dt});return states.slice();},
      async advanceVarying(count,at){calls.push({gpu,kind:'varying',count,first:at(0),last:at(count-1)});return states.slice();},
      async advanceInPlace(count,p,dt){calls.push({gpu,kind:'inplace',count,p,dt});},
      async readColours(){return new Uint8ClampedArray(states.length);}
    };forks.push(gpu);return gpu;
  }};
  globalThis.document=/** @type {any} */({createElement:canvas});
  globalThis.devicePixelRatio=1;
  globalThis.getComputedStyle=/** @type {any} */(()=>({getPropertyValue:()=>''}));
  globalThis.ImageData=/** @type {any} */(class {constructor(w,h){this.width=w;this.height=h;this.data=new Uint8ClampedArray(w*h*4);}});
  const player=new ProductionPlayer(source,/** @type {any} */(canvas()),defaults);
  return {player,calls,forks};
}

test('two-minute script exports and validates every editable point atomically',()=>{
  const timeline=compileProduction();assert.equal(timeline.duration,120);assert.equal(timeline.entries.length,15);
  assert.deepEqual(timeline.entries.map(p=>p.start),[0,8,18,28,38,46,51,60,70,80,88,96,103,110,115]);
  const file={version:3,points:productionPoints.map(p=>({...p}))};file.points[0].heading='Edited opening';
  assert.equal(importProduction(JSON.parse(JSON.stringify(file)))[0].heading,'Edited opening');
  file.points[1].id=file.points[0].id;assert.throws(()=>importProduction(file));
  assert.throws(()=>importProduction({version:2,points:productionPoints}));
});

test('all stages run, exact neighbours replay 2000 steps, and every map receives 2000 steps',async()=>{
  const {player,calls,forks}=fixture();const seen=new Set();
  for(let i=0;i<10000&&player.elapsed<120;i++) {
    const frame=await player.tick(.1,false);seen.add(frame.point.id);
  }
  assert.equal(player.elapsed,120);assert.equal(seen.size,15);
  const gridSizes=calls.filter(c=>c.gpu===forks[0]&&c.kind==='reset').map(c=>c.states.length/4);
  assert.deepEqual(gridSizes,[1,9,256,4096,9]);
  const previews=calls.filter(c=>c.gpu===forks[2]&&c.kind==='reset');assert.equal(previews.length,4);
  const replaySteps=[];let replay=-1;
  for(const call of calls.filter(c=>c.gpu===forks[2])) {
    if(call.kind==='reset')replaySteps[++replay]=0;
    else if(call.kind==='advance')replaySteps[replay]+=call.count;
  }
  assert.deepEqual(replaySteps,[2000,2000,2000,2000]);
  for(let i=0;i<4;i++) {
    const domain=islandLocations[i];
    for(let cell=0;cell<4;cell++) {
      const angles=pixelInitial(40,32,16+Math.floor(cell/2),20+cell%2,domain);
      assert.equal(previews[i].states[cell*4],Math.fround(angles[0]));
      assert.equal(previews[i].states[cell*4+1],Math.fround(angles[1]));
    }
  }
  const mapRuns=[];let current=null;
  for(const call of calls.filter(c=>c.gpu===forks[1])) {
    if(call.kind==='reset'){if(current!==null)mapRuns.push(current);current=0;}
    if(call.kind==='inplace')current+=call.count;
  }
  mapRuns.push(current);assert.equal(mapRuns.length,6);assert.ok(mapRuns.slice(1).every(n=>n===2000));
  player.dispose();assert.ok(forks.every(g=>g.destroyed));
});

test('zero-duration points remain ordered and paused playback freezes authored time',async()=>{
  const {player,calls}=fixture();player.setTimeline(productionPoints.map(p=>({...p,duration:0})));
  for(let i=0;i<400&&player.index<14;i++)await player.tick(.1,false);
  assert.equal(player.index,14);assert.ok(calls.some(c=>c.kind==='reset'&&c.states.length===4096*4));player.dispose();
  const next=fixture().player;await next.tick(.1,false);const time=next.elapsed;
  await next.tick(10,true);assert.equal(next.elapsed,time);next.dispose();
});

test('cancelling pending GPU work retires resources without painting a stale frame',async()=>{
  const {player,forks}=fixture();let resolve=(_value)=>{};
  forks[0].advance=()=>new Promise(r=>{resolve=r;});
  const pending=player.tick(.1,false);player.dispose();assert.equal(forks[0].destroyed,false);
  resolve(new Float32Array(4));assert.equal(await pending,null);assert.ok(forks.every(g=>g.destroyed));
});

test('the nine nearby initial conditions visibly separate within sixteen simulation seconds',()=>{
  const initial=createEnsemble(3,{center1:110,center2:100,span1:.02,span2:.02}).initial;
  let states=Array.from({length:9},(_,i)=>Array.from(initial.subarray(i*4,i*4+4)));
  assert.ok(Math.abs(states[0][0]-states[8][0])<.02*DEG);
  for(let i=0;i<16/DT;i++)states=states.map(s=>step(s,defaults,DT));
  const separation=Math.max(...states.map(s=>Math.hypot(...s.slice(0,2).map((angle,i)=>Math.atan2(Math.sin(angle-states[0][i]),Math.cos(angle-states[0][i]))))));
  assert.ok(separation>1,'At least one radian of wrapped angular separation is visible');
});
