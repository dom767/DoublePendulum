import test from 'node:test';
import assert from 'node:assert/strict';
import { MapMotion, cameraDomain } from '../src/story/map-motion.js';
import { sampleField } from '../src/physics/ensemble.js';

const from={center1:-127.5365,center2:121.1413,span1:.3,span2:.3};
const to={center1:-166.1272,center2:-109.771,span1:.3,span2:.3};
const spec={width:1920,height:1080,p:{l1:1,l2:1,m1:1,m2:1},steps:1000,dtDenom:120,metric:/** @type {const} */('final-angle')};

test('camera flights preserve endpoints and pull back to frame the journey midway',()=>{
  assert.deepEqual(cameraDomain(from,to,0),from);assert.deepEqual(cameraDomain(from,to,1),to);
  const middle=cameraDomain(from,to,.5);
  assert.ok(Math.abs(middle.center1-(from.center1+to.center1)/2)<1e-10);
  const overview=1.25*Math.hypot(to.center1-from.center1,to.center2-from.center2);
  assert.ok(Math.abs(middle.span1-overview)<1e-10);
  assert.equal(middle.span1,middle.span2);
  assert.ok(cameraDomain(from,to,.25).span1<middle.span1);
  assert.ok(cameraDomain(from,to,.75).span1<middle.span1);
  const zoom=cameraDomain({...from,span1:360,span2:360},to,.5);
  assert.equal(zoom.span1,360);
});

test('camera flights stay bounded, remain still without a move and settle gently at both ends',()=>{
  for(let i=0;i<=100;i++) {
    const domain=cameraDomain({...from,span1:360,span2:360},to,i/100);
    assert.ok(domain.span1>0&&domain.span1<=360);
    assert.ok(domain.span2>0&&domain.span2<=360);
    assert.deepEqual(cameraDomain(from,from,i/100),from);
  }
  assert.deepEqual(cameraDomain(from,to,-1),from);
  assert.deepEqual(cameraDomain(from,to,2),to);
  const start=cameraDomain(from,to,.001),end=cameraDomain(from,to,.999);
  assert.ok(Math.abs(start.span1-from.span1)<.0001);
  assert.ok(Math.abs(end.span1-to.span1)<.0001);
});

test('moving maps recompute all intermediate angle domains with the final integration settings',async()=>{
  const motion=new MapMotion();motion.begin(spec,from,to);
  const starts=[],counts=[];const shared=new Uint8ClampedArray(motion.spec.width*motion.spec.height*4);
  const gpu=/** @type {any} */({
    resetMetricStates(states){starts.push(states.slice());},
    async advanceMetricInPlace(count,_p,_metric,dt){counts.push(count);assert.equal(dt,1/120);},
    async readColours(){shared.fill(starts.length);return shared;}
  });
  for(let i=0;i<61;i++)await motion.pump(gpu);
  assert.equal(motion.complete,true);assert.equal(starts.length,61);assert.ok(counts.every(count=>count===1000));
  assert.ok(motion.spec.width*motion.spec.height<=25600);
  for(const i of [0,15,30,45,60]) {
    assert.deepEqual(starts[i],sampleField(motion.spec.width,motion.spec.height,cameraDomain(from,to,i/60)));
    assert.equal(motion.frames[i].colours[0],i+1,'Cached frames retain independent readbacks');
  }
  assert.notDeepEqual(starts[15],starts[30]);
  await motion.pump(gpu);assert.equal(starts.length,61,'Finished sequences do not keep dispatching');
});

test('cancelling or resizing while an intermediate readback is pending discards that frame',async()=>{
  const motion=new MapMotion();motion.begin(spec,from,to);
  let release=(_value)=>{};
  const gpu=/** @type {any} */({resetMetricStates(){},async advanceMetricInPlace(){},readColours:()=>new Promise(resolve=>{release=resolve;})});
  const pending=motion.pump(gpu);await Promise.resolve();
  motion.begin({...spec,width:360,height:800},from,to);
  release(new Uint8ClampedArray(4));await pending;
  assert.equal(motion.frames.length,0);assert.equal(motion.complete,false);
  assert.equal(motion.spec.height,160);
});

test('drawing advances through computed maps and blends adjacent frames between sample times',()=>{
  const motion=new MapMotion();motion.begin(spec,from,to);
  motion.frames=Array.from({length:61},(_,i)=>({width:2,height:2,domain:cameraDomain(from,to,i/60),colours:new Uint8ClampedArray([i])}));motion.complete=true;
  motion.image=frame=>frame;
  const shown=[],overlays=[];
  const ctx={globalAlpha:1,imageSmoothingEnabled:false,save(){},restore(){},drawImage(image){overlays.push(image);}};
  const view={ctx,canvas:{clientWidth:800,clientHeight:600},draw(colours,_w,_h,_domain,_title,options){shown.push(colours[0]);assert.equal(options.isPreview,true);}};
  for(const progress of [0,.5,1,.255])motion.draw(view,progress);
  assert.deepEqual(shown,[0,30,60,15]);
  assert.equal(overlays.at(-1),motion.frames[16]);assert.ok(Math.abs(ctx.globalAlpha-.3)<1e-10);
});
