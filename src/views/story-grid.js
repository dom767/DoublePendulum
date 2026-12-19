import { SingleView } from './single.js';
import { ease, resetPoses, storyCellOpacity } from '../story/grid-story.js';
import { writeAnglePixels } from '../render/angle-colour.js';

/** Frame expansions around the existing grid, with a top-left anchor for the legacy story.
 * @param {number} w @param {number} h @param {{l1:number,l2:number}} p
 * @param {ReturnType<typeof import('../story/grid-story.js').storyFrame>} scene */
export function storyGeometry(w,h,p,scene) {
  const side=Math.max(1,Math.min(w-48,h-310)),x=(w-side)/2,y=145+(h-310-side)/2;
  const original=SingleView.geometry(w,h,p),cell0=original.scale*(p.l1+p.l2)/.37,u=scene.opening;
  const opening=scene.stage===0;
  if(scene.centeredExpansion&&opening) {
    const cell=u===0?cell0:u===1?side/scene.size:Math.exp(Math.log(cell0)*(1-u)+Math.log(side/scene.size)*u);
    const cx=original.cx*(1-u)+(x+side/2)*u,cy=original.cy*(1-u)+(y+side/2)*u;
    return {cell,ox:cx-cell*scene.size/2,oy:cy-cell*scene.size/2,u};
  }
  if(scene.centeredExpansion) {
    const cell=side/scene.cells,extra=(scene.size-scene.previousSize)/2;
    // Odd/even grid sizes need half a cell of correction at departure to avoid a camera jump.
    const shift=(side-cell*scene.size)/2+(extra-Math.floor(extra))*cell*(1-u);
    return {cell,ox:x+shift,oy:y+shift,u};
  }
  return {cell:opening?(u===0?cell0:u===1?side/scene.size:Math.exp(Math.log(cell0)*(1-u)+Math.log(side/scene.size)*u)):side/scene.cells,
    ox:opening?(original.cx-cell0/2)*(1-u)+x*u:x,
    oy:opening?(original.cy-cell0/2)*(1-u)+y*u:y,u};
}

