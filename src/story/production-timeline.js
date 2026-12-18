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
].map(([id,duration,heading,caption])=>Object.freeze({id:String(id),duration:Number(duration),heading:String(heading),caption:String(caption),label:String(heading)})));

export const islandLocations=Object.freeze([
  {center1:-113.05,center2:-82.19,span1:24,span2:24},
  {center1:-118.1588,center2:29.2342,span1:3,span2:3},
  {center1:-127.5365,center2:121.1413,span1:.3,span2:.3},
  {center1:-166.1272,center2:-109.7710,span1:3,span2:3}
]);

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
