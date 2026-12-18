/** Own independent point previews and release extra panels when returning to single selection. */
export class MapPreviews {
  /** @param {import('./map-inspector.js').MapInspector} primary
   * @param {()=>{inspector:import('./map-inspector.js').MapInspector,remove:()=>void}} create */
  constructor(primary,create){this.primary=primary;this.create=create;this.extra=[];}
  open(source,a,b,p,options={},keep=false){
    if(!keep)this.close();
    let inspector=this.primary;
    if(keep&&this.primary.initial){const entry=this.create();this.extra.push(entry);inspector=entry.inspector;}
    inspector.open(source,a,b,p,options);
  }
  closeOne(inspector){
    inspector.close();
    const index=this.extra.findIndex(entry=>entry.inspector===inspector);
    if(index>=0){this.extra[index].remove();this.extra.splice(index,1);}
  }
  close(){this.primary.close();for(const entry of this.extra){entry.inspector.close();entry.remove();}this.extra=[];}
  tick(elapsed,paused,speed,targetSteps=null){
    return Promise.all([this.primary,...this.extra.map(entry=>entry.inspector)].map(inspector=>inspector.tick(elapsed,paused,speed,targetSteps)));
  }
}
