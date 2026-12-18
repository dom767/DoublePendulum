import { SingleView } from '../views/single.js';
import { DT } from '../physics/pendulum.js';

export class MapInspector {
  /** @param {{panel:HTMLElement,canvas:HTMLCanvasElement,angles:HTMLElement,clock:HTMLElement,onError:(error:any)=>void}} ui */
  constructor(ui){this.ui=ui;this.view=new SingleView(ui.canvas);this.gpu=null;this.initial=null;this.generation=0;this.busy=false;this.pending=false;this.steps=0;this.accumulator=0;this.retired=new Set();
    for(const type of ['pointerdown','wheel','click'])ui.panel.addEventListener(type,e=>e.stopPropagation());
  }
  open(source,a,b,p,{dt=DT,limit=Infinity}={}){this.close();this.gpu=source.fork();this.initial=[a,b];this.p={...p};this.dt=dt;this.limit=limit;this.target=0;this.ui.panel.classList.remove('hidden');this.restart();}
  restart(){if(!this.initial)return;this.generation++;this.pending=true;this.steps=0;this.accumulator=0;this.view.clear();
    this.states=new Float32Array([this.initial[0],this.initial[1],0,0]);
    this.ui.angles.textContent=`Initial angles: ${(this.initial[0]*180/Math.PI).toFixed(4)}°, ${(this.initial[1]*180/Math.PI).toFixed(4)}°`;this.draw();}
  draw(){this.view.draw(this.states,this.p,true,false,false);this.ui.clock.textContent=`t = ${(this.steps*this.dt).toFixed(3)} s · ${this.steps} steps${this.steps===this.limit?' · complete':this.steps<this.target?' · catching up':''}`;}
  close(){this.generation++;const gpu=this.gpu;this.gpu=null;this.initial=null;this.ui.panel.classList.add('hidden');if(gpu){if(this.busy)this.retired.add(gpu);else gpu.destroy();}}
  async tick(elapsed,paused,speed,targetSteps=null){
    if(!this.gpu)return;
    if(targetSteps===null){if(!paused)this.accumulator+=elapsed*speed;this.target=Math.min(this.limit,this.steps+Math.floor(this.accumulator/this.dt));}
    else this.target=targetSteps;
    if(this.busy)return;
    this.busy=true;const gpu=this.gpu,version=this.generation;
    try{
      if(this.pending){gpu.resetStates(this.states);this.pending=false;}
      const count=targetSteps===null&&paused?0:Math.min(targetSteps===null?32:512,Math.max(0,this.target-this.steps));
      if(count){if(targetSteps===null)this.accumulator-=count*this.dt;const next=await gpu.advance(count,this.p,this.dt);if(version!==this.generation)return;this.states=next;this.steps+=count;}
      this.draw();
    }catch(error){if(version===this.generation)this.ui.onError(error);}
    finally{this.busy=false;for(const retired of this.retired)retired.destroy();this.retired.clear();}
  }
}
