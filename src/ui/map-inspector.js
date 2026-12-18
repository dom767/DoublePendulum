import { mapPointInBounds } from '../physics/ensemble.js';
import { SingleView } from '../views/single.js';
import { DEFAULT_MAP_STEPS } from '../maps/metrics.js';
import { DT } from '../physics/pendulum.js';

export class MapInspector {
  /** @param {{panel:HTMLElement,canvas:HTMLCanvasElement,angles:HTMLElement,clock:HTMLElement,onError:(error:any)=>void}} ui */
  constructor(ui){this.ui=ui;this.view=new SingleView(ui.canvas,true);this.gpu=null;this.initial=null;this.generation=0;this.busy=false;this.pending=false;this.steps=0;this.accumulator=0;this.retired=new Set();
    for(const type of ['pointerdown','wheel','click'])ui.panel.addEventListener(type,e=>e.stopPropagation());
  }
  open(source,a,b,p,{dt=DT,ghostStep=DEFAULT_MAP_STEPS}={}){this.close();this.excluded=!mapPointInBounds(a,b);this.gpu=this.excluded?null:source.fork();this.initial=[a,b];this.p={...p};this.dt=dt;this.ghostStep=ghostStep;this.target=0;this.ui.panel.classList.remove('hidden');this.restart();}
  restart(){if(!this.initial)return;this.generation++;this.pending=true;this.steps=0;this.accumulator=0;this.ghost=null;this.view.clear();
    this.states=new Float32Array([this.excluded?0:this.initial[0],this.excluded?0:this.initial[1],0,0]);
    this.ui.angles.textContent=`Initial angles: ${(this.initial[0]*180/Math.PI).toFixed(4)}°, ${(this.initial[1]*180/Math.PI).toFixed(4)}°`;this.draw(true);}
  draw(sample=false){this.view.draw(this.states,this.p,true,false,sample,this.ghost);this.ui.clock.textContent=this.excluded?'Outside map bounds: fixed angles (0, 0); no simulation.':`t = ${(this.steps*this.dt).toFixed(3)} s · ${this.steps} steps${this.steps<this.target?' · catching up':''} · ${this.ghost?'Ghost frozen':'Ghost pending'} at ${this.ghostStep} steps`;}
  close(){this.generation++;const gpu=this.gpu;this.gpu=null;this.initial=null;this.ui.panel.classList.add('hidden');if(gpu){if(this.busy)this.retired.add(gpu);else gpu.destroy();}}
  async tick(elapsed,paused,speed,targetSteps=null){
    if(!this.gpu)return;
    if(targetSteps===null){if(!paused)this.accumulator+=elapsed*speed;this.target=this.steps+Math.floor(this.accumulator/this.dt);}
    else this.target=targetSteps;
    if(this.busy)return;
    this.busy=true;const gpu=this.gpu,version=this.generation;
    try{
      if(this.pending){gpu.resetStates(this.states);this.pending=false;}
      let count=targetSteps===null&&paused?0:Math.min(targetSteps===null?32:512,Math.max(0,this.target-this.steps));
      if(!this.ghost&&this.steps<this.ghostStep)count=Math.min(count,this.ghostStep-this.steps);
      if(count){if(targetSteps===null)this.accumulator-=count*this.dt;const next=await gpu.advance(count,this.p,this.dt);if(version!==this.generation)return;this.states=next;this.steps+=count;if(!this.ghost&&this.steps===this.ghostStep)this.ghost=next.slice();}
      this.draw(count>0);
    }catch(error){if(version===this.generation)this.ui.onError(error);}
    finally{this.busy=false;for(const retired of this.retired)retired.destroy();this.retired.clear();}
  }
}
