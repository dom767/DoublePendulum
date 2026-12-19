import { ease } from './grid-story.js';
import { renderFullFrame } from '../maps/full-frame.js';

/** Fly above the map: a parabolic pullback frames the journey before descending.
 * Keep the angle axes aligned and ease departure and arrival to a stop. */
export function cameraDomain(from,to,progress) {
  const u=ease(progress);
  if(u===0)return {...from};
  if(u===1)return {...to};
  const distance=Math.hypot(to.center1-from.center1,to.center2-from.center2);
  const overview=Math.min(360,Math.max(from.span1,from.span2,to.span1,to.span2,distance*1.25));
  const span=(a,b)=>Math.min(360,a+(b-a)*u+4*u*(1-u)*(overview-(a+b)/2));
  return {
    center1:from.center1+(to.center1-from.center1)*u,
    center2:from.center2+(to.center2-from.center2)*u,
    span1:span(from.span1,to.span1),
    span2:span(from.span2,to.span2)
  };
}

/** Prepare real intermediate maps before moving, so GPU latency cannot outrun the camera.
 * Each frame receives the same integration count and timestep as the final map.
 * The cache is bounded to 61 images of at most 25,600 pixels (about 6 MB of RGBA).
 */
export class MapMotion {
  constructor(){this.generation=0;this.frames=[];this.spec=null;this.from=null;this.to=null;this.complete=false;}
  begin(spec,from,to) {
    this.cancel();
    const scale=Math.min(1,160/Math.max(spec.width,spec.height));
    this.spec={...spec,width:Math.max(2,Math.round(spec.width*scale)),height:Math.max(2,Math.round(spec.height*scale))};
    this.from={...from};this.to={...to};
  }
  cancel(){this.generation++;this.frames=[];this.spec=null;this.complete=false;}
  async pump(gpu) {
    if(!this.spec||this.complete)return;
    const generation=this.generation,index=this.frames.length;
    const domain=cameraDomain(this.from,this.to,index/60),spec={...this.spec,domain};
    const colours=await renderFullFrame(gpu,spec);
    if(generation!==this.generation)return;
    this.frames.push({...spec,colours});this.complete=this.frames.length===61;
  }
  image(frame) {
    if(!frame.image) {
      const canvas=document.createElement('canvas');canvas.width=frame.width;canvas.height=frame.height;
      const ctx=canvas.getContext('2d');
      if(!ctx)return null;
      const pixels=ctx.createImageData(frame.width,frame.height);pixels.data.set(frame.colours);ctx.putImageData(pixels,0,0);frame.image=canvas;
    }
    return frame.image;
  }
  draw(view,progress) {
    if(!this.complete)return;
    const position=Math.min(60,Math.max(0,progress*60)),index=Math.floor(position);
    const first=this.frames[index],next=this.frames[Math.min(60,index+1)];
    view.draw(first.colours,first.width,first.height,first.domain,'Camera motion preview',{isPreview:true});
    const ctx=view.ctx,image=this.image(next);
    if(ctx&&image&&position>index) {
      ctx.save();ctx.globalAlpha=position-index;ctx.imageSmoothingEnabled=true;
      ctx.drawImage(image,0,0,view.canvas.clientWidth,view.canvas.clientHeight);ctx.restore();
    }
  }
}
