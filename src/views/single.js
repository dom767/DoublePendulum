export class SingleView {
  /** Shared with the story camera so its first frame has exactly the same geometry.
   * @param {number} w @param {number} h @param {{l1:number,l2:number}} p @param {boolean} [preview] */
  static geometry(w,h,p,preview=false) {
    if(preview)return {cx:w/2,cy:h/2,scale:Math.max(1,Math.min(w,h)/2-14)/(p.l1+p.l2)};
    return {cx:w/2,cy:h/2,scale:Math.min(w>=768?w*.28:w*.43,h*.27)/(p.l1+Math.max(p.l2,1))};
  }
  /** @param {HTMLCanvasElement} canvas @param {boolean} [preview] */
  constructor(canvas,preview=false) {
    this.preview=preview;
    this.canvas=canvas; this.ctx=canvas.getContext('2d');
    if(!this.ctx) throw new Error('Canvas 2D is unavailable.');
    /** @type {number[][][]} */
    this.paths=[[],[]];
    /** @type {number[][][]} */
    this.bobPaths=[[],[]];
  }
  clear() { this.paths=[[],[]];this.bobPaths=[[],[]]; }
  /** @param {Float32Array} states @param {{l1:number,l2:number,m1:number,m2:number}} p @param {boolean} trails @param {boolean} compare @param {boolean} sample @param {Float32Array|null} [ghost] */
  draw(states,p,trails,compare,sample,ghost=null) {
    const c=this.canvas, ctx=this.ctx, w=c.clientWidth,h=c.clientHeight, dpr=Math.min(devicePixelRatio,2);
    if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)) {c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);}
    ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,w,h);
    const {cx,cy,scale}=SingleView.geometry(w,h,p,this.preview);
    ctx.strokeStyle='#393329';ctx.lineWidth=1;
    if(this.preview) {
      ctx.strokeStyle='#f6efe2';ctx.globalAlpha=.25;
      for(const radius of new Set([p.l1,p.l1+p.l2])){ctx.beginPath();ctx.arc(cx,cy,radius*scale,0,Math.PI*2);ctx.stroke();}
      ctx.globalAlpha=1;
    } else {
      for(let r=1;r<=3;r++){ctx.beginPath();ctx.arc(cx,cy,r*scale*.65,0,Math.PI*2);ctx.stroke();}
    }
    for(let i=compare||ghost?1:0;i>=0;i--) {
      const isGhost=i===1&&ghost!==null;
      const a=isGhost?ghost[0]:states[i*4],b=isGhost?ghost[1]:states[i*4+1];
      const x=p.l1*Math.sin(a), y=p.l1*Math.cos(a), x2=x+p.l2*Math.sin(b),y2=y+p.l2*Math.cos(b);
      if(this.preview&&!isGhost&&i===0) {
        if(sample&&p.l2>0) {
          // Each completed readback adds one point; repainting a paused view adds none.
          this.bobPaths[1].push([x2,y2]);
          if(this.bobPaths[1].length>2000)this.bobPaths[1].shift();
        }
        if(trails&&p.l2>0) {
          const path=this.bobPaths[1];ctx.strokeStyle='#f2a544';ctx.lineWidth=1.5;
          // Group nearby ages to keep fading trails to at most 32 strokes per frame.
          for(let start=1;start<path.length;start+=64) {
            const end=Math.min(path.length-1,start+63);
            ctx.globalAlpha=.6*(1-(path.length-1-(start+end)/2)/2000);
            ctx.beginPath();ctx.moveTo(cx+path[start-1][0]*scale,cy+path[start-1][1]*scale);
            for(let j=start;j<=end;j++)ctx.lineTo(cx+path[j][0]*scale,cy+path[j][1]*scale);
            ctx.stroke();
          }
          ctx.globalAlpha=1;
        }
      }
      if(sample&&!isGhost&&!this.preview) {this.paths[i].push([x2,y2]);if(this.paths[i].length>1800)this.paths[i].shift();}
      const colour=i?'#6fb8ff':'#f2a544';
      if(trails&&!isGhost&&!this.preview){ctx.beginPath();this.paths[i].forEach(([px,py],j)=>{if(j===0)ctx.moveTo(cx+px*scale,cy+py*scale);else ctx.lineTo(cx+px*scale,cy+py*scale);});ctx.strokeStyle=colour;ctx.globalAlpha=.28;ctx.lineWidth=1.5;ctx.stroke();ctx.globalAlpha=1;}
      if(isGhost){ctx.globalAlpha=.4;ctx.setLineDash([5,4]);}
      ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(cx+x*scale,cy+y*scale);ctx.lineTo(cx+x2*scale,cy+y2*scale);ctx.strokeStyle=colour;ctx.lineWidth=i?2:3;ctx.stroke();
      const bobs=p.l2===0?[[x,y,p.m1]]:[[x,y,p.m1],[x2,y2,p.m2]];
      for(const [px,py,m] of bobs){ctx.beginPath();ctx.arc(cx+px*scale,cy+py*scale,4+Math.sqrt(m)*3,0,Math.PI*2);ctx.fillStyle=colour;ctx.fill();}
      if(isGhost){ctx.globalAlpha=1;ctx.setLineDash([]);}
    }
    ctx.beginPath();ctx.arc(cx,cy,4,0,Math.PI*2);ctx.fillStyle='#f6efe2';ctx.fill();
  }
}
