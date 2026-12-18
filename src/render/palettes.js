/** Session-only display choice shared by Canvas2D and WebGPU. */
export const PALETTES = [
  {name:'Original',stops:[]},
  {name:'Baffled Cat amber',stops:[[28,24,18],[133,83,32],[242,165,68],[246,239,226]]},
  {name:'Baffled Cat teal',stops:[[28,24,18],[45,91,87],[111,184,174],[246,239,226]]},
  {name:'Baffled Cat teal & amber',stops:[[38,69,66],[111,184,174],[246,239,226],[242,165,68],[116,64,25]]},
  {name:'Viridis',stops:[[68,1,84],[59,82,139],[33,145,140],[94,201,98],[253,231,37]]},
  {name:'Inferno',stops:[[0,0,4],[87,16,110],[188,55,84],[249,142,9],[252,255,164]]},
  {name:'Blue-white-red',stops:[[49,54,149],[116,173,209],[247,247,247],[244,109,67],[165,0,38]]}
];
export const DEFAULT_PALETTE=3;
let palette=DEFAULT_PALETTE;
export function getPalette() { return palette; }
/** @param {number} index */
export function setPalette(index) {
  if(Number.isInteger(index)&&index>=0&&index<PALETTES.length)palette=index;
}
/** Smooth periodic projection of both angles onto a gradient.
 * @param {number} a @param {number} b */
export function gradientPosition(a,b) { return .5+.25*(Math.cos(a)+Math.sin(b)); }
/** @param {number} a @param {number} b @param {number[]} out */
export function gradientRGB(a,b,out) {
  const stops=PALETTES[palette].stops;
  const t=gradientPosition(a,b)*(stops.length-1),i=Math.min(stops.length-2,Math.floor(t)),f=t-i;
  for(let c=0;c<3;c++)out[c]=Math.round(stops[i][c]+(stops[i+1][c]-stops[i][c])*f);
  return out;
}
// Generate shader stops from the same data as the CPU renderer.
export const paletteWGSL = `
fn angleGradient(a:f32,b:f32) -> vec3f {
  let t=clamp(.5+.25*(cos(a)+sin(b)),0.0,1.0);
  switch cp.z {
${PALETTES.slice(1).map((p,index)=>`case ${index+1}u: {
  let x=t*${(p.stops.length-1).toFixed(1)};
${p.stops.slice(0,-1).map((s,i)=>`  if (x <= ${(i+1).toFixed(1)}) { return mix(vec3f(${s.map(v=>v.toFixed(1)).join(',')}),vec3f(${p.stops[i+1].map(v=>v.toFixed(1)).join(',')}),x-${i.toFixed(1)})/255.0; }`).join('\n')}
  return vec3f(${p.stops.at(-1).map(v=>v.toFixed(1)).join(',')})/255.0;
}`).join('\n')}
  default: { return vec3f(0.0); }
  }
}`;
