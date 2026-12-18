import test from 'node:test';
import assert from 'node:assert/strict';
import { ProgressiveMap } from '../src/maps/progressive-map.js';
import { sampleField } from '../src/physics/ensemble.js';

const spec={width:400,height:200,domain:{center1:0,center2:0,span1:360,span2:360},p:{l1:1,l2:1,m1:1,m2:1},steps:1000,dtDenom:120,metric:/** @type {const} */('final-angle')};

test('2x2 preview precedes independently sampled 1x1 batches with the same duration',async()=>{
  const renderer=new ProgressiveMap(),runs=[],commits=[];let run;
  const gpu=/** @type {any} */({
    resetMetricStates(states){run={initial:states.slice(),steps:0};runs.push(run);},
    async advanceMetricInPlace(count,p,metric,dt,offset){assert.ok(count<=256);assert.equal(offset,run.steps);assert.equal(dt,1/120);run.steps+=count;},
    async readColours(){return new Uint8ClampedArray(run.initial.length);}
  });
  renderer.begin(spec);
  for(let i=0;i<20&&!renderer.complete;i++)await renderer.pump(gpu,(tile,colours)=>commits.push({tile,colours}));
  assert.equal(renderer.complete,true);
  assert.equal(commits[0].tile.isPreview,true);
  assert.equal(commits[0].tile.width,200);assert.equal(commits[0].tile.height,100);
  assert.equal(commits.at(-1).tile.isPreview,false);
  assert.ok(runs.every(run=>run.steps===1000));
  assert.deepEqual(runs[0].initial,sampleField(200,100,spec.domain));
  assert.deepEqual(runs[1].initial,sampleField(400,200,spec.domain));
});

test('cancelling progressive computation prevents its old batch from committing',async()=>{
  const renderer=new ProgressiveMap();let committed=false;
  /** @type {()=>void} */ let release=()=>{};
  const gpu=/** @type {any} */({resetMetricStates(){},advanceMetricInPlace(){return new Promise(resolve=>{release=()=>resolve(undefined);});},async readColours(){return new Uint8ClampedArray(0);}});
  renderer.begin(spec);const work=renderer.pump(gpu,()=>{committed=true;});
  await Promise.resolve();renderer.cancel();release();await work;
  assert.equal(committed,false);
});
