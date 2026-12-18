import test from 'node:test';
import assert from 'node:assert/strict';
import { PanTiles } from '../src/maps/pan-tiles.js';

const full={center1:0,center2:0,span1:360,span2:360};
const config={steps:2000,dtDenom:240,metric:'final-angle'};
async function finish(tiles){for(let i=0;i<1000&&tiles.progress<1;i++)await tiles.pump();assert.equal(tiles.progress,1);}

test('live pan tiles reuse a fixed sampling lattice and compute only newly exposed strips',async()=>{
  const calls=[];
  const tiles=new PanTiles(async(tile,settings)=>{calls.push(tile);assert.equal(settings.steps,2000);return new Uint8ClampedArray(tile.size*tile.size*4);});
  tiles.request(full,256,256,2,config,null);await finish(tiles);
  assert.equal(calls.length,4);
  const first=calls[0],panned={...full,center1:90};
  tiles.request(panned,256,256,2,config,full);await finish(tiles);
  assert.equal(calls.length,6,'Only the two newly exposed tiles need computing');
  assert.ok(tiles.cache.get(first.key)===first,'Cached samples retain their original angle coordinates');
  tiles.request(full,256,256,2,config,null);await finish(tiles);
  assert.equal(calls.length,6,'Returning to a cached view requires no integration');
});

test('2x2 pan preview sampling needs a quarter of the simulations at the same viewport size',()=>{
  const tiles=new PanTiles(async()=>new Uint8ClampedArray());
  tiles.request(full,256,256,1,config,null);
  const fine=tiles.visible.reduce((sum,tile)=>sum+tile.size*tile.size,0);
  tiles.request(full,256,256,2,config,null);
  const coarse=tiles.visible.reduce((sum,tile)=>sum+tile.size*tile.size,0);
  assert.equal(fine,4*coarse);
});

test('pan requests coalesce during readback and obsolete tiles never paint at a new location',async()=>{
  /** @type {(value:Uint8ClampedArray)=>void} */ let release=()=>{};
  const tiles=new PanTiles(()=>new Promise(resolve=>{release=resolve;}));
  tiles.request(full,256,256,2,config,null);
  const work=tiles.pump();
  tiles.request({...full,center1:900},256,256,2,config,null);
  release(new Uint8ClampedArray(64*64*4));await work;
  assert.equal(tiles.cache.size,1,'Completed work can be retained for a return pan');
  assert.equal(tiles.tiles.length,0,'Offscreen results are not drawn over the new view');
  const next=tiles.pump();tiles.cancel(true);release(new Uint8ClampedArray(64*64*4));await next;
  assert.equal(tiles.cache.size,0,'Cancelled results cannot overwrite a restarted view');
});

test('cached tile colours own their data even when GPU readback storage is reused',async()=>{
  const shared=new Uint8ClampedArray(64*64*4);
  const tiles=new PanTiles(async()=>shared);
  tiles.request(full,256,256,2,config,null);await tiles.pump();
  shared.fill(123);
  assert.equal(tiles.tiles[0].colours[0],0);
  tiles.request(full,256,256,2,{...config,dtDenom:480},null);
  assert.equal(tiles.cache.size,0,'Simulation settings invalidate colour and physics caches');
});
