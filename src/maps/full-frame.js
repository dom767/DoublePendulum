import { sampleField } from '../physics/ensemble.js';
import { DEFAULT_MAP_STEPS, DEFAULT_MAP_DT_DENOM, MAP_METRICS } from './metrics.js';

/** @typedef {{width:number,height:number,domain:import('../physics/ensemble.js').AngleDomain,p:{l1:number,l2:number,m1:number,m2:number},steps:number,dtDenom:number,metric:import('./metrics.js').MapMetricId}} FrameSpec */
/** @typedef {FrameSpec & {colours:Uint8ClampedArray,image?:HTMLCanvasElement}} MapFrame */
/** One full-screen integration dispatch, one colour readback, one complete image.
 * @param {import('../compute/gpu-backend.js').GPUBackend} gpu @param {FrameSpec} spec */
export async function renderFullFrame(gpu,spec) {
  gpu.resetMetricStates(sampleField(spec.width,spec.height,spec.domain),spec.metric);
  await gpu.advanceMetricInPlace(spec.steps,spec.p,spec.metric,1/spec.dtDenom,0);
  return (await gpu.readColours(MAP_METRICS[spec.metric].mode,spec.steps)).slice();
}

/** Coalesce pointer movement while one full frame is running; never restart work on each event. */
export class PanFrames {
  /** @param {(spec:FrameSpec)=>Promise<Uint8ClampedArray>} compute */
  constructor(compute){this.compute=compute;this.pending=null;this.frame=null;this.busy=false;this.active=false;this.generation=0;}
  /** @param {FrameSpec} spec */
  request(spec){this.pending=spec;this.active=true;}
  async pump() {
    if(this.busy||!this.active||!this.pending)return;
    const spec=this.pending,generation=this.generation;this.pending=null;this.busy=true;
    try {
      const colours=await this.compute(spec);
      // A completed older view remains useful, projected at its actual angle coordinates.
      if(this.active&&generation===this.generation)this.frame={...spec,colours};
    } finally {this.busy=false;}
  }
  cancel(){this.generation++;this.active=false;this.pending=null;this.frame=null;}
}

/** Completion and cancellation for the single full-screen job; no tile or preview phases. */
export class FullMapJob {
  constructor(){this.generation=0;this.complete=false;this.target=DEFAULT_MAP_STEPS;this.dtDenom=DEFAULT_MAP_DT_DENOM;}
  begin({target,dtDenom}){this.target=target;this.dtDenom=dtDenom;this.complete=false;return ++this.generation;}
  cancel(){this.generation++;this.complete=false;}
  get isPreview(){return !this.complete;}
}
