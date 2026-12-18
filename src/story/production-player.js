import { DT, openingLength, openingVisualLength } from '../physics/pendulum.js';
import { createEnsemble, createPixelField, pixelInitial, sampleField, sampleTile, DEG } from '../physics/ensemble.js';
import { ease, resetPoses, storyFrame } from './grid-story.js';
import { StoryGridView } from '../views/story-grid.js';
import { SingleView } from '../views/single.js';
import { FieldView } from '../views/field.js';
import { MapRunner } from '../maps/runner.js';
import { DEFAULT_MAP_DT_DENOM } from '../maps/metrics.js';
import { compileProduction, productionFrame, productionPoints, islandLocations } from './production-timeline.js';

const fullDomain={center1:0,center2:0,span1:360,span2:360};
const blend=(a,b,u)=>a+(b-a)*ease(u);

/** Independent GPU resources let navigation cancel a story even during a readback. */
export class ProductionPlayer {
  /** @param {any} source @param {HTMLCanvasElement} canvas @param {any} p @param {boolean} reduced */
  constructor(source,canvas,p,reduced=false) {
    this.source=source;this.canvas=canvas;this.p={...p};this.reduced=reduced;
    this.gpu=source.fork();this.mapGPU=source.fork();this.previewGPU=source.fork();
    this.timeline=compileProduction();this.elapsed=0;this.index=-1;this.steps=0;this.previewSteps=0;
    this.accumulator=0;this.active=true;this.busy=false;this.seekTarget=null;this.ready=false;
    this.single=new SingleView(canvas);this.grid=new StoryGridView(canvas);this.field=new FieldView(canvas);
    this.runner=new MapRunner();this.domain={...fullDomain};this.previousDomain={...fullDomain};
    this.states=new Float32Array([110*DEG,100*DEG,0,0]);this.initial=this.states.slice();this.resetFrom=null;
    this.size=1;this.previousSize=1;this.colours=null;this.nineInitial=null;this.nineEnd=null;
    this.mapWidth=0;this.mapHeight=0;this.mapSteps=0;this.mapLive=false;this.mapPreparing=false;
    this.snapshot=document.createElement('canvas');this.mapSnapshot=document.createElement('canvas');
    this.previews=Array.from({length:4},()=>{const canvas=document.createElement('canvas');return {canvas,view:new SingleView(canvas,true)};});
  }
  dispose() {
    this.active=false;this.runner.cancel();
    if(!this.busy)this.release();
  }
  release(){this.gpu.destroy();this.mapGPU.destroy();this.previewGPU.destroy();}
  setTimeline(points){this.timeline=compileProduction(points);}
  seek(index) {
    // Reconstruct sequentially rather than substituting independently sampled poses.
    this.seekTarget=this.timeline.entries[index].start;this.elapsed=0;this.index=-1;this.ready=false;
    this.accumulator=0;this.steps=0;this.runner.cancel();this.field.clear();this.mapPreparing=false;
  }
  capture(target) {target.width=this.canvas.width;target.height=this.canvas.height;target.getContext('2d')?.drawImage(this.canvas,0,0);}
  overlay(target,alpha) {
    const ctx=this.canvas.getContext('2d');if(!ctx||!target.width)return;
    ctx.save();ctx.globalAlpha=Math.max(0,Math.min(1,alpha));ctx.drawImage(target,0,0,this.canvas.clientWidth,this.canvas.clientHeight);ctx.restore();
  }
  resetGrid(size,nearby=false) {
    this.previousSize=this.size;const old=this.states,oldSize=this.size;
    const field=createEnsemble(size,nearby?{center1:110,center2:100,span1:.02,span2:.02}:fullDomain);
    this.initial=field.initial;this.states=this.initial.slice();
    for(let row=0;row<Math.min(size,oldSize);row++)for(let col=0;col<Math.min(size,oldSize);col++)this.states.set(old.subarray((row*oldSize+col)*4,(row*oldSize+col)*4+4),(row*size+col)*4);
    this.resetFrom=this.states.slice();this.states=this.initial.slice();this.size=size;this.gpu.resetStates(this.initial);this.steps=0;this.accumulator=0;
    if(nearby)this.nineInitial=this.initial.slice();
  }
  dimensions() {return {width:Math.max(2,Math.round(this.canvas.clientWidth)),height:Math.max(2,Math.round(this.canvas.clientHeight))};}
  startMap(domain,live=false) {
    const {width,height}=this.dimensions();this.mapWidth=width;this.mapHeight=height;this.domain={...domain};
    this.field.clear();this.colours=null;this.mapSteps=0;this.mapLive=live;
    if(live){const field=createPixelField(width,height,domain);this.mapGPU.resetStates(field.initial,true);this.mapPreparing=false;}
    else {this.mapPreparing=true;this.runner.begin({width,height,target:2000,dtDenom:DEFAULT_MAP_DT_DENOM,preview:true,maxTilePixels:Math.min(131072,this.mapGPU.maxCount??131072)});}
  }
  async pumpMap() {
    await this.runner.pumpTile({
      loadTile:tile=>this.mapGPU.resetStates(tile.isPreview?sampleField(tile.width,tile.height,this.domain):sampleTile(this.mapWidth,this.mapHeight,tile.rowStart,tile.rowEnd,this.domain),true),
      advance:batch=>this.mapGPU.advanceInPlace(batch,this.p,1/DEFAULT_MAP_DT_DENOM),
      readColours:()=>this.mapGPU.readColours(0,2000),
      commitTile:(tile,colours)=>{if(!this.active)return;if(tile.isPreview)this.field.setPreview(colours,tile.width,tile.height);else this.field.putTile(colours,this.mapWidth,this.mapHeight,tile.rowStart,tile.rowEnd);}
    },this.runner.generation,2);
    this.mapPreparing=!this.runner.complete;
  }
  selectNeighbours() {
    const row=Math.floor(this.mapHeight/2),col=Math.floor(this.mapWidth/2);
    this.previewInitial=new Float32Array(16);this.pixelMarkers=[];
    for(let i=0;i<4;i++) {
      const r=Math.min(this.mapHeight-1,row+Math.floor(i/2)),c=Math.min(this.mapWidth-1,col+i%2);
      const angles=pixelInitial(this.mapWidth,this.mapHeight,r,c,this.domain);
      this.previewInitial.set([angles[0],angles[1],0,0],i*4);
      this.pixelMarkers.push({u:(c+.5)/this.mapWidth,v:(r+.5)/this.mapHeight,angles});
      this.previews[i].view.clear();
    }
    this.previewStates=this.previewInitial.slice();this.previewGPU.resetStates(this.previewInitial);this.previewSteps=0;
  }
  enter(frame) {
    this.index=frame.index;this.accumulator=0;this.steps=0;
    switch(frame.point.id) {
      case 'single':this.size=1;this.states=new Float32Array([110*DEG,100*DEG,0,0]);this.gpu.resetStates(this.states);this.single.clear();break;
      case 'double':break;
      case 'nine':this.resetGrid(3,true);break;
      case 'sixteen':this.nineEnd=this.states.slice();this.resetGrid(16);break;
      case 'sixty-four':this.resetGrid(64);break;
      case 'pixels':this.capture(this.snapshot);this.startMap(fullDomain,true);break;
      case 'island-one':case 'island-two':case 'island-three':case 'island-four': {
        this.capture(this.mapSnapshot);this.previousDomain={...this.domain};
        this.startMap(islandLocations[frame.index-9]);this.selectNeighbours();break;
      }
      case 'chaos':this.capture(this.mapSnapshot);this.size=3;this.previousSize=3;this.initial=this.nineInitial??createEnsemble(3,{center1:110,center2:100,span1:.02,span2:.02}).initial;this.states=this.initial.slice();this.gpu.resetStates(this.states);break;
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
        if(dimensions.width!==this.mapWidth||dimensions.height!==this.mapHeight){this.startMap(this.domain,this.mapLive);if(frame.index>=9)this.selectNeighbours();}
      }
      const seeking=this.seekTarget!==null;
      const delta=Math.min(Math.max(0,frame.point.end-this.elapsed),seeking?Math.min(.1,Math.max(0,this.seekTarget-this.elapsed)):paused?0:Math.min(.1,elapsed));
      if(this.mapPreparing)await this.pumpMap();
      if(!this.active)return null;
      const id=frame.point.id,local=frame.local;
      const running=id==='single'||id==='double'||id==='nine'&&local>=4-1e-9||id==='diverge'||id==='run'||id==='sixty-four'&&local>=4-1e-9||id==='chaos';
      if(running) {
        this.accumulator+=delta*speed*(id==='chaos'?3.2:1);
        const count=Math.max(0,Math.min(256,Math.floor(this.accumulator/DT+1e-7)));
        if(count) {
          if(id==='single')this.states=await this.gpu.advance(count,{...this.p,l2:0});
          else if(id==='double')this.states=await this.gpu.advanceVarying(count,i=>({...this.p,l2:openingLength((this.steps+i)*DT,this.p.l2,0,4)}));
          else this.states=await this.gpu.advance(count,this.p);
          this.steps+=count;this.accumulator-=count*DT;
        }
      }
      if(id==='pixels') {
        if(local<8) {
          const count=delta?Math.min(32,Math.max(0,Math.floor(Math.max(0,local-3)*480*speed)-this.mapSteps)):0;
          if(count){await this.mapGPU.advanceInPlace(count,this.p,DT);this.mapSteps+=count;}
          if(count||!this.colours)this.colours=await this.mapGPU.readColours(0,2000);
        } else if(this.mapLive){this.capture(this.mapSnapshot);this.startMap(fullDomain);}
      }
      if(frame.index>=9&&frame.index<=12&&!this.mapPreparing) {
        const target=Math.min(2000,Math.floor(Math.max(0,local-2)*480));
        const count=Math.min(64,Math.max(0,target-this.previewSteps));
        if(count){this.previewStates=await this.previewGPU.advance(count,this.p,1/DEFAULT_MAP_DT_DENOM);this.previewSteps+=count;}
      }
      if(!this.active)return null;
      this.draw(frame);
      const previewBehind=frame.index>=9&&frame.index<=12&&this.previewSteps<Math.min(2000,Math.floor(Math.max(0,local-2)*480));
      const mapBehind=id==='pixels'&&local>=3&&local<8&&this.mapSteps<Math.floor((local-3)*480*speed);
      if(!this.mapPreparing&&!previewBehind&&!mapBehind&&this.accumulator<DT) {
        this.elapsed=Math.min(frame.point.end,this.elapsed+delta);
        // Zero-duration points still execute their actions, in order.
        if(this.elapsed>=frame.point.end&&frame.index<this.timeline.entries.length-1){const next=this.timeline.entries[frame.index+1];this.enter({...productionFrame(this.timeline,next.start,frame.index+1),point:next});}
      }
      if(seeking&&this.elapsed>=this.seekTarget&&!this.mapPreparing){this.seekTarget=null;this.ready=true;}
      return {...frame,elapsed:this.elapsed,preparing:this.mapPreparing||this.seekTarget!==null};
    } finally {this.busy=false;if(!this.active)this.release();}
  }
  draw(frame) {
    const {local,index,point}=frame,id=point.id;
    if(index<2) {this.single.draw(this.states,{...this.p,l2:index===0?0:openingVisualLength(this.steps*DT,this.p.l2,0,4)},true,false,true);return;}
    if(index<=7||id==='chaos') {
      const transition=id==='nine'||id==='sixteen'||id==='sixty-four';
      const u=transition?(this.reduced?1:ease(local/4)):1;
      const from=id==='nine'?1:id==='sixteen'?3:16;
      const cells=transition?blend(from,this.size,local/4):this.size;
      const colour=index<5||id==='chaos'?0:id==='colour'?ease(local/3):1;
      const scene={...storyFrame(0),size:this.size,cells,previousSize:this.previousSize,stage:id==='nine'?0:1,opening:u,newOpacity:transition?u:1,resetBlend:transition?u:1,colour,reset:transition};
      const display=transition&&local<4?resetPoses(this.initial,this.resetFrom,u):this.states;
      this.grid.draw(display,this.p,scene,this.elapsed,[]);return;
    }
    if(id==='explore'){
      const ctx=this.canvas.getContext('2d');ctx?.clearRect(0,0,this.canvas.clientWidth,this.canvas.clientHeight);
      this.overlay(this.mapSnapshot,1);return;
    }
    this.field.draw(this.colours,this.mapWidth,this.mapHeight,this.domain,`${this.mapWidth} × ${this.mapHeight} pendulums`,{isPreview:this.mapPreparing,detailLine:this.mapLive?'Current angles':`Final angles · 2,000 steps · Δt = 1/${DEFAULT_MAP_DT_DENOM} s`});
    if(id==='pixels') {this.overlay(this.snapshot,this.reduced?0:1-ease(local/3));return;}
    if(local<2&&!this.reduced) {
      // Transform the last completed map into the next domain before revealing the recomputed pixels.
      const ctx=this.canvas.getContext('2d'),w=this.canvas.clientWidth,h=this.canvas.clientHeight,u=ease(local/2);
      if(ctx&&this.mapSnapshot.width) {
        const sx=blend(1,this.previousDomain.span1/this.domain.span1,u),sy=blend(1,this.previousDomain.span2/this.domain.span2,u);
        const x=blend(0,(.5+(this.previousDomain.center1-this.domain.center1)/this.domain.span1)*w-w*sx/2,u);
        const y=blend(0,(.5-(this.previousDomain.center2-this.domain.center2)/this.domain.span2)*h-h*sy/2,u);
        ctx.save();ctx.globalAlpha=1-u;ctx.drawImage(this.mapSnapshot,x,y,w*sx,h*sy);ctx.restore();
      }
    }
    if(this.mapPreparing||local<2)return;
    this.drawNeighbours();
  }
  drawNeighbours() {
    const ctx=this.canvas.getContext('2d');if(!ctx)return;
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight,columns=w<480?4:2;
    const size=Math.max(56,columns===4?Math.min((w-32)/4,100):Math.min((w-48)/2,160,(h-310)/2-44));
    const originX=columns===4?16:w-2*size-28,originY=columns===4?h-300:145;
    const colours=getComputedStyle(this.canvas),text=colours.getPropertyValue('--text').trim()||'#f6efe2',bg=colours.getPropertyValue('--bg-raised').trim()||'#262019',accent=colours.getPropertyValue('--accent-amber').trim()||'#f2a544';
    ctx.save();ctx.font='10px monospace';
    for(let i=0;i<4;i++) {
      const marker=this.pixelMarkers[i],px=marker.u*w,py=marker.v*h;
      ctx.strokeStyle=accent;ctx.lineWidth=2;ctx.strokeRect(px-2,py-2,4,4);
      ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(originX+(i%columns)*(size+(columns===4?0:8))+size/2,originY+Math.floor(i/columns)*(size+48));ctx.stroke();
    }
    for(let i=0;i<4;i++) {
      const item=this.previews[i],x=originX+(i%columns)*(size+(columns===4?0:8)),y=originY+Math.floor(i/columns)*(size+48);
      item.canvas.width=Math.round(size);item.canvas.height=Math.round(size);
      Object.defineProperty(item.canvas,'clientWidth',{configurable:true,value:size});Object.defineProperty(item.canvas,'clientHeight',{configurable:true,value:size});
      item.view.draw(this.previewStates.subarray(i*4,i*4+4),this.p,true,false,true);
      ctx.fillStyle=bg;ctx.fillRect(x,y,size,size+40);ctx.drawImage(item.canvas,x,y,size,size);
      ctx.fillStyle=text;const marker=this.pixelMarkers[i];ctx.fillText(`${i+1}: ${(marker.angles[0]/DEG).toFixed(4)}°`,x+2,y+size+11);
      ctx.fillText(`θ₂ ${(marker.angles[1]/DEG).toFixed(4)}°`,x+2,y+size+23);
      ctx.fillText(`${this.previewSteps}/2000`,x+2,y+size+35);
    }
    ctx.restore();
  }
}
