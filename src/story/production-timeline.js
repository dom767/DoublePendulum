import { DEFAULT_MAP_STEPS, DEFAULT_MAP_DT_DENOM } from '../maps/metrics.js';
/** Read-only animation directions from the approved two-minute script. */
export const productionDirections=Object.freeze([
  'Show the single pendulum swinging. Keep the camera still.',
  'Grow the second arm over four seconds, then let the double pendulum run for six seconds.',
  'Pause. Over four seconds, pull back to a 3 × 3 grid while all nine morph into nearby starting poses. Start them together and run for six seconds.',
  'Continue the same nine simulations without a reset or camera movement. Choose the starting neighbourhood so separation becomes visible within this combined sixteen-second run.',
  'Pause. Expand to a 16 × 16 grid, morph every pendulum to its new starting pose, and pull back to frame the grid. Finish with a short hold.',
  'Keep the pendulums paused. Fade in the cell colours over three seconds, then hold for two.',
  'Start all 256 pendulums together. Hold the camera while the pendulums and their colours evolve.',
  'Pause. Over four seconds, expand to 64 × 64, morph to the new starting poses and pull back. Run together for six seconds. Let individual rods disappear as they become too small to read.',
  'Over two seconds, expand the 64 × 64 grid to fill the screen, then fade it out over one second to reveal the pixel map. Run for five seconds, then pause and transition to the static map over two seconds. Keep the angle axes aligned through the transition.',
  'Centre the map on (−113.05, −82.19) degrees. Mark four adjacent pixels and show their pendulums alongside the map. Replay their first 1,000 integration steps together, leaving a brief final hold.',
  'Move to (−118.1588, 29.2342) degrees and zoom to reveal the smaller region. Select four adjacent pixels and replay their pendulums together.',
  'Move and zoom to (−127.5365, 121.1413) degrees over two seconds. Show four adjacent pixels and run their pendulums alongside the map for five seconds.',
  'Pan to (−166.1272, −109.7710) degrees over two seconds. Select four adjacent pixels and replay their pendulums for five seconds.',
  'Return to the nine-pendulum comparison, using a matched-time replay that begins with similar poses and ends with visibly different trajectories.',
  'Reveal the Single, Grid and Map choices. End with the controls active and leave the viewer in the map.'
]);

/** The two-minute opening. Durations are authored seconds, independent of physics speed. */
export const productionPoints=Object.freeze([
  ['single',8,'Pendulums are predictable','Back and forth, the same repeating rhythm'],
  ['double',10,'Add another arm. Motion gets complicated.','Will the second arm swing—or spin?'],
  ['nine',10,'At first, their paths look similar','Nine pendulums. Almost identical starting positions.'],
  ['diverge',10,'Until they don’t','Tiny differences can lead to very different motion'],
  ['sixteen',8,'Now look across the starting angles','From −π to π on both axes'],
  ['colour',5,'Give every angle pair a colour','Each cell’s colour follows its pendulum’s orientation'],
  ['run',9,'How do they evolve?','The same rules. Different beginnings.'],
  ['sixty-four',10,'More beginnings. More detail.','At 64 × 64, patterns begin to emerge'],
  ['pixels',10,'A pendulum for every pixel','Thousands of experiments become a landscape'],
  ['island-one',8,'Within the landscape, neighbours can move alike','Four nearby starts. Similar motion.'],
  ['island-two',8,'Smaller pockets appear','Some nearby starts stay together for longer'],
  ['island-three',7,'Look closer','Another pocket of similar motion'],
  ['island-four',7,'Across the map, the rhythm changes','Different beginnings can produce different patterns'],
  ['chaos',5,'This is deterministic chaos','The same rules can amplify tiny differences'],
  ['explore',5,'Feel free to explore','One pendulum. A grid. A whole landscape.']
].map(([id,duration,heading,caption],index)=>Object.freeze({id:String(id),duration:Number(duration),heading:String(heading),caption:String(caption),label:String(heading),directions:productionDirections[index]})));

export const islandLocations=Object.freeze([
  {center1:-113.05,center2:-82.19,span1:24,span2:24},
  {center1:-118.1588,center2:29.2342,span1:3,span2:3},
  {center1:-127.5365,center2:121.1413,span1:.3,span2:.3},
  {center1:-166.1272,center2:-109.7710,span1:.3,span2:.3}
]);

/** Animation phases, in the default seconds of a beat. Edited durations scale these phases together. */
export function productionCue(id,local) {
  const transition=id==='nine'||id==='sixteen'||id==='sixty-four';
  const moveDuration=id==='sixteen'?6:4;
  const morph=transition?Math.min(1,Math.max(0,local/moveDuration)):1;
  return {
    transition,morph,
    running:id==='single'||id==='double'||id==='nine'&&local>=4-1e-9||id==='diverge'||id==='run'||id==='sixty-four'&&local>=4-1e-9,
    colour:id==='colour'?Math.min(1,Math.max(0,local/3)):0,
    live:id==='pixels'&&local>=3&&local<8,
    staticBlend:id==='pixels'?Math.min(1,Math.max(0,(local-8)/2)):0,
    neighbourTarget:Math.min(DEFAULT_MAP_STEPS,Math.floor(Math.max(0,local-2)*(id==='island-three'||id==='island-four'?DEFAULT_MAP_STEPS/5:2*DEFAULT_MAP_DT_DENOM)+1e-7))
  };
}

export function compileProduction(points=productionPoints) {
  let duration=0;
  const entries=points.map(point=>{const start=duration;duration+=point.duration;return {...point,start,end:duration};});
  return {entries,duration};
}

export function productionFrame(timeline,time,current=-1) {
  const index=current<0?0:current;
  const point=timeline.entries[index],normal=productionPoints[index];
  return {index,point,local:point.duration?Math.min(normal.duration,(time-point.start)/point.duration*normal.duration):normal.duration,done:time>=timeline.duration};
}

export function importProduction(value) {
  if(value?.version!==3||!Array.isArray(value.points)||value.points.length!==productionPoints.length)throw new Error('Use a version 3 two-minute story file containing every point.');
  const saved=new Map();
  for(const point of value.points) {
    if(!productionPoints.some(p=>p.id===point.id)||saved.has(point.id)||!Number.isFinite(point.duration)||point.duration<0||point.duration>600||typeof point.heading!=='string'||point.heading.length>200||typeof point.caption!=='string'||point.caption.length>4000)throw new Error('Invalid story point, duration, heading or text.');
    saved.set(point.id,point);
  }
  return productionPoints.map(point=>{const value=saved.get(point.id);return {...point,duration:value.duration,heading:value.heading,caption:value.caption};});
}
