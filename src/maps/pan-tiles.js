/** @typedef {{key:string,size:number,domain:import('../physics/ensemble.js').AngleDomain,colours?:Uint8ClampedArray,image?:HTMLCanvasElement}} PanTile */
/** Stable angle-space tiles for an interactive preview. Completed tiles survive subsequent pans.
 * Their sample lattice is independent of viewport position, so cached pixels never change meaning. */
export class PanTiles {
  /** @param {(tile:PanTile,config:any)=>Promise<Uint8ClampedArray>} compute */
  constructor(compute){this.compute=compute;this.cache=new Map();this.visible=[];this.signature='';this.generation=0;this.active=false;this.busy=false;this.needed=new Set();}
  /** @param {import('../physics/ensemble.js').AngleDomain} domain
   * @param {number} width @param {number} height @param {number} density @param {any} config
   * @param {import('../physics/ensemble.js').AngleDomain|null} seed */
  request(domain,width,height,density,config,seed) {
    const columns=Math.max(2,Math.ceil(width/density)),rows=Math.max(2,Math.ceil(height/density));
    const step1=domain.span1/columns,step2=domain.span2/rows;
    const size=Math.min(64,columns,rows),span1=step1*size,span2=step2*size;
    const signature=JSON.stringify([step1,step2,size,config]);
    if(signature!==this.signature){this.cancel(true);this.signature=signature;}
    this.active=true;this.config=config;
    const min1=domain.center1-domain.span1/2,min2=domain.center2-domain.span2/2;
    const max1=min1+domain.span1,max2=min2+domain.span2;
    /** @type {PanTile[]} */ const visible=[];
    for(let y=Math.floor((min2+180)/span2);y<Math.ceil((max2+180)/span2);y++) {
      for(let x=Math.floor((min1+180)/span1);x<Math.ceil((max1+180)/span1);x++) {
        const key=`${x},${y}`;
        visible.push(this.cache.get(key)||{key,size,domain:{center1:-180+(x+.5)*span1,center2:-180+(y+.5)*span2,span1,span2}});
      }
    }
    // Prioritise newly exposed strips over tiles already covered by the original bitmap.
    const coveredBySeed=tile=>{
      const d=tile.domain;
      return seed&&d.center1-d.span1/2>=seed.center1-seed.span1/2&&d.center1+d.span1/2<=seed.center1+seed.span1/2&&
        d.center2-d.span2/2>=seed.center2-seed.span2/2&&d.center2+d.span2/2<=seed.center2+seed.span2/2;
    };
    const priority=tile=>{
      const d=tile.domain;
      return (coveredBySeed(tile)?1e6:0)+Math.hypot((d.center1-domain.center1)/span1,(d.center2-domain.center2)/span2);
    };
    visible.sort((a,b)=>priority(a)-priority(b));this.visible=visible;
    this.needed=new Set(visible.filter(tile=>!coveredBySeed(tile)).map(tile=>tile.key));
    const keys=new Set(visible.map(tile=>tile.key));
    for(const key of this.cache.keys())if(this.cache.size>512&&!keys.has(key))this.cache.delete(key);
  }
  /** Advance one small tile, never a whole viewport; repeated requests coalesce during readback. */
  async pump() {
    if(!this.active||this.busy)return;
    const tile=this.visible.find(tile=>this.needed.has(tile.key)&&!this.cache.has(tile.key));if(!tile)return;
    const generation=this.generation,config=this.config;
    this.busy=true;
    try {
      const colours=await this.compute(tile,config);
      if(!this.active||generation!==this.generation)return;
      tile.colours=colours.slice();this.cache.set(tile.key,tile);
    } finally {this.busy=false;}
  }
  get tiles(){return this.visible.map(tile=>this.cache.get(tile.key)).filter(Boolean);}
  get progress(){return this.needed.size?this.tiles.filter(tile=>this.needed.has(tile.key)).length/this.needed.size:1;}
  cancel(clear=false){this.generation++;this.active=false;this.visible=[];if(clear){this.cache.clear();this.signature='';}}
}
