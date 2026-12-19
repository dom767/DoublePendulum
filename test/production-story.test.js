import test from 'node:test';
import assert from 'node:assert/strict';
import { productionPoints, compileProduction, importProduction, islandLocations, productionCue } from '../src/story/production-timeline.js';
import { ProductionPlayer } from '../src/story/production-player.js';
import { createEnsemble, DEG, pixelInitial } from '../src/physics/ensemble.js';
import { step } from '../src/physics/integrator.js';
import { defaults, DT } from '../src/physics/pendulum.js';
import { storyGeometry } from '../src/views/story-grid.js';
import { SingleView } from '../src/views/single.js';
import { storyCellOpacity } from '../src/story/grid-story.js';

function fixture() {
  const context=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),measureText:()=>({width:20})},{get:(t,k)=>k in t?t[k]:()=>{}});
  const canvas=()=>({width:0,height:0,clientWidth:40,clientHeight:32,getContext:()=>context});
  const calls=[],forks=[];
  const source={fork(){
    let states=new Float32Array(4);
    const gpu={destroyed:false,maxCount:131072,
      destroy(){this.destroyed=true;},
      resetStates(initial){states=initial.slice();calls.push({gpu,kind:'reset',states:states.slice()});},
      resetMetricStates(initial){this.resetStates(initial);},
      async advanceMetricInPlace(count,p,_metric,dt){return this.advanceInPlace(count,p,dt);},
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

test('all stages run, each selected point replays 1000 steps, and every map receives 1000 steps',async()=>{
  const {player,calls,forks}=fixture();const seen=new Set();
  for(let i=0;i<10000&&player.elapsed<120;i++) {
    const frame=await player.tick(.1,false);seen.add(frame.point.id);
  }
  assert.equal(player.elapsed,120);assert.equal(seen.size,15);
  for(const name of ['single','grid','map','fixed-map']) {
    assert.equal(player.modeSnapshots[name].width,320,`${name} has an actual story preview`);
    assert.equal(player.modeSnapshots[name].height,320);
  }
  const gridSizes=calls.filter(c=>c.gpu===forks[0]&&c.kind==='reset').map(c=>c.states.length/4);
  assert.deepEqual(gridSizes,[1,9,256,4096,9]);
  const previews=calls.filter(c=>c.gpu===forks[2]&&c.kind==='reset');assert.equal(previews.length,4);
  const replaySteps=[];let replay=-1;
  for(const call of calls.filter(c=>c.gpu===forks[2])) {
    if(call.kind==='reset')replaySteps[++replay]=0;
    else if(call.kind==='advance')replaySteps[replay]+=call.count;
  }
  assert.deepEqual(replaySteps,[1000,1000,1000,1000]);
  for(let i=0;i<4;i++) {
    const domain=islandLocations[i];
    const angles=pixelInitial(40,32,16,20,domain);
    assert.equal(previews[i].states.length,4,'Only one pendulum is simulated per close-up');
    assert.equal(previews[i].states[0],Math.fround(angles[0]));
    assert.equal(previews[i].states[1],Math.fround(angles[1]));
  }
  const mapRuns=[];let current=null;
  for(const call of calls.filter(c=>c.gpu===forks[1])) {
    if(call.kind==='reset'){if(current!==null)mapRuns.push(current);current=0;}
    if(call.kind==='inplace')current+=call.count;
  }
  mapRuns.push(current);assert.equal(mapRuns.length,6);assert.ok(mapRuns.slice(1).every(n=>n===1000));
  const movingRuns=calls.filter(c=>c.gpu===forks[3]&&c.kind==='inplace');
  assert.equal(movingRuns.length,4*61,'Each camera move computes every intermediate map');
  assert.ok(movingRuns.every(call=>call.count===1000&&call.dt===1/120));
  assert.equal(mapRuns[0],5/DT,'The live pixel field keeps its five-second playback duration');
  const liveSteps=calls.filter(c=>c.gpu===forks[1]&&c.kind==='inplace'&&c.dt===DT*2).reduce((sum,c)=>sum+c.count,0);
  assert.equal(liveSteps,mapRuns[0],'Every live pixel step uses the doubled timestep');
  assert.equal(liveSteps*DT*2,10,'Five seconds of playback advances ten simulation seconds');
  const gridRuns=[];let gridRun=null;
  for(const call of calls.filter(c=>c.gpu===forks[0])) {
    if(call.kind==='reset'){if(gridRun)gridRuns.push(gridRun);gridRun={size:call.states.length/4,steps:0};}
    else if(call.kind==='advance')gridRun.steps+=call.count;
  }
  gridRuns.push(gridRun);
  const nineRuns=gridRuns.filter(run=>run.size===9);
  assert.equal(nineRuns[0].steps,16/DT,'The original comparison continues for sixteen seconds');
  assert.equal(nineRuns[1].steps,nineRuns[0].steps,'The closing replay reaches the identical simulation time');
  player.dispose();assert.ok(forks.every(g=>g.destroyed));
});

test('animation phases follow the approved holds, fades, five-second replays and fixed-scale pan',()=>{
  assert.equal(productionCue('nine',3.9).running,false);assert.equal(productionCue('nine',4).running,true);
  assert.ok(productionCue('sixteen',4).morph<1);assert.equal(productionCue('sixteen',6).morph,1);
  assert.equal(productionCue('sixteen',8).running,false);
  assert.equal(productionCue('colour',3).colour,1);assert.equal(productionCue('colour',5).running,false);
  assert.equal(productionCue('sixty-four',4).running,true);
  assert.equal(productionCue('pixels',2.9).live,false);assert.equal(productionCue('pixels',3).live,true);
  assert.equal(productionCue('pixels',8).live,false);assert.equal(productionCue('pixels',8).staticBlend,0);
  assert.equal(productionCue('pixels',9).staticBlend,.5);assert.equal(productionCue('pixels',10).staticBlend,1);
  for(const id of ['island-three','island-four']) {
    assert.equal(productionCue(id,2).neighbourTarget,0);assert.equal(productionCue(id,4.5).neighbourTarget,500);assert.equal(productionCue(id,7).neighbourTarget,1000);
  }
  assert.equal(islandLocations[2].span1,islandLocations[3].span1);assert.equal(islandLocations[2].span2,islandLocations[3].span2);
});

test('all nine pendulums morph from the original pose, including newly revealed cells',()=>{
  const {player}=fixture();const original=new Float32Array([.3,.7,1,2]);player.states=original.slice();
  player.resetGrid(3,true);
  for(let i=0;i<9;i++)assert.deepEqual(player.resetFrom.subarray(i*4,i*4+4),original);
  assert.notDeepEqual(player.initial.subarray(0,4),original);player.dispose();
});

test('the original single pendulum becomes the centre of the nine while all eight neighbours fade in',()=>{
  const {player}=fixture(),point=player.timeline.entries[2];player.resetGrid(3,true);
  let scene;player.grid.draw=(_states,_p,value)=>{scene=value;};
  for(const [width,height] of [[1200,800],[390,844]]) {
    player.draw({index:2,point,local:0});
    const start=storyGeometry(width,height,defaults,scene),single=SingleView.geometry(width,height,defaults);
    assert.ok(Math.abs(start.ox+1.5*start.cell-single.cx)<1e-8);
    assert.ok(Math.abs(start.oy+1.5*start.cell-single.cy)<1e-8);
    assert.ok(Math.abs(start.cell*.37/(defaults.l1+defaults.l2)-single.scale)<1e-8);
    assert.equal(storyCellOpacity(scene,1,1),1);
    for(let row=0;row<3;row++)for(let col=0;col<3;col++) {
      if(row!==1||col!==1)assert.equal(storyCellOpacity(scene,row,col),0);
    }
    player.draw({index:2,point,local:2});
    assert.equal(storyCellOpacity(scene,1,1),1);
    assert.equal(storyCellOpacity(scene,0,0),.5);assert.equal(storyCellOpacity(scene,2,2),.5);
    player.draw({index:2,point,local:4});
    const end=storyGeometry(width,height,defaults,scene),side=Math.min(width-48,height-310);
    assert.ok(Math.abs(end.ox-(width-side)/2)<1e-8);
    assert.equal(end.cell*3,side);assert.equal(storyCellOpacity(scene,0,0),1);
  }
  player.dispose();
});

test('the 64 by 64 grid has its initial poses before the pullback and holds them throughout',async()=>{
  const {player,calls,forks}=fixture();
  player.size=16;player.states=new Float32Array(16*16*4).fill(.75);
  const point=player.timeline.entries[7];
  player.enter({index:7,point});player.elapsed=point.start;
  const initial=createEnsemble(64,{center1:0,center2:0,span1:360,span2:360}).initial;
  assert.deepEqual(player.states,initial);assert.equal(player.resetFrom,null);
  const shown=[];player.grid.draw=states=>shown.push(states.slice());
  for(const local of [0,1,2,3.9,4])player.draw({index:7,point,local});
  assert.ok(shown.every(states=>states.every((value,i)=>value===initial[i])));
  for(let i=0;i<40;i++)await player.tick(.1,false);
  assert.equal(calls.filter(c=>c.gpu===forks[0]&&c.kind==='advance').length,0,'Physics waits for the pullback');
  await player.tick(.1,false);
  assert.ok(calls.some(c=>c.gpu===forks[0]&&c.kind==='advance'),'Physics starts after the pullback');
  player.dispose();
});

test('larger grids reveal neighbours on all sides without moving the existing block at departure',()=>{
  for(const [index,oldSize,size] of [[4,3,16],[7,16,64]]) {
    const {player}=fixture();player.size=oldSize;
    player.states=Float32Array.from({length:oldSize*oldSize*4},(_,i)=>i/100);
    const old=player.states.slice(),point=player.timeline.entries[index],offset=Math.floor((size-oldSize)/2);
    player.enter({index,point});
    if(index===4)for(let row=0;row<oldSize;row++)for(let col=0;col<oldSize;col++) {
      const target=((row+offset)*size+col+offset)*4,source=(row*oldSize+col)*4;
      assert.deepEqual(player.resetFrom.subarray(target,target+4),old.subarray(source,source+4));
    }
    let scene;player.grid.draw=(_states,_p,value)=>{scene=value;};
    for(const [width,height] of [[1200,800],[390,844]]) {
      player.draw({index,point,local:0});
      const start=storyGeometry(width,height,defaults,scene),side=Math.min(width-48,height-310);
      assert.ok(Math.abs(start.ox+offset*start.cell-(width-side)/2)<1e-8);
      assert.ok(Math.abs(start.oy+offset*start.cell-(145+(height-310-side)/2))<1e-8);
      assert.equal(storyCellOpacity(scene,offset,offset),1);
      for(const [row,col] of [[0,0],[0,size-1],[size-1,0],[size-1,size-1]])assert.equal(storyCellOpacity(scene,row,col),0);
      player.draw({index,point,local:index===4?3:2});
      assert.equal(storyCellOpacity(scene,0,0),.5);
      assert.equal(storyCellOpacity(scene,offset,offset),1);
      player.draw({index,point,local:index===4?6:4});
      const end=storyGeometry(width,height,defaults,scene);
      assert.equal(end.ox,(width-side)/2);assert.equal(end.cell*size,side);
      assert.equal(storyCellOpacity(scene,size-1,size-1),1);
    }
    player.dispose();
  }
});

test('the dense grid fills the viewport before fading, with crisp cells and reduced-motion support',()=>{
  for(const [width,height] of [[1200,800],[390,844]]) {
    const {player}=fixture(),canvas=player.canvas,ctx=canvas.getContext('2d'),draws=[];
    Object.defineProperties(canvas,{clientWidth:{value:width},clientHeight:{value:height}});
    player.snapshot.width=width*2;player.snapshot.height=height*2;
    ctx.drawImage=/** @type {any} */((...args)=>draws.push({args,alpha:ctx.globalAlpha,smoothing:ctx.imageSmoothingEnabled}));
    const side=Math.min(width-48,height-310),x=(width-side)/2,y=145+(height-310-side)/2;
    player.overlayGrid(0);
    assert.deepEqual(draws.at(-1).args.slice(1),[x*2,y*2,side*2,side*2,x,y,side,side]);
    player.overlayGrid(1);
    assert.equal(draws.at(-1).alpha,1);
    assert.deepEqual(draws.at(-1).args.slice(5),[x/2,y/2,(side+width)/2,(side+height)/2]);
    player.overlayGrid(2);
    assert.deepEqual(draws.at(-1).args.slice(5),[0,0,width,height]);
    assert.equal(draws.at(-1).alpha,1);
    player.overlayGrid(2.5);
    assert.deepEqual(draws.at(-1).args.slice(5),[0,0,width,height]);
    assert.equal(draws.at(-1).alpha,.5);assert.equal(draws.at(-1).smoothing,false);
    const count=draws.length;player.overlayGrid(3);assert.equal(draws.length,count);
    player.reduced=true;player.overlayGrid(1);assert.equal(draws.length,count);
    player.dispose();
  }
});

test('the pixel map is drawn only after grid expansion and beneath the fading grid',()=>{
  const {player}=fixture(),calls=[];
  player.canvas.getContext('2d').clearRect=()=>calls.push('clear');
  player.field.draw=()=>calls.push('map');
  player.overlayGrid=()=>calls.push('grid');
  const point=player.timeline.entries[8];
  for(const local of [0,1,1.999]) {
    calls.length=0;player.draw({local,index:8,point});
    assert.deepEqual(calls,['clear','grid']);
  }
  for(const local of [2,2.5,3]) {
    calls.length=0;player.draw({local,index:8,point});
    assert.deepEqual(calls,['map','grid']);
  }
  player.reduced=true;calls.length=0;player.draw({local:0,index:8,point});
  assert.deepEqual(calls,['map','grid']);player.dispose();
});

test('one enlarged preview connects all four corners to the selected map point',()=>{
  for(const [width,height] of [[1200,800],[768,800],[390,844],[360,640]]) {
    const {player}=fixture(),ctx=player.canvas.getContext('2d'),starts=[],ends=[],images=[],samples=[];
    Object.defineProperties(player.canvas,{clientWidth:{value:width},clientHeight:{value:height}});
    player.mapWidth=width;player.mapHeight=height;player.selectPoint();
    player.preview.view.draw=(_states,_p,_trails,_compare,sample)=>samples.push(sample);
    ctx.moveTo=(x,y)=>starts.push([x,y]);ctx.lineTo=(x,y)=>ends.push([x,y]);
    ctx.drawImage=/** @type {any} */((...args)=>images.push(args));
    player.drawPoint();
    assert.equal(images.length,1);
    const [canvas,x,y,w,h]=images[0];
    assert.equal(canvas,player.preview.canvas);assert.equal(w,h);assert.ok(w>150);
    assert.ok(x>=0&&y>=120&&x+w<=width&&y+h+40<=height-100);
    assert.deepEqual(ends,[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]);
    assert.deepEqual(starts,Array.from({length:4},()=>[player.pixelMarker.u*width,player.pixelMarker.v*height]));
    const [px,py]=starts[0];assert.ok(px<x||px>x+w||py<y||py>y+h,'The selected point stays outside the preview');
    player.drawPoint();assert.deepEqual(samples,[true,false],'Paused redraws do not extend the trail');
    player.previewSteps++;player.drawPoint();assert.equal(samples.at(-1),true);
    player.dispose();
  }
});

test('the explore ending clears the canvas without drawing the map',()=>{
  const {player}=fixture(),ctx=player.canvas.getContext('2d'),calls=[];
  ctx.clearRect=()=>calls.push('clear');ctx.drawImage=()=>calls.push('image');
  player.draw({local:0,index:14,point:player.timeline.entries[14]});
  assert.deepEqual(calls,['clear']);player.dispose();
});

test('the returned heading changes on the same frame as its exact beat boundary',async()=>{
  const {player}=fixture();let frame;
  for(let i=0;i<80;i++)frame=await player.tick(.1,false);
  assert.equal(player.elapsed,8);assert.equal(frame.point.id,'double');
  assert.equal(frame.point.heading,'But add another arm');player.dispose();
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
