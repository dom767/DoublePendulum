import { MapRunner } from './runner.js';
import { sampleField, sampleTile } from '../physics/ensemble.js';
import { MAP_METRICS } from './metrics.js';

/** Shared two-pass map renderer: half-size preview, then bounded full-resolution row batches. */
export class ProgressiveMap {
  constructor(){this.runner=new MapRunner();this.spec=null;}
  /** @param {import('./full-frame.js').FrameSpec} spec */
  begin(spec){
    this.spec={...spec,domain:{...spec.domain},p:{...spec.p}};
    return this.runner.begin({width:spec.width,height:spec.height,target:spec.steps,
      dtDenom:spec.dtDenom,metric:spec.metric,preview:true});
  }
  /** @param {import('../compute/gpu-backend.js').GPUBackend} gpu
   * @param {(tile:import('./runner.js').MapTile,colours:Uint8ClampedArray)=>void} commit */
  async pump(gpu,commit) {
    const spec=this.spec;if(!spec)return false;
    return this.runner.pumpTile({
      loadTile:tile=>gpu.resetMetricStates(tile.isPreview?sampleField(tile.width,tile.height,spec.domain):
        sampleTile(spec.width,spec.height,tile.rowStart,tile.rowEnd,spec.domain),spec.metric),
      advance:(batch,offset)=>gpu.advanceMetricInPlace(batch,spec.p,spec.metric,1/spec.dtDenom,offset),
      readColours:()=>gpu.readColours(MAP_METRICS[spec.metric].mode,spec.steps),
      commitTile:commit
    },this.runner.generation,64);
  }
  cancel(){this.runner.cancel();this.spec=null;}
  get complete(){return this.runner.complete;}
  set complete(value){this.runner.complete=value;if(value)this.runner.phase='complete';}
  get target(){return this.runner.target;}
  get dtDenom(){return this.runner.dtDenom;}
  get phase(){return this.runner.phase;}
  get progress(){return this.runner.progress;}
  get previewProgress(){return this.runner.previewProgress;}
  get isPreview(){return this.runner.isPreview;}
}
