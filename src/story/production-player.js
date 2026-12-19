import { DT, openingLength, openingVisualLength } from '../physics/pendulum.js';
import { createEnsemble, createPixelField, pixelInitial, DEG } from '../physics/ensemble.js';
import { ease, resetPoses, storyFrame } from './grid-story.js';
import { StoryGridView, storyGeometry } from '../views/story-grid.js';
import { SingleView } from '../views/single.js';
import { FieldView } from '../views/field.js';
import { ProgressiveMap } from '../maps/progressive-map.js';
import { MapMotion } from './map-motion.js';
import { DEFAULT_MAP_DT_DENOM, DEFAULT_MAP_STEPS } from '../maps/metrics.js';
import { compileProduction, productionFrame, productionPoints, productionCue, islandLocations } from './production-timeline.js';

const fullDomain={center1:0,center2:0,span1:360,span2:360};
const blend=(a,b,u)=>a+(b-a)*ease(u);

/** Independent GPU resources let navigation cancel a story even during a readback. */
export class ProductionPlayer {
  /** @param {any} source @param {HTMLCanvasElement} canvas @param {any} p @param {boolean} reduced */
  constructor(source,canvas,p,reduced=false) {
    this.source=source;this.canvas=canvas;this.p={...p};this.reduced=reduced;
    this.gpu=source.fork();this.mapGPU=source.fork();this.previewGPU=source.fork();
    this.motionGPU=source.fork();this.motion=new MapMotion();this.motionField=new FieldView(canvas);
    this.timeline=compileProduction();this.elapsed=0;this.index=-1;this.steps=0;this.previewSteps=0;
    this.accumulator=0;this.active=true;this.busy=false;this.seekTarget=null;this.ready=false;
    this.single=new SingleView(canvas);this.grid=new StoryGridView(canvas);this.field=new FieldView(canvas);
    this.mapGeneration=0;this.mapJob=new ProgressiveMap();this.domain={...fullDomain};this.previousDomain={...fullDomain};
    this.states=new Float32Array([110*DEG,100*DEG,0,0]);this.initial=this.states.slice();this.resetFrom=null;
    this.size=1;this.previousSize=1;this.colours=null;this.nineInitial=null;this.nineEnd=null;this.comparisonSteps=0;
    this.mapWidth=0;this.mapHeight=0;this.mapSteps=0;this.mapLive=false;this.mapPreparing=false;
    this.snapshot=document.createElement('canvas');this.mapSnapshot=document.createElement('canvas');
    this.modeSnapshots=Object.fromEntries(['single','grid','map','fixed-map'].map(name=>[name,document.createElement('canvas')]));
    const previewCanvas=document.createElement('canvas');this.preview={canvas:previewCanvas,view:new SingleView(previewCanvas,true)};
  }
  dispose() {
    this.active=false;this.mapGeneration++;this.mapJob.cancel();this.motion.cancel();
    if(!this.busy)this.release();
  }
  release(){this.gpu.destroy();this.mapGPU.destroy();this.previewGPU.destroy();this.motionGPU.destroy();}
  setTimeline(points){this.timeline=compileProduction(points);}
  seek(index) {
    // Reconstruct sequentially rather than substituting independently sampled poses.
    this.seekTarget=this.timeline.entries[index].start;this.elapsed=0;this.index=-1;this.ready=false;
    this.accumulator=0;this.steps=0;this.mapGeneration++;this.mapJob.cancel();this.motion.cancel();this.field.clear();this.mapPreparing=false;
  }
  capture(target) {target.width=this.canvas.width;target.height=this.canvas.height;target.getContext('2d')?.drawImage(this.canvas,0,0);}
  captureMode(name) {
    const target=this.modeSnapshots[name],w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    let x=0,y=0,width=w,height=h;
    if(name==='grid') {
      const geometry=storyGeometry(w,h,this.p,{...storyFrame(0),size:16,cells:16,stage:1,opening:1});
      x=geometry.ox;y=geometry.oy;width=height=geometry.cell*16;
    } else if(name==='single'){width=height=Math.min(w,h);x=(w-width)/2;y=(h-height)/2;}
    target.width=320;target.height=320;
    const sx=this.canvas.width/w,sy=this.canvas.height/h;
    target.getContext('2d')?.drawImage(this.canvas,x*sx,y*sy,width*sx,height*sy,0,0,320,320);
  }
  overlay(target,alpha) {
    const ctx=this.canvas.getContext('2d');if(!ctx||!target.width)return;
    ctx.save();ctx.globalAlpha=Math.max(0,Math.min(1,alpha));ctx.drawImage(target,0,0,this.canvas.clientWidth,this.canvas.clientHeight);ctx.restore();
  }
  overlayGrid(local) {
    if(this.reduced||local>=3)return;
    const ctx=this.canvas.getContext('2d');if(!ctx||!this.snapshot.width)return;
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    const {cell,ox,oy}=storyGeometry(w,h,this.p,{...storyFrame(0),size:64,cells:64,stage:1,opening:1});
    const side=cell*64,u=ease(local/2);
    const sx=this.snapshot.width/w,sy=this.snapshot.height/h;
    ctx.save();ctx.globalAlpha=1-ease(local-2);ctx.imageSmoothingEnabled=false;
    ctx.drawImage(this.snapshot,ox*sx,oy*sy,side*sx,side*sy,ox*(1-u),oy*(1-u),side+(w-side)*u,side+(h-side)*u);
    ctx.restore();
  }
  resetGrid(size,nearby=false) {
    this.previousSize=this.size;const old=this.states,oldSize=this.size;
    const field=createEnsemble(size,nearby?{center1:110,center2:100,span1:.02,span2:.02}:fullDomain);
    this.initial=field.initial;this.states=this.initial.slice();
    const offset=oldSize>1?Math.floor((size-oldSize)/2):0;
    // Every new cell starts from a visible old pose, so all cells participate in the morph.
    for(let row=0;row<size;row++)for(let col=0;col<size;col++) {
      const source=(Math.max(0,Math.min(row-offset,oldSize-1))*oldSize+Math.max(0,Math.min(col-offset,oldSize-1)))*4;
      this.states.set(old.subarray(source,source+4),(row*size+col)*4);
    }
    this.resetFrom=this.states.slice();this.states=this.initial.slice();this.size=size;this.gpu.resetStates(this.initial);this.steps=0;this.accumulator=0;
    if(nearby)this.nineInitial=this.initial.slice();
  }
  dimensions() {return {width:Math.max(2,Math.round(this.canvas.clientWidth)),height:Math.max(2,Math.round(this.canvas.clientHeight))};}
  startMap(domain,live=false) {
    this.mapGeneration++;this.mapJob.cancel();
    const {width,height}=this.dimensions();this.mapWidth=width;this.mapHeight=height;this.domain={...domain};
    this.field.clear();this.colours=null;this.mapSteps=0;this.mapLive=live;
    if(live){const field=createPixelField(width,height,domain);this.mapGPU.resetStates(field.initial,true);this.mapPreparing=false;}
    else {
      this.mapPreparing=true;this.mapJob.begin({width,height,domain,p:this.p,steps:DEFAULT_MAP_STEPS,dtDenom:DEFAULT_MAP_DT_DENOM,metric:'final-angle'});
    }
  }
  async pumpMap() {
    const generation=this.mapGeneration;
    await this.mapJob.pump(this.mapGPU,(tile,colours)=>{
      if(!this.active||generation!==this.mapGeneration)return;
      if(tile.isPreview)this.field.setPreview(colours,tile.width,tile.height);
      else this.field.putTile(colours,this.mapWidth,this.mapHeight,tile.rowStart,tile.rowEnd);
    });
    this.mapPreparing=!this.mapJob.complete;
  }
  prepareMotion() {
    if(this.reduced)return;
    this.motion.begin({width:this.mapWidth,height:this.mapHeight,p:this.p,steps:DEFAULT_MAP_STEPS,dtDenom:DEFAULT_MAP_DT_DENOM,metric:'final-angle'},this.previousDomain,this.domain);
  }
  selectPoint() {
    const row=Math.floor(this.mapHeight/2),col=Math.floor(this.mapWidth/2);
    const angles=pixelInitial(this.mapWidth,this.mapHeight,row,col,this.domain);
    this.previewInitial=new Float32Array([angles[0],angles[1],0,0]);
    this.pixelMarker={u:(col+.5)/this.mapWidth,v:(row+.5)/this.mapHeight,angles};
    this.preview.view.clear();this.previewSampleSteps=-1;
    this.previewStates=this.previewInitial.slice();this.previewGPU.resetStates(this.previewInitial);this.previewSteps=0;
  }
  enter(frame) {
    this.index=frame.index;this.accumulator=0;this.steps=0;
    switch(frame.point.id) {
      case 'single':this.size=1;this.states=new Float32Array([110*DEG,100*DEG,0,0]);this.gpu.resetStates(this.states);this.single.clear();break;
      case 'double':break;
      case 'nine':this.captureMode('single');this.comparisonSteps=0;this.resetGrid(3,true);break;
      case 'sixteen':this.nineEnd=this.states.slice();this.resetGrid(16);break;
      case 'sixty-four':
        this.captureMode('grid');
        this.resetGrid(64);
        // Prepare the dense colour map before the camera moves; do not morph old evolved poses.
        this.resetFrom=null;break;
      case 'pixels':this.capture(this.snapshot);this.startMap(fullDomain,true);break;
      case 'island-one':case 'island-two':case 'island-three':case 'island-four': {
        if(frame.point.id==='island-one')this.captureMode('fixed-map');
        this.capture(this.mapSnapshot);this.previousDomain={...this.domain};
        this.startMap(islandLocations[frame.index-9]);this.prepareMotion();this.selectPoint();break;
      }
      case 'chaos':this.motion.cancel();this.capture(this.mapSnapshot);this.size=3;this.previousSize=3;this.initial=this.nineInitial??createEnsemble(3,{center1:110,center2:100,span1:.02,span2:.02}).initial;this.states=this.initial.slice();this.gpu.resetStates(this.states);break;
      case 'explore':this.capture(this.snapshot);break;
    }
  }
  /** Advance only bounded work. GPU catch-up/preparation extends viewing time rather than skipping content. */
  async tick(elapsed,paused,speed=1) {
    if(!this.active||this.busy)return null;
    this.busy=true;
    try {
      let frame=productionFrame(this.timeline,this.elapsed,this.index);
      if(frame.index!==this.index)this.enter(frame);
      if(frame.index>=8&&frame.index<=12) {
        const dimensions=this.dimensions();
        if(dimensions.width!==this.mapWidth||dimensions.height!==this.mapHeight){this.startMap(this.domain,this.mapLive);if(frame.index>=9){this.prepareMotion();this.selectPoint();}}
      }
      const seeking=this.seekTarget!==null;
      const delta=Math.min(Math.max(0,frame.point.end-this.elapsed),seeking?Math.min(.1,Math.max(0,this.seekTarget-this.elapsed)):paused?0:Math.min(.1,elapsed));
      if(this.mapPreparing)await this.pumpMap();
      if(!this.active)return null;
      if(this.motion.spec&&!this.motion.complete)await this.motion.pump(this.motionGPU);
      if(!this.active)return null;
      const motionPreparing=!!this.motion.spec&&!this.motion.complete;
      const id=frame.point.id,local=frame.local,cue=productionCue(id,local);
      const endLocal=frame.point.duration?Math.min(productionPoints[frame.index].duration,local+delta/frame.point.duration*productionPoints[frame.index].duration):productionPoints[frame.index].duration;
      if(cue.running) {
        this.accumulator+=delta*speed;
        const count=Math.max(0,Math.min(256,Math.floor(this.accumulator/DT+1e-7)));
        if(count) {
          if(id==='single')this.states=await this.gpu.advance(count,{...this.p,l2:0});
          else if(id==='double')this.states=await this.gpu.advanceVarying(count,i=>({...this.p,l2:openingLength(local+(endLocal-local)*i/count,this.p.l2,0,4)}));
          else this.states=await this.gpu.advance(count,this.p);
          this.steps+=count;this.accumulator-=count*DT;
          if(id==='nine'||id==='diverge')this.comparisonSteps+=count;
        }
      }
      const comparisonTarget=id==='chaos'?Math.round(Math.min(1,endLocal/5)*this.comparisonSteps):0;
      if(id==='chaos') {
        const count=Math.min(256,Math.max(0,comparisonTarget-this.steps));
        if(count){this.states=await this.gpu.advance(count,this.p);this.steps+=count;}
      }
      const mapTarget=id==='pixels'&&local<8?Math.floor(Math.max(0,Math.min(8,endLocal)-3)*480*speed+1e-7):0;
      if(id==='pixels') {
        if(local<8) {
          const count=delta?Math.min(32,Math.max(0,mapTarget-this.mapSteps)):0;
          if(count){await this.mapGPU.advanceInPlace(count,this.p,DT*2);this.mapSteps+=count;}
          if(count||!this.colours)this.colours=await this.mapGPU.readColours(0,DEFAULT_MAP_STEPS);
        } else if(this.mapLive){this.captureMode('map');this.capture(this.mapSnapshot);this.startMap(fullDomain);}
      }
      const neighbourTarget=productionCue(id,endLocal).neighbourTarget;
      if(frame.index>=9&&frame.index<=12&&!this.mapPreparing&&!motionPreparing) {
        const target=neighbourTarget;
        const count=Math.min(64,Math.max(0,target-this.previewSteps));
        if(count){this.previewStates=await this.previewGPU.advance(count,this.p,1/DEFAULT_MAP_DT_DENOM);this.previewSteps+=count;}
      }
      if(!this.active)return null;
      const previewBehind=frame.index>=9&&frame.index<=12&&this.previewSteps<neighbourTarget;
      const mapBehind=id==='pixels'&&local<8&&this.mapSteps<mapTarget;
      const comparisonBehind=id==='chaos'&&this.steps<comparisonTarget;
      let displayed=frame;
      if(!this.mapPreparing&&!motionPreparing&&!previewBehind&&!mapBehind&&!comparisonBehind&&this.accumulator<DT) {
        this.elapsed=Math.min(frame.point.end,this.elapsed+delta);
        if(frame.point.end-this.elapsed<1e-9)this.elapsed=frame.point.end;
        displayed=productionFrame(this.timeline,this.elapsed,this.index);this.draw(displayed);
        // Zero-duration points still execute their actions, in order.
        if(this.elapsed>=frame.point.end&&frame.index<this.timeline.entries.length-1){const next=this.timeline.entries[frame.index+1];displayed={...productionFrame(this.timeline,next.start,frame.index+1),point:next};this.enter(displayed);this.draw(displayed);}
      } else this.draw(frame);
      if(seeking&&this.elapsed>=this.seekTarget&&!this.mapPreparing&&!motionPreparing){this.seekTarget=null;this.ready=true;}
      return {...displayed,elapsed:this.elapsed,moving:displayed.index>=9&&displayed.index<=12&&displayed.local<2&&!this.reduced,preparing:this.mapPreparing||!!this.motion.spec&&!this.motion.complete||this.seekTarget!==null};
    } finally {this.busy=false;if(!this.active)this.release();}
  }
  draw(frame) {
    const {local,index,point}=frame,id=point.id;
    const cue=productionCue(id,local);
    if(index<2) {this.single.draw(this.states,{...this.p,l2:index===0?0:openingVisualLength(local,this.p.l2,0,4)},true,false,true);return;}
    if(index<=7||id==='chaos') {
      const transition=cue.transition;
      const u=transition?(this.reduced?1:ease(cue.morph)):1;
      const from=id==='nine'?1:id==='sixteen'?3:16;
      const cells=transition?(this.reduced?this.size:blend(from,this.size,cue.morph)):this.size;
      const colour=index<5||id==='chaos'?0:id==='colour'?ease(cue.colour):1;
      const scene={...storyFrame(0),size:this.size,cells,previousSize:this.previousSize,centeredExpansion:id==='sixteen'||id==='sixty-four',stage:id==='nine'?0:1,opening:u,newOpacity:transition?u:1,resetBlend:transition?u:1,colour,reset:transition};
      const display=transition&&cue.morph<1?resetPoses(this.initial,this.resetFrom,u):this.states;
      this.grid.draw(display,this.p,scene,this.elapsed,[]);return;
    }
    if(id==='explore'){
      const ctx=this.canvas.getContext('2d');ctx?.clearRect(0,0,this.canvas.clientWidth,this.canvas.clientHeight);
      return;
    }
    if(index>=9&&index<=12&&local<2&&!this.reduced) {
      if(this.motion.complete)this.motion.draw(this.motionField,local/2);
      else {this.canvas.getContext('2d')?.clearRect(0,0,this.canvas.clientWidth,this.canvas.clientHeight);this.overlay(this.mapSnapshot,1);}
      return;
    }
    if(id==='pixels'&&local<2&&!this.reduced) {
      this.canvas.getContext('2d')?.clearRect(0,0,this.canvas.clientWidth,this.canvas.clientHeight);
      this.overlayGrid(local);return;
    }
    this.field.draw(this.colours,this.mapWidth,this.mapHeight,this.domain,`${this.mapWidth} × ${this.mapHeight} pendulums`,{isPreview:this.mapPreparing,detailLine:this.mapLive?'Current angles':`Final angles · ${DEFAULT_MAP_STEPS} steps · Δt = 1/${DEFAULT_MAP_DT_DENOM} s`});
    if(id==='pixels') {
      if(local<8||this.mapLive)this.overlayGrid(local);
      else this.overlay(this.mapSnapshot,this.mapPreparing?1:this.reduced?0:1-ease(cue.staticBlend));
      return;
    }
    if(this.mapPreparing||local<2)return;
    this.drawPoint();
  }
  drawPoint() {
    const ctx=this.canvas.getContext('2d');if(!ctx)return;
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight,mobile=w<768;
    const size=Math.max(56,Math.min(mobile?240:360,w-32,mobile?h/2-166:h-350,mobile?w-32:w*.32));
    const x=mobile?(w-size)/2:w-size-28,y=mobile?h-150-size:145;
    const colours=getComputedStyle(this.canvas),text=colours.getPropertyValue('--text').trim()||'#f6efe2',bg=colours.getPropertyValue('--bg-raised').trim()||'#262019',accent=colours.getPropertyValue('--accent-amber').trim()||'#f2a544';
    const marker=this.pixelMarker,px=marker.u*w,py=marker.v*h,item=this.preview;
    Object.defineProperty(item.canvas,'clientWidth',{configurable:true,value:size});Object.defineProperty(item.canvas,'clientHeight',{configurable:true,value:size});
    item.view.draw(this.previewStates,this.p,true,false,this.previewSteps!==this.previewSampleSteps);
    this.previewSampleSteps=this.previewSteps;
    ctx.save();ctx.font='10px monospace';ctx.strokeStyle=accent;ctx.lineWidth=2;
    ctx.beginPath();
    for(const [cx,cy] of [[x,y],[x+size,y],[x+size,y+size],[x,y+size]]) {
      ctx.moveTo(px,py);ctx.lineTo(cx,cy);
    }
    ctx.stroke();
    ctx.fillStyle=bg;ctx.fillRect(x,y,size,size+40);ctx.drawImage(item.canvas,x,y,size,size);
    ctx.strokeRect(x,y,size,size);ctx.strokeRect(px-2,py-2,4,4);
    ctx.fillStyle=text;
    ctx.fillText(`θ₁ ${(marker.angles[0]/DEG).toFixed(4)}°`,x+8,y+size+13);
    ctx.fillText(`θ₂ ${(marker.angles[1]/DEG).toFixed(4)}°`,x+8,y+size+27);
    ctx.textAlign='right';ctx.fillText(`${this.previewSteps}/${DEFAULT_MAP_STEPS}`,x+size-8,y+size+27);
    ctx.restore();
  }
}
