import test from 'node:test';
import assert from 'node:assert/strict';
import { PanFrames, FullMapJob, renderFullFrame } from '../src/maps/full-frame.js';

const spec={width:80,height:60,domain:{center1:0,center2:0,span1:360,span2:360},p:{l1:1,l2:1,m1:1,m2:1},steps:2000,dtDenom:240,metric:/** @type {const} */('final-angle')};

test('one renderer samples the full screen, integrates all steps once and reads one complete image',async()=>{
  const calls=[],shared=new Uint8ClampedArray(80*60*4);
  const gpu=/** @type {any} */({
    resetMetricStates(states,metric){calls.push('reset');assert.equal(states.length,80*60*4);assert.equal(metric,'final-angle');},
    async advanceMetricInPlace(count,p,metric,dt,offset){calls.push('advance');assert.equal(count,2000);assert.equal(dt,1/240);assert.equal(offset,0);},
    async readColours(mode,count){calls.push('read');assert.equal(mode,0);assert.equal(count,2000);return shared;}
  });
  const colours=await renderFullFrame(gpu,spec);
  assert.deepEqual(calls,['reset','advance','read']);
  shared.fill(123);assert.equal(colours[0],0,'Displayed frames own their readback storage');
});

test('whole-screen pan requests coalesce to the latest view without starting overlapping GPU jobs',async()=>{
  const calls=[];
  /** @type {(value:Uint8ClampedArray)=>void} */ let release=()=>{};
  const frames=new PanFrames(request=>{calls.push(request);return new Promise(resolve=>{release=resolve;});});
  frames.request(spec);const first=frames.pump();
  frames.request({...spec,domain:{...spec.domain,center1:10}});
  frames.request({...spec,domain:{...spec.domain,center1:20}});
  await frames.pump();assert.equal(calls.length,1,'Only one full-screen job is in flight');
  release(new Uint8ClampedArray(80*60*4));await first;
  assert.equal(frames.frame.domain.center1,0,'An older complete image retains its true angle coordinates');
  const latest=frames.pump();assert.equal(calls[1].domain.center1,20);
  release(new Uint8ClampedArray(80*60*4));await latest;
  assert.equal(frames.frame.domain.center1,20);
  assert.equal(frames.pending,null);
});

test('cancelling a whole-frame render prevents its readback from replacing the next view',async()=>{
  /** @type {(value:Uint8ClampedArray)=>void} */ let release=()=>{};
  const frames=new PanFrames(()=>new Promise(resolve=>{release=resolve;}));
  frames.request(spec);const work=frames.pump();frames.cancel();
  release(new Uint8ClampedArray(80*60*4));await work;
  assert.equal(frames.frame,null);assert.equal(frames.pending,null);
  const job=new FullMapJob();const generation=job.begin({target:2000,dtDenom:240});
  job.cancel();assert.notEqual(generation,job.generation);assert.equal(job.complete,false);
});
