import { DEFAULT_MAP_STEPS, DEFAULT_MAP_DT_DENOM } from '../maps/metrics.js';
/** Read-only animation directions from the approved two-minute script. */
export const productionDirections=Object.freeze([
  'Show the single pendulum swinging. Keep the camera still.',
  'Grow the second arm over four seconds, then let the double pendulum run for six seconds.',
  'Pause. Over four seconds, pull back to a 3 × 3 grid with the original pendulum in the centre and eight neighbours fading in around it, while all nine morph into nearby starting poses. Start them together and run for six seconds.',
  'Continue the same nine simulations without a reset or camera movement. Choose the starting neighbourhood so separation becomes visible within this combined sixteen-second run.',
  'Pause. Expand to a 16 × 16 grid around the existing nine, fading new cells in on every side as the pullback begins. Morph every pendulum to its new starting pose and pull back to frame the grid. Finish with a short hold.',
  'Keep the pendulums paused. Fade in the cell colours over three seconds, then hold for two.',
  'Start all 256 pendulums together. Hold the camera while the pendulums and their colours evolve.',
  'Pause and set all 64 × 64 pendulums to their sampled initial angles before the transition begins. Over four seconds, expand around the existing grid, fading new cells in on every side as the pullback begins. Run together for six seconds. Let individual rods disappear as they become too small to read.',
  'Over two seconds, expand the 64 × 64 grid to fill the screen, then fade it out over one second to reveal the pixel map. Run for five seconds, then pause and transition to the static map over two seconds. Keep the angle axes aligned through the transition.',
  'Centre the map on (−113.05, −82.19) degrees. Mark one pixel and show its pendulum in a larger canvas, connecting all four canvas corners to the selected point with orange lines. Replay its first 1,000 integration steps, leaving a brief final hold.',
  'Pull back, travel across the map and zoom into (−118.1588, 29.2342) degrees along a parabolic camera arc over two seconds. Select one pixel and replay its pendulum in the larger canvas with orange corner connections.',
  'Pull back, travel across the map and zoom into (−127.5365, 121.1413) degrees along a parabolic camera arc over two seconds. Show one selected pixel and run its pendulum in the larger canvas for five seconds, with orange corner connections.',
  'Pull back, travel across the map and zoom into (−166.1272, −109.7710) degrees along a parabolic camera arc over two seconds. Select one pixel and replay its pendulum in the larger canvas for five seconds, with orange corner connections.',
  'Return to the nine-pendulum comparison, using a matched-time replay that begins with similar poses and ends with visibly different trajectories.',
  'Hide the map and reveal four centred image cards: Single, Grid, Map and Fixed Map. Keep the cards available until the viewer chooses a mode, using the same navigation as the menu.'
]);

/** The two-minute opening. Durations are authored seconds, independent of physics speed. */
export const productionPoints=Object.freeze([
  ['single',8,'Pendulums are predictable','Back and forth, back and forth they go'],
  ['double',10,'But add another arm','And the motion gets complicated'],
  ['nine',10,'Small differences have large effects','Nine pendulums. Almost identical starting positions.'],
  ['diverge',10,'Small differences have large effects','Those tiny differences eventually lead to divergence'],
  ['sixteen',8,'Let’s look at all starting positions','From −π to π on both axes'],
  ['colour',5,'And give each pendulum a colour','The colour is a combination of both pendulums’ angles'],
  ['run',9,'But what happens next?','The colours rapidly diverge'],
  ['sixty-four',10,'With even more pendulums','We start to see some shape in the pattern'],
  ['pixels',10,'A pendulum for every pixel','Now let’s have a pendulum for every pixel'],
  ['island-one',8,'The central space','Where similar pendulums move together'],
  ['island-two',8,'Smaller islands of stability','Some nearby starts stay together for longer'],
  ['island-three',7,'And another island','Another stable configuration of repeatable movement'],
  ['island-four',7,'And a different island','With a different stable configuration'],
  ['chaos',5,'This is deterministic chaos','The same rules can amplify tiny differences'],
  ['explore',5,'Feel free to explore','']
].map(([id,duration,heading,caption],index)=>Object.freeze({id:String(id),duration:Number(duration),heading:String(heading),caption:String(caption),label:String(heading),directions:productionDirections[index]})));

export const islandLocations=Object.freeze([
  {center1:-113.05,center2:-82.19,span1:120,span2:120},
  {center1:-118.1588,center2:29.2342,span1:30,span2:30},
  {center1:-127.5365,center2:121.1413,span1:3,span2:3},
  {center1:-166.1272,center2:-109.7710,span1:3,span2:3}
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