export class StoryGridView {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.canvas=canvas;this.ctx=canvas.getContext('2d');
    /** @type {HTMLCanvasElement|null} */ this.field=null;
    /** @type {CanvasRenderingContext2D|null} */ this.fieldCtx=null;
    /** @type {ImageData|null} */ this.image=null;
  }
  ensureField() {
    if(this.field&&this.fieldCtx)return true;
    this.field=document.createElement('canvas');this.fieldCtx=this.field.getContext('2d');
    return !!this.fieldCtx;
  }
  /** @param {Float32Array} states @param {{l1:number,l2:number,m1:number,m2:number}} p
   * @param {ReturnType<typeof import('../story/grid-story.js').storyFrame>} scene
   * @param {number} seconds @param {number[][]} trail @param {Float32Array|null} resetFrom */
  draw(states,p,scene,seconds,trail=[],resetFrom=null) {
    const c=this.canvas,ctx=this.ctx,w=c.clientWidth,h=c.clientHeight,dpr=Math.min(devicePixelRatio,2);
    if(!ctx)return;
    if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);}
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    const {cell,ox,oy,u}=storyGeometry(w,h,p,scene),n=scene.size;
    states=resetPoses(states,resetFrom,scene.resetBlend);
    const scale=cell*.37/(p.l1+p.l2),rodAlpha=(1-ease((9-cell)/7))*ease((24-scene.cells)/4);
    const clipTop=120*u,clipBottom=h-145*u;
    ctx.save();ctx.beginPath();ctx.rect(0,clipTop,w,clipBottom-clipTop);ctx.clip();
    // Always blit colours as one ImageData — per-cell fillRect at 40×40 stalled Chrome (~7fps) via GPU contention.
    if(scene.colour>0&&this.ensureField()) {
      const field=/** @type {HTMLCanvasElement} */(this.field),fieldCtx=/** @type {CanvasRenderingContext2D} */(this.fieldCtx);
      if(field.width!==n||field.height!==n){field.width=n;field.height=n;this.image=null;}
      if(!this.image)this.image=fieldCtx.createImageData(n,n);
      const colour=scene.colour;
      writeAnglePixels(this.image.data,states,n*n,i=>{
        const row=Math.floor(i/n),col=i%n;
        return storyCellOpacity(scene,row,col)*colour;
      });
      fieldCtx.putImageData(this.image,0,0);
      ctx.imageSmoothingEnabled=false;ctx.globalAlpha=1;ctx.drawImage(field,ox,oy,cell*n,cell*n);ctx.imageSmoothingEnabled=true;
    }
    // Rods/borders only while cells are large enough to read; dense zooms are colour fields.
    const drawRods=rodAlpha>.02&&cell>=8&&scene.cells<24;
    const drawBorders=cell>8&&scene.cells<24&&scene.colour>0;
    if(!drawRods&&!drawBorders){ctx.restore();ctx.globalAlpha=1;return;}
    const minCol=Math.max(0,Math.floor(-ox/cell)),maxCol=Math.min(n,Math.ceil((w-ox)/cell));
    const minRow=Math.max(0,Math.floor((clipTop-oy)/cell)),maxRow=Math.min(n,Math.ceil((clipBottom-oy)/cell));
    for(let row=minRow;row<maxRow;row++)for(let col=minCol;col<maxCol;col++) {
      const i=(row*n+col)*4,px=ox+col*cell,py=oy+row*cell,cx=px+cell/2,cy=py+cell/2;
      const alpha=storyCellOpacity(scene,row,col);
      if(drawBorders){ctx.globalAlpha=alpha*(1-scene.colour*.75)*ease((cell-4)/8);ctx.strokeStyle='#524634';ctx.lineWidth=1;ctx.strokeRect(px,py,cell,cell);}
      if(!drawRods)continue;
      const ax=cx+Math.sin(states[i])*p.l1*scale,ay=cy+Math.cos(states[i])*p.l1*scale;
      const bx=ax+Math.sin(states[i+1])*p.l2*scale,by=ay+Math.cos(states[i+1])*p.l2*scale;
      const originalCell=scene.centeredExpansion&&scene.stage===0?Math.floor(n/2):0;
      if(row===originalCell&&col===originalCell&&seconds<13) {
        ctx.globalAlpha=alpha*(1-u)*(scene.reset?1-scene.resetBlend:1)*.28;ctx.strokeStyle='#f2a544';ctx.lineWidth=1.5;ctx.beginPath();
        trail.forEach(([tx,ty],j)=>{if(j===0)ctx.moveTo(cx+tx*scale,cy+ty*scale);else ctx.lineTo(cx+tx*scale,cy+ty*scale);});ctx.stroke();
        ctx.globalAlpha=alpha*(1-u);ctx.strokeStyle='#393329';ctx.lineWidth=1;
        for(let r=1;r<=3;r++){ctx.beginPath();ctx.arc(cx,cy,r*scale*.65,0,Math.PI*2);ctx.stroke();}
      }
      ctx.globalAlpha=alpha*rodAlpha;ctx.strokeStyle=scene.colour>.5?'#1c1812':'#f2a544';ctx.lineWidth=Math.max(.7,Math.min(3,cell/65));
      ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(ax,ay);ctx.lineTo(bx,by);ctx.stroke();
      if(scene.colour>0&&scene.colour<=.5){ctx.globalAlpha=alpha*rodAlpha*scene.colour*2;ctx.strokeStyle='#1c1812';ctx.stroke();}
      ctx.globalAlpha=alpha*rodAlpha;ctx.fillStyle='#f2a544';
      for(const [px,py,m] of [[ax,ay,p.m1],[bx,by,p.m2]]){ctx.beginPath();ctx.arc(px,py,Math.min(4+Math.sqrt(m)*3,Math.max(1,cell/24)),0,Math.PI*2);ctx.fill();}
      ctx.fillStyle='#f6efe2';ctx.beginPath();ctx.arc(cx,cy,Math.min(4,Math.max(.7,cell/60)),0,Math.PI*2);ctx.fill();
    }
    ctx.restore();ctx.globalAlpha=1;
  }
}
