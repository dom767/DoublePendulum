import { PanTiles } from './maps/pan-tiles.js';
import { ProductionPlayer } from './story/production-player.js';
import { productionPoints, compileProduction, importProduction } from './story/production-timeline.js';
import { MapPreviews } from './ui/map-previews.js';
import { setupPanelDrag } from './ui/panel-drag.js';
import { DEFAULT_PALETTE, getPalette, setPalette } from './render/palettes.js';
import { setupStoryTimeline } from './ui/story-timeline.js';
import { setupSingleDrag } from './ui/single-drag.js';
import { setupMapGestures } from './ui/map-gestures.js';
import { MapInspector } from './ui/map-inspector.js';
import { GPUBackend } from './compute/gpu-backend.js';
import { DT, INTRO_DURATION, OPENING_DURATION, openingLength, openingVisualLength } from './physics/pendulum.js';
import { SingleView } from './views/single.js';
import { element, setupChrome } from './ui/controls.js';
import { createEnsemble, createPixelField, sampleField, sampleTile, pixelInitial, cellInitial, DEG, presets } from './physics/ensemble.js';
import { zoomDomain, panDomain, wrap180 } from './physics/domain-view.js';
import { GridView } from './views/grid.js';
import { FieldView } from './views/field.js';
import { drawLegend } from './render/angle-colour.js';
import { setupAngleDomain, readDomain, readFieldDomain, writeFieldDomain } from './ui/angle-domain.js';
import { MapRunner } from './maps/runner.js';
import { DEFAULT_MAP_DT_DENOM, DEFAULT_MAP_STEPS, MAP_METRICS, isValidMetric, isValidDtDenom, formatDt, physicalDuration, drawMetricLegend } from './maps/metrics.js';
import { BookmarkStore } from './maps/bookmarks.js';
import { encodeShareHash, decodeShareHash } from './maps/state.js';

setupChrome(()=>{if(!matchMedia('(min-width: 768px)').matches){pointInspector.close();element('story-timeline').classList.add('hidden');}});
setupAngleDomain();
const status=element('view-status');
const renderStatus=element('render-status');
const renderFill=element('render-fill');
const renderLabel=element('render-label');
const form=/** @type {HTMLFormElement} */(element('parameters'));
const input=id=>/** @type {HTMLInputElement} */(element(id));
const number=id=>Number(input(id).value);
const canvas=/** @type {HTMLCanvasElement} */(element('view'));
for(const [panel,header] of [['settings','settings-header'],['story-timeline','timeline-header'],['inspector','inspector-title']]) {
  setupPanelDrag(element(panel),element(header),()=>({width:canvas.clientWidth,height:canvas.clientHeight}));
}
const view=new SingleView(canvas);
const grid=new GridView(canvas);
const fieldView=new FieldView(canvas);
const cellView=new SingleView(/** @type {HTMLCanvasElement} */(element('cell-view')));
const inspector=/** @type {HTMLDialogElement} */(element('inspector'));
const fieldLegendCanvas=/** @type {HTMLCanvasElement} */(element('field-colour-legend'));
drawLegend(/** @type {HTMLCanvasElement} */(element('colour-legend')));
let ensemble=createEnsemble(10,{center1:0,center2:0,span1:360,span2:360});
let mode='single', requestedMode='single', selected=0, fieldRun='animate';
/** @type {import('./maps/metrics.js').MapMetricId} */ let mapMetric='final-angle';
let mapSteps=DEFAULT_MAP_STEPS, mapDtDenom=DEFAULT_MAP_DT_DENOM, mapPreview=true, mapSingleBatch=true;
let pendingConfig;
let p={l1:1,l2:1,m1:1,m2:1}, grow=false, time=0, steps=0, paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
let states=new Float32Array([110*Math.PI/180,100*Math.PI/180,0,0,110*Math.PI/180+.0001,100*Math.PI/180,0,0]);
/** @type {Uint8ClampedArray|null} */ let fieldColours=null;
let backend, busy=false, resetPending=true, stepPending=false, accumulator=0, last=0, failed=false;
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
let production=null,autoplay=true;
let productionDraft=productionPoints.map(point=>({...point}));
let singleInitial=[110*DEG,100*DEG];
const mapRunner=new MapRunner();
const bookmarkStore=new BookmarkStore();
let mapGeneration=0,mapRenderStarted=0,mapRenderMs=null;
let panMoved=false,panDisplay=null,panFallback=false,panBackend;
const panTiles=new PanTiles(async(tile,config)=>{
  if(!panBackend)panBackend=backend.fork();
  panBackend.resetMetricStates(sampleField(tile.size,tile.size,tile.domain),config.metric);
  for(let done=0;done<config.steps;done+=256) {
    await panBackend.advanceMetricInPlace(Math.min(256,config.steps-done),config.p,config.metric,1/config.dtDenom,done);
  }
  return panBackend.readColours(MAP_METRICS[config.metric].mode,config.steps);
});
function paintPan() {
  if(!panDisplay)return;
  fieldView.draw(fieldRun==='map'?null:fieldColours,ensemble.width,ensemble.height,panDisplay.domain,'',
    {isPreview:true,transform:panDisplay.transform});
  if(fieldRun==='map')fieldView.drawPanTiles(panTiles.tiles,panDisplay.domain);
}

/** @type {{theta1:number,theta2:number,u:number,v:number}|null} */ let fieldProbe=null;

function productionTimeline(){return compileProduction(productionDraft);}
function stopProduction() {
  autoplay=false;
  if(!production)return;
  production.dispose();production=null;
  element('app').classList.remove('production-ending');
  mode='single';syncMode();
}
function startProduction(index=0,play=!reducedMotion) {
  if(!backend||failed)return;
  stopProduction();mapRunner.cancel();pointInspector.close();
  resetPending=false;stepPending=false;accumulator=0;last=0;
  production=new ProductionPlayer(backend,canvas,p,reducedMotion);production.setTimeline(productionDraft);
  if(index)production.seek(index);
  mode='story';syncMode();setPaused(!play);
}
function editProduction(index,mutate) {
  setPaused(true);mutate(productionDraft[index]);
  startProduction(index,false);
  timelineUI.update(productionTimeline(),production.elapsed,index,true);
}
function restoreProduction(points) {
  productionDraft=points;timelineUI.render(productionTimeline());startProduction(0,false);
}
const timelineUI=setupStoryTimeline({
  points:()=>productionDraft,
  seek:index=>startProduction(index,false),
  edit:(index,value,commit)=>{setPaused(true);productionDraft[index].duration=value;if(production)production.setTimeline(productionDraft);timelineUI.update(productionTimeline(),production?.elapsed??0,index);if(commit)editProduction(index,()=>{});},
  editText:(index,field,value,commit)=>{setPaused(true);productionDraft[index][field]=value;if(production)production.setTimeline(productionDraft);if(commit)editProduction(index,()=>{});},
  play:()=>{if(!production)startProduction();else setPaused(!paused);},
  replay:()=>startProduction(),
  defaults:()=>restoreProduction(productionPoints.map(point=>({...point}))),
  import:restoreProduction,
  parse:importProduction,
  export:points=>JSON.stringify({version:3,points:points.map(({id,duration,heading,caption})=>({id,duration,heading,caption}))},null,2)+'\n'
});
timelineUI.render(productionTimeline());
function openTimeline() {
  if(production)setPaused(true);
  element('settings').classList.add('hidden');pointInspector.close();
  element('story-timeline').classList.remove('hidden');
}
for(const id of ['edit-story','story-edit'])element(id).addEventListener('click',openTimeline);
element('timeline-close').addEventListener('click',()=>{element('story-timeline').classList.add('hidden');element(mode==='story'?'story-edit':'edit-story').focus();});
function canvasSize() {
  return {width:Math.max(2,Math.round(canvas.clientWidth)),height:Math.max(2,Math.round(canvas.clientHeight))};
}
function readMapMetric() {
  const raw=input('map-metric').value;
  return isValidMetric(raw)?raw:'final-angle';
}
function readMapSteps() {
  input('map-steps').value=String(DEFAULT_MAP_STEPS);
  return DEFAULT_MAP_STEPS;
}
function readMapDtDenom() {
  const d=Number(input('map-dt').value);
  return isValidDtDenom(d)?d:DEFAULT_MAP_DT_DENOM;
}
function updateDurationReadout() {
  const n=readMapSteps(), dt=readMapDtDenom(), T=physicalDuration(n,dt);
  element('map-duration').textContent=`T = N·Δt = ${T.toFixed(3)} s (${n} × ${formatDt(dt)})`;
}
function updateFieldLegend() {
  const activeMetric=fieldRun==='map'?mapMetric:'final-angle';
  const info=MAP_METRICS[activeMetric];
  element('field-legend-title').textContent=info.title;
  element('field-legend-copy').textContent=info.description;
  drawMetricLegend(fieldLegendCanvas,activeMetric,mapSteps,mapDtDenom);
}
function updateProbeUI() {
  const box=element('field-probe');
  if(!fieldProbe||mode!=='field') { box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  element('field-probe-text').textContent=`Selected start: θ₁ ${(fieldProbe.theta1/DEG).toFixed(4)}°, θ₂ ${(fieldProbe.theta2/DEG).toFixed(4)}°`;
}
function renderBookmarks(selectId) {
  const {builtin,saved}=bookmarkStore.list();
  const builtinGroup=element('builtin-bookmarks-group');
  const savedGroup=element('saved-bookmarks-group');
  builtinGroup.textContent=''; savedGroup.textContent='';
  for(const bm of builtin) {
    const opt=document.createElement('option');
    opt.value=bm.id; opt.textContent=bm.name;
    builtinGroup.appendChild(opt);
  }
  for(const bm of saved) {
    const opt=document.createElement('option');
    opt.value=bm.id; opt.textContent=bm.name;
    savedGroup.appendChild(opt);
  }
  const selectEl=input('bookmark-select');
  const targetId=selectId&&bookmarkStore.find(selectId)?selectId:(builtin[0]?.id||'');
  if(targetId) selectEl.value=targetId;
  syncBookmarkButtons();
}
function syncBookmarkButtons() {
  const chosen=bookmarkStore.find(input('bookmark-select').value);
  /** @type {HTMLButtonElement} */(element('bookmark-delete')).disabled=!chosen||chosen.builtin;
  /** @type {HTMLButtonElement} */(element('bookmark-clear')).disabled=bookmarkStore.list().saved.length===0;
}
function setPaused(value) {
  paused=value; element('pause-label').textContent=value?'Play':'Pause';
  element('pause').setAttribute('aria-label',value?'Play simulation':'Pause simulation');
}
setPaused(paused);
function setFieldEnabled(on) {
  const mapOn=on&&input('field-run').value==='map';
  for(const id of ['field-run','field-domain-preset','field-center1','field-center2','field-span1','field-span2']) input(id).disabled=!on;
  for(const id of ['map-metric','map-steps','map-dt','map-preview','map-pan-density','map-render']) input(id).disabled=!mapOn;
  input('map-preview').disabled=!mapOn||input('map-render').value!=='progressive';
  element('map-controls').classList.toggle('hidden',!mapOn);
}
function setGridEnabled(on) {
  for(const id of ['domain-preset','grid-size','center1','center2','span1','span2','cell-row','cell-col']) input(id).disabled=!on;
}
function makeFieldEnsemble(width,height,domain,run) {
  if(run==='map') return {size:Math.max(width,height),width,height,domain:{...domain},initial:new Float32Array(0)};
  return createPixelField(width,height,domain);
}
function restart() {
  stopProduction();
  setGridEnabled(requestedMode==='grid'); setFieldEnabled(requestedMode==='field');
  if(!form.reportValidity()) return;
  const size=canvasSize(), run=input('field-run').value==='map'?'map':'animate';
  pendingConfig={p:{l1:number('length1'),l2:number('length2'),m1:number('mass1'),m2:number('mass2')},
    grow:input('opening').value==='grow',a:number('angle1')*DEG,b:number('angle2')*DEG,
    mode:requestedMode,fieldRun:run,metric:readMapMetric(),mapSteps:readMapSteps(),mapDtDenom:readMapDtDenom(),
    mapPreview:input('map-preview').checked,mapSingleBatch:input('map-render').value!=='progressive',
    ensemble:requestedMode==='field'?makeFieldEnsemble(size.width,size.height,readFieldDomain(),run):createEnsemble(number('grid-size'),readDomain())};
  cancelInteractions(); mapRunner.cancel(); mapGeneration++; pointInspector.close();
  resetPending=true; stepPending=false; accumulator=0; fieldProbe=null; updateProbeUI(); view.clear(); cellView.clear(); fieldView.clear();
}
function applyShareState(state) {
  for(const [id,val] of [['length1',state.p.l1],['length2',state.p.l2],['mass1',state.p.m1],['mass2',state.p.m2]]) input(id).value=String(val);
  if(state.mode==='field') {
    input('field-run').value=state.fieldRun;
    input('map-metric').value=state.metric;
    input('map-steps').value=String(state.steps);
    input('map-dt').value=String(state.dtDenom);
    writeFieldDomain(state.domain);
    updateDurationReadout();
    requestedMode='field';
  } else if(state.mode==='grid') {
    input('domain-preset').value='custom';
    for(const key of ['center1','center2','span1','span2']) input(key).value=String(state.domain[key]);
    requestedMode='grid';
  } else {
    input('angle1').value=String(state.domain.center1);
    input('angle2').value=String(state.domain.center2);
    input('opening').value='fixed';
    requestedMode='single';
  }
  restart();
}
function loadShareHash(hash) {
  const decoded=decodeShareHash(hash);
  if(!decoded) return false;
  if(decoded.ok===false) { element('share-status').textContent=decoded.error; return false; }
  applyShareState(decoded.state);
  element('share-status').textContent=decoded.notice||'Loaded shared view.';
  return true;
}
form.addEventListener('submit',e=>{e.preventDefault();restart();});
element('defaults').addEventListener('click',()=>{
  productionDraft=productionPoints.map(point=>({...point}));timelineUI.render(productionTimeline());
  setPalette(DEFAULT_PALETTE);input('colour-palette').value=String(DEFAULT_PALETTE);drawLegend(/** @type {HTMLCanvasElement} */(element('colour-legend')));
  form.reset();input('speed').value='1';input('trails').checked=true;input('compare').checked=false;
  input('colour-source').value='current';input('field-run').value=mode==='field'?fieldRun:'animate';
  input('map-metric').value='final-angle';input('map-steps').value=String(DEFAULT_MAP_STEPS);
  input('map-dt').value=String(DEFAULT_MAP_DT_DENOM);input('map-preview').checked=true;input('map-pan-density').value='2';input('map-render').value='batch';
  element('share-status').textContent=''; element('bookmark-status').textContent='';
  try { if(globalThis.location?.hash) globalThis.history?.replaceState?.(null,'',globalThis.location.pathname+globalThis.location.search); } catch {}
  updateDurationReadout();
  restart();
});
element('restart').addEventListener('click',restart);
element('pause').addEventListener('click',()=>setPaused(!paused));
element('step').addEventListener('click',()=>{setPaused(true);stepPending=true;});
input('trails').addEventListener('change',()=>view.clear());
input('compare').addEventListener('change',()=>view.clear());
input('field-run').addEventListener('change',()=>{
  setFieldEnabled(mode==='field'||requestedMode==='field');
  if(mode==='field'){requestedMode='field';restart();}
});
input('map-metric').addEventListener('change',()=>{
  if(mode==='field'&&fieldRun==='map'){requestedMode='field';restart();}
});
input('map-render').addEventListener('change',()=>{if(mode==='field'&&fieldRun==='map'){requestedMode='field';restart();}});
input('map-preview').addEventListener('change',()=>{
  mapPreview=input('map-preview').checked;
  if(mode==='field'&&fieldRun==='map'){requestedMode='field';restart();}
});
input('map-steps').addEventListener('input',updateDurationReadout);
input('map-dt').addEventListener('change',updateDurationReadout);
function updateFieldResolutionText() {
  const size=canvasSize();
  if(fieldRun==='map') {
    const T=physicalDuration(mapSteps,mapDtDenom);
    element('field-resolution').textContent=`Map ${ensemble.width} × ${ensemble.height} · ${MAP_METRICS[mapMetric].shortLabel} · N = ${mapSteps}, Δt = ${formatDt(mapDtDenom)}, T = ${T.toFixed(3)} s · canvas ${size.width} × ${size.height}`;
  } else {
    element('field-resolution').textContent=`Simulation ${ensemble.width} × ${ensemble.height} · one pendulum per CSS pixel · canvas ${size.width} × ${size.height}`;
  }
}
function syncMode() {
  const isGrid=mode==='grid', isField=mode==='field';
  element('app').classList.toggle('grid-mode',isGrid);
  element('app').classList.toggle('field-mode',isField);
  element('app').classList.toggle('story-mode',mode==='story');
  element('story-overlay').classList.toggle('hidden',mode!=='story');
  for(const id of ['settings-toggle','step'])/** @type {HTMLButtonElement} */(element(id)).disabled=mode==='story'&&!production;
  for(const id of ['single-controls','opening-controls','single-display'])element(id).classList.toggle('hidden',isGrid||isField);
  for(const id of ['grid-controls','grid-display'])element(id).classList.toggle('hidden',!isGrid);
  for(const id of ['field-controls','field-display'])element(id).classList.toggle('hidden',!isField);
  setGridEnabled(isGrid); setFieldEnabled(isField);
  element('grid-toggle').setAttribute('aria-pressed',String(isGrid));
  element('field-toggle').setAttribute('aria-pressed',String(isField&&fieldRun==='animate'));
  element('fixed-map-toggle').setAttribute('aria-pressed',String(isField&&fieldRun==='map'));
  element('single-toggle').setAttribute('aria-pressed',String(mode==='single'));
  element('grid-label').textContent='Grid';
  element('field-label').textContent='Map';
  element('view').setAttribute('tabindex','0');
  element('view').setAttribute('aria-label',isField?'Pixel field and fixed-duration map. Wheel or pinch zooms; drag pans; click selects a starting point. Arrow keys pan, plus/minus zoom, Enter previews the centre.':isGrid?'Pendulum grid. Arrow keys select a cell; Enter opens inspection.':'Animated double pendulum');
  if(isGrid) for(const id of ['cell-row','cell-col'])input(id).max=String(ensemble.size);
  if(isField) { updateFieldResolutionText(); updateFieldLegend(); updateProbeUI(); }
  renderStatus.classList.toggle('hidden',!(isField&&fieldRun==='map'));
}
for(const [id,next] of [['single-toggle','single'],['grid-toggle','grid'],['field-toggle','field'],['fixed-map-toggle','field']]) {
  element(id).addEventListener('click',()=>{
    stopProduction();element('story-timeline').classList.add('hidden');
    if(mode==='story')mode='single';
    if(next==='field')input('field-run').value=id==='fixed-map-toggle'?'map':'animate';
    requestedMode=next;if(next==='single')input('opening').value='fixed';restart();
  });
}
element('settings-toggle').addEventListener('click',()=>{autoplay=false;if(production){stopProduction();requestedMode='single';restart();}});
element('step').addEventListener('click',()=>{if(production){stopProduction();requestedMode='single';restart();setPaused(true);stepPending=true;}});

element('shot').addEventListener('click',()=>{
  const link=document.createElement('a');link.download='double-pendulum.png';link.href=canvas.toDataURL('image/png');link.click();
});
function requestStory() {element('story-timeline').classList.add('hidden');startProduction();}

element('play-story').addEventListener('click',requestStory);
element('replay-story').addEventListener('click',()=>startProduction());
element('leave-story').addEventListener('click',finishProduction);
function finishProduction() {
  const domain=production?.domain??{center1:0,center2:0,span1:360,span2:360};
  const completed=production?.field.hasFullFrame?production.field:null;
  stopProduction();element('story-timeline').classList.add('hidden');
  input('field-run').value='map';input('map-metric').value='final-angle';input('map-dt').value=String(DEFAULT_MAP_DT_DENOM);
  writeFieldDomain(domain);requestedMode='field';restart();setPaused(true);
  if(completed&&pendingConfig)pendingConfig.storyMap=completed;
}
function select(index) {
  selected=index;input('cell-row').value=String(Math.floor(index/ensemble.size)+1);input('cell-col').value=String(index%ensemble.size+1);cellView.clear();
}
function inspect() {
  if(mode!=='grid')return;
  if(!input('cell-row').reportValidity()||!input('cell-col').reportValidity())return;
  if(![number('cell-row'),number('cell-col')].every(v=>Number.isInteger(v)&&v>=1&&v<=ensemble.size))return;
  select((number('cell-row')-1)*ensemble.size+number('cell-col')-1);
  if(!inspector.open)inspector.showModal();
  drawInspection(false);
}
element('inspect').addEventListener('click',inspect);
element('close-inspector').addEventListener('click',()=>inspector.close());
inspector.addEventListener('close',()=>element('inspect').focus());
canvas.addEventListener('click',event=>{
  if(mode!=='grid')return;
  const rect=canvas.getBoundingClientRect(),index=grid.hit(event.clientX-rect.left,event.clientY-rect.top,ensemble.size);
  if(index>=0){select(index);inspect();}
});
canvas.addEventListener('keydown',event=>{
  if(mode==='field') {
    const rect=canvas.getBoundingClientRect();
    if(event.key==='Enter'){event.preventDefault();choosePoint(rect.left+rect.width/2,rect.top+rect.height/2,event.shiftKey);}
    const shifts={ArrowLeft:[-.1,0],ArrowRight:[.1,0],ArrowUp:[0,-.1],ArrowDown:[0,.1]};
    if(event.key in shifts){event.preventDefault();const [x,y]=shifts[event.key];queuedDomain=panDomain(ensemble.domain,x,y);}
    if(event.key==='+'||event.key==='-'){event.preventDefault();queuedDomain=zoomDomain(ensemble.domain,event.key==='+'?.8:1.25,.5,.5);}
    return;
  }
  if(mode!=='grid')return;
  const deltas={ArrowLeft:-1,ArrowRight:1,ArrowUp:-ensemble.size,ArrowDown:ensemble.size};
  if(event.key in deltas){event.preventDefault();select(Math.max(0,Math.min(ensemble.size**2-1,selected+deltas[event.key])));}
  if(event.key==='Enter'){event.preventDefault();inspect();}
});
function replayAnglesInSingle(theta1,theta2) {
  input('angle1').value=String(wrap180(theta1/DEG));
  input('angle2').value=String(wrap180(theta2/DEG));
  for(const [id,value] of [['length1',p.l1],['length2',p.l2],['mass1',p.m1],['mass2',p.m2]]) input(id).value=String(value);
  input('opening').value='fixed';
  requestedMode='single';
  restart();
}
element('replay-cell').addEventListener('click',()=>{
  const initial=cellInitial(ensemble,selected);
  inspector.close();
  replayAnglesInSingle(initial[0],initial[1]);
  element('grid-toggle').focus();
});
element('field-replay-point').addEventListener('click',()=>{
  if(!fieldProbe) return;
  replayAnglesInSingle(fieldProbe.theta1,fieldProbe.theta2);
  element(fieldRun==='map'?'fixed-map-toggle':'field-toggle').focus();
});
function drawInspection(sample) {
  if(!inspector.open||mode!=='grid')return;
  const initial=cellInitial(ensemble,selected),current=states.slice(selected*4,selected*4+4);
  element('cell-details').textContent=`Row ${Math.floor(selected/ensemble.size)+1}, column ${selected%ensemble.size+1} · initial θ₁ ${(initial[0]/DEG).toFixed(5)}° · θ₂ ${(initial[1]/DEG).toFixed(5)}°`;
  element('cell-state').textContent=`t = ${time.toFixed(3)} s · ${steps} steps · current θ₁ ${(current[0]/DEG).toFixed(3)}° · θ₂ ${(current[1]/DEG).toFixed(3)}°`;
  cellView.draw(current,p,true,false,sample);
}
function startMapJob() {
  mapRenderStarted=Date.now();mapRenderMs=null;
  fieldView.clear();
  fieldColours=null;
  mapGeneration=mapRunner.begin({
    width:ensemble.width,
    height:ensemble.height,
    target:mapSteps,
    dtDenom:mapDtDenom,
    metric:mapMetric,
    preview:mapPreview,
    singleBatch:mapSingleBatch
  });
}
function resampleField(domain) {
  writeFieldDomain(domain);
  const size=canvasSize();
  ensemble=makeFieldEnsemble(size.width,size.height,domain,fieldRun);
  fieldProbe=null; updateProbeUI();
  fieldColours=null; time=0; steps=0; accumulator=0;
  if(fieldRun==='map') {
    startMapJob();
    if(panFallback){fieldView.hasPreview=true;panFallback=false;}
  } else {
    backend.resetStates(ensemble.initial,true);
    states=ensemble.initial.slice();
    fieldView.clear();
  }
  updateFieldResolutionText();
}
element('field-zoom-in').addEventListener('click',()=>{
  if(mode!=='field') return;
  queuedDomain=zoomDomain(ensemble.domain,0.5,0.5,0.5);
});
element('field-zoom-out').addEventListener('click',()=>{
  if(mode!=='field') return;
  queuedDomain=zoomDomain(ensemble.domain,2,0.5,0.5);
});
element('field-reset-view').addEventListener('click',()=>{
  if(mode!=='field') return;
  queuedDomain={...presets.full};
  input('field-domain-preset').value='full';
});
input('bookmark-select').addEventListener('change',syncBookmarkButtons);
element('bookmark-load').addEventListener('click',()=>{
  const bm=bookmarkStore.find(input('bookmark-select').value);
  if(!bm) return;
  input('field-run').value='map';
  input('map-metric').value=bm.metric;
  input('map-steps').value=String(bm.steps);
  input('map-dt').value=String(bm.dtDenom);
  writeFieldDomain(bm.domain);
  for(const [id,val] of [['length1',bm.p.l1],['length2',bm.p.l2],['mass1',bm.p.m1],['mass2',bm.p.m2]]) input(id).value=String(val);
  updateDurationReadout();
  requestedMode='field';
  element('bookmark-status').textContent=bm.note||`Opened “${bm.name}”.`;
  restart();
});
element('bookmark-save').addEventListener('click',()=>{
  const domain=mode==='field'?ensemble.domain:readFieldDomain();
  const snapshot={
    domain:{...domain},
    steps:readMapSteps(),
    dtDenom:readMapDtDenom(),
    metric:readMapMetric(),
    p:{...p}
  };
  try {
    const res=bookmarkStore.save(input('bookmark-name').value,snapshot);
    input('bookmark-name').value='';
    renderBookmarks(res.bookmark.id);
    element('bookmark-status').textContent=res.persisted?`Saved “${res.bookmark.name}” in this browser.`:res.error;
  } catch(error) {
    element('bookmark-status').textContent=error instanceof Error?error.message:String(error);
  }
});
element('bookmark-delete').addEventListener('click',()=>{
  const id=input('bookmark-select').value;
  const res=bookmarkStore.remove(id);
  renderBookmarks();
  element('bookmark-status').textContent=res.removed?'Removed saved bookmark.':'Built-in regions cannot be deleted.';
});
element('bookmark-clear').addEventListener('click',()=>{
  bookmarkStore.clearSaved();
  renderBookmarks();
  element('bookmark-status').textContent='Cleared saved bookmarks in this browser.';
});
element('copy-share-link').addEventListener('click',async()=>{
  const activeDomain=mode==='field'||mode==='grid'?ensemble.domain:{center1:singleInitial[0]/DEG,center2:singleInitial[1]/DEG,span1:360,span2:360};
  const hash=encodeShareHash({
    mode:mode==='story'?'grid':/** @type {'single'|'grid'|'field'} */(mode),
    fieldRun:fieldRun==='map'?'map':'animate',
    metric:mapMetric,
    steps:mapSteps,
    dtDenom:mapDtDenom,
    domain:activeDomain,
    p
  });
  const loc=globalThis.location;
  const url=loc&&loc.origin&&loc.origin!=='null'?`${loc.origin}${loc.pathname}${loc.search}${hash}`:hash;
  try {
    if(navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      element('share-status').textContent='Share link copied to clipboard.';
    } else {
      element('share-status').textContent=`Share hash: ${hash}`;
    }
  } catch {
    element('share-status').textContent=`Share hash: ${hash}`;
  }
});
let pointPanelId=0;
function makePointInspector(panel,original=false) {
  const query=name=>original?element('map-point-'+name):panel.querySelector('.map-point-'+name);
  const preview=new MapInspector({panel,canvas:/** @type {HTMLCanvasElement} */(query('view')),
    angles:query('angles'),clock:query('time'),stepCount:query('steps'),onError:fail});
  const disposeDrag=setupPanelDrag(panel,original?element('map-point-header'):panel.querySelector('.map-point-header'),()=>({width:canvas.clientWidth,height:canvas.clientHeight}));
  query('close').addEventListener('click',()=>{pointInspector.closeOne(preview);canvas.focus();});
  return {inspector:preview,remove:()=>{disposeDrag();panel.remove();}};
}
const pointInspector=new MapPreviews(makePointInspector(element('map-inspector'),true).inspector,()=>{
  const panel=/** @type {HTMLElement} */(element('map-inspector').cloneNode(true));
  const serial=++pointPanelId;
  panel.id=`map-inspector-${serial}`;
  for(const child of panel.querySelectorAll('[id]'))child.id+=`-${serial}`;
  element('app').appendChild(panel);
  const offset=24*(1+(serial-1)%6);
  panel.style.position='fixed';panel.style.right='auto';panel.style.bottom='auto';
  panel.style.width=`${Math.min(320,Math.max(1,canvas.clientWidth-16))}px`;
  panel.style.left=`${Math.max(8,canvas.clientWidth-Math.min(320,canvas.clientWidth-16)-16-offset)}px`;
  panel.style.top=`${Math.min(16+offset,Math.max(8,canvas.clientHeight-80))}px`;
  return makePointInspector(panel);
});
function choosePoint(x,y,keep=false) {
  const hit=fieldView.hit(x,y);if(!hit||!backend)return;
  const [theta1,theta2]=pixelInitial(ensemble.width,ensemble.height,hit.row,hit.col,ensemble.domain);
  fieldProbe={theta1,theta2,u:hit.u,v:hit.v};updateProbeUI();
  if(!matchMedia('(min-width: 768px)').matches) {
    element('settings').classList.add('hidden');element('nav-scrim').classList.add('hidden');
    element('settings-toggle').setAttribute('aria-pressed','false');document.body.classList.toggle('panel-open',false);
  }
  pointInspector.open(backend,theta1,theta2,p,fieldRun==='map'?{dt:1/mapDtDenom,ghostStep:mapSteps}:{},keep);
  if(fieldRun==='map')setPaused(reducedMotion);
}
let queuedDomain=null,poseVersion=0,poseReset=false;
const mapGestures=setupMapGestures(canvas,{
  enabled:()=>mode==='field'&&!resetPending,domain:()=>ensemble.domain,
  preview:(domain,transform)=>{
    if(!panMoved){mapRunner.cancel();mapGeneration++;}
    panMoved=true;panDisplay={domain,transform};
    if(fieldRun==='map') {
      const size=canvasSize(),density=number('map-pan-density')===1?1:2;
      panTiles.request(domain,size.width,size.height,density,
        {p:{...p},metric:mapMetric,steps:mapSteps,dtDenom:mapDtDenom,palette:getPalette()},
        fieldView.hasFullFrame&&domain.span1===ensemble.domain.span1&&domain.span2===ensemble.domain.span2?ensemble.domain:null);
    }
    paintPan();
  },commit:domain=>{
    if(fieldRun==='map'){fieldView.capturePanPreview();panFallback=true;}
    panTiles.cancel();panDisplay=null;panMoved=false;queuedDomain=domain;
  },tap:choosePoint
});
const singleDrag=setupSingleDrag(canvas,{
  enabled:()=>mode==='single'&&!grow&&!resetPending&&!failed,pose:()=>({states,p}),
  edit:(a,b)=>{
    setPaused(true);poseVersion++;stepPending=false;
    states=new Float32Array([a,b,0,0,a+.0001,b,0,0]);singleInitial=[a,b];
    time=0;steps=0;accumulator=0;view.clear();poseReset=true;
    input('angle1').value=String(wrap180(a/DEG));input('angle2').value=String(wrap180(b/DEG));
    view.draw(states,p,input('trails').checked,input('compare').checked,false);
  }
});
function cancelInteractions(){mapGestures.cancel();singleDrag.cancel();panTiles.cancel(true);panDisplay=null;panFallback=false;panMoved=false;queuedDomain=null;}
globalThis.addEventListener?.('resize',()=>{cancelInteractions();if(mode==='field')queuedDomain={...ensemble.domain};});
/** @param {number} index */
function changePalette(index) {
  if(index===getPalette())return;
  setPalette(index);input('colour-palette').value=String(getPalette());
  drawLegend(/** @type {HTMLCanvasElement} */(element('colour-legend')));
  updateFieldLegend();fieldColours=null;
  if(mode==='field'&&fieldRun==='map'&&mapMetric==='final-angle') {
    mapRunner.cancel();mapGeneration++;queuedDomain={...ensemble.domain};
  }
}
input('colour-palette').addEventListener('change',()=>changePalette(Number(input('colour-palette').value)));
document.addEventListener('keydown',event=>{
  const target=/** @type {HTMLElement} */(event.target);
  if(event.ctrlKey||event.metaKey||event.altKey||target?.isContentEditable||target?.closest?.('input,select,textarea,button'))return;
  if(/^[1-7]$/.test(event.key)){event.preventDefault();changePalette(Number(event.key)-1);}
});
document.addEventListener('keydown',event=>{if(event.key==='Escape'){pointInspector.close();const interrupted=panMoved;cancelInteractions();if(interrupted&&mode==='field')queuedDomain={...ensemble.domain};}});
function updateMapProgress() {
  const T=physicalDuration(mapRunner.target,mapRunner.dtDenom);
  const dtLabel=formatDt(mapRunner.dtDenom);
  renderStatus.classList.toggle('is-preview',mapRunner.isPreview);
  if(mapRunner.complete) {
    if(mapRenderMs===null)mapRenderMs=Date.now()-mapRenderStarted;
    renderFill.style.width='100%';
    renderLabel.textContent=`Complete · render ${mapRenderMs} ms · N=${mapRunner.target}`;
  } else if(mapRunner.phase==='preview') {
    const pct=Math.round(mapRunner.previewProgress*100);
    renderFill.style.width=`${pct}%`;
    renderLabel.textContent=`Preview (½×) · ${mapRunner.previewTile?.done??0} / ${mapRunner.target} steps`;
  } else {
    const pct=Math.round(mapRunner.progress*100);
    renderFill.style.width=`${pct}%`;
    renderLabel.textContent=`Preview · full map ${pct}% · N=${mapRunner.target} · T=${T.toFixed(3)} s`;
  }
}
function paintField() {
  if(fieldRun==='map') {
    const T=physicalDuration(mapRunner.target,mapRunner.dtDenom);
    const metricLabel=MAP_METRICS[mapMetric].shortLabel;
    const detail=`${metricLabel} · N=${mapRunner.target} · Δt=${formatDt(mapRunner.dtDenom)} · T=${T.toFixed(3)} s`;
    let caption, previewBadge='PREVIEW';
    if(mapRunner.complete) {
      caption=`${ensemble.width}×${ensemble.height} fixed-duration map`;
    } else if(mapRunner.phase==='preview') {
      caption=`Computing coarse ½× preview…`;
      previewBadge='PREVIEW · ½×';
    } else {
      caption=`Full ${ensemble.width}×${ensemble.height} map · ${Math.round(mapRunner.progress*100)}%`;
      previewBadge=mapRunner.previewReady?'PREVIEW · ½×':'PREVIEW';
    }
    fieldView.draw(null,ensemble.width,ensemble.height,ensemble.domain,caption,
      {isPreview:mapRunner.isPreview,previewBadge,detailLine:detail,probe:fieldProbe});
    return;
  }
  fieldView.draw(fieldColours,ensemble.width,ensemble.height,ensemble.domain,`${ensemble.width}×${ensemble.height} live field`,{probe:fieldProbe});
}
document.addEventListener('visibilitychange',()=>{last=0;accumulator=0;});
globalThis.addEventListener?.('hashchange',()=>{ if(globalThis.location?.hash) loadShareHash(globalThis.location.hash); });
function fail(error) {
  failed=true; setPaused(true); status.classList.add('error'); status.textContent=error instanceof Error?error.message:String(error);
  for(const id of ['pause','step']) /** @type {HTMLButtonElement} */(element(id)).disabled=true;
}

async function frame(now) {
  if(failed) return;
  requestAnimationFrame(frame);
  const elapsed=last?(now-last)/1000:0;last=now;
  if(!paused && !document.hidden) accumulator+=elapsed*number('speed');
  if(!document.hidden&&fieldRun==='map')pointInspector.tick(elapsed,paused,number('speed'));
  if(!busy && backend) {
    busy=true;
    try {
      if(production) {
        const active=production;
        const result=await active.tick(document.hidden?0:elapsed,paused||document.hidden,number('speed'));
        if(active!==production||!result)return;
        element('story-title').textContent=result.point.heading;element('story-caption').textContent=result.point.caption;
        element('story-chapter').textContent=`${result.index+1} / ${productionDraft.length}`;
        element('story-copy').style.opacity='1';
        element('story-progress').textContent=`${result.elapsed.toFixed(1)} / ${active.timeline.duration.toFixed(1)} s`;
        element('leave-story').textContent='Explore map';
        element('app').classList.toggle('production-ending',result.point.id==='explore');
        timelineUI.update(active.timeline,result.elapsed,result.index,result.preparing);
        status.textContent=result.preparing?'WebGPU · preparing full-resolution map / replay':'WebGPU · guided story'+(paused?' · paused':'');
        if(active.elapsed>=active.timeline.duration)finishProduction();
        return;
      }
      if(queuedDomain&&!resetPending){const domain=queuedDomain;queuedDomain=null;resampleField(domain);}
      if(poseReset){backend.reset(states[0],states[1]);poseReset=false;}
      if(resetPending) {
        if(!pendingConfig)restart();
        const config=pendingConfig;
        p=config.p;grow=config.grow;mode=config.mode;ensemble=config.ensemble;fieldRun=config.fieldRun;
        mapMetric=config.metric;mapSteps=config.mapSteps;mapDtDenom=config.mapDtDenom;mapPreview=config.mapPreview;mapSingleBatch=config.mapSingleBatch;
        singleInitial=[config.a,config.b];
        if(mode==='grid'||(mode==='field'&&fieldRun==='animate')){backend.resetStates(ensemble.initial,mode==='field');states=ensemble.initial.slice();fieldColours=null;}
        else if(mode==='field'&&fieldRun==='map'){fieldColours=null;}
        else {backend.reset(config.a,config.b);states=new Float32Array([config.a,config.b,0,0,config.a+.0001,config.b,0,0]);}
        if(mode==='field'&&fieldRun==='map') {
          startMapJob();
          const completed=config.storyMap;
          if(completed&&completed.width===ensemble.width&&completed.height===ensemble.height) {
            for(const key of ['field','fieldCtx','image','width','height','completedBands','hasFullFrame'])fieldView[key]=completed[key];
            mapRunner.tiles.forEach(tile=>{tile.done=mapRunner.target;});
            mapRunner.tileIndex=mapRunner.tiles.length;mapRunner.completedPixels=mapRunner.totalPixels;
            mapRunner.done=mapRunner.target;mapRunner.complete=true;mapRunner.phase='complete';
          }
        }
        else mapRunner.cancel();
        select(0);syncMode();
        resetPending=false;time=0;steps=0;accumulator=0;view.clear();
      }
      if(mode==='field') {
        if(fieldRun==='map') {
          if(panMoved) {
            if(!document.hidden)await panTiles.pump();
            if(panMoved) {
              paintPan();renderStatus.classList.add('is-preview');
              renderFill.style.width=`${Math.round(panTiles.progress*100)}%`;
              renderLabel.textContent=`Pan preview ${Math.round(panTiles.progress*100)}%`;
              status.textContent='WebGPU · rendering newly visible map tiles';
            }
            return;
          }
          if(!mapRunner.complete&&!document.hidden&&!panMoved) {
            const gen=mapGeneration;
            const dt=1/mapRunner.dtDenom;
            const colourMode=MAP_METRICS[mapMetric].mode;
            await mapRunner.pumpTile({
              loadTile:tile=>{
                const tileStates=tile.isPreview
                  ?sampleField(tile.width,tile.height,ensemble.domain)
                  :sampleTile(ensemble.width,ensemble.height,tile.rowStart,tile.rowEnd,ensemble.domain);
                backend.resetMetricStates(tileStates,mapMetric);
              },
              advance:async(batch,stepOffset)=>{
                await backend.advanceMetricInPlace(batch,p,mapMetric,dt,stepOffset);
              },
              readColours:async()=>backend.readColours(colourMode,mapRunner.target),
              commitTile:(tile,colours)=>{
                if(tile.isPreview) fieldView.setPreview(colours,tile.width,tile.height);
                else fieldView.putTile(colours,ensemble.width,ensemble.height,tile.rowStart,tile.rowEnd);
              }
            },gen,64);
            if(gen!==mapGeneration) return;
          }
          updateMapProgress();
          if(resetPending)return;
          if(!panMoved) paintField();
          const T=physicalDuration(mapRunner.target,mapRunner.dtDenom);
          const stateTag=mapRunner.complete?'complete':mapRunner.phase==='preview'?'preview ½×':`preview ${Math.round(mapRunner.progress*100)}%`;
          status.textContent=`WebGPU · ${ensemble.width}×${ensemble.height} pixels · ${MAP_METRICS[mapMetric].shortLabel} · N = ${mapRunner.target} · Δt = ${formatDt(mapRunner.dtDenom)} · T = ${T.toFixed(3)} s · ${stateTag}`;
          return;
        }
        const count=stepPending?1:paused?0:Math.min(32,Math.floor(accumulator/DT));
        if(stepPending) stepPending=false;else if(!paused) accumulator-=count*DT;
        if(count>0){await backend.advanceInPlace(count,p);steps+=count;time=steps*DT;}
        if(!document.hidden)pointInspector.tick(elapsed,paused,number('speed'),steps);
        if(count>0||!fieldColours) fieldColours=await backend.readColours(0,1000);
        if(resetPending)return;
        if(!panMoved) paintField();
        status.textContent=`WebGPU · ${ensemble.width}×${ensemble.height} pixels · live · t = ${time.toFixed(2)} s · ${steps} steps · Δt = 1/480 s${paused?' · paused':''}${accumulator>.25?' · catching up':''}`;
        return;
      }
      const count=stepPending?1:paused?0:Math.min(32,Math.floor(accumulator/DT));
      if(stepPending) stepPending=false;else if(!paused) accumulator-=count*DT;
      if(count>0) {
        const version=poseVersion;let nextStates;
        if(mode==='single' && grow && time<OPENING_DURATION && p.l2>0) {
          const start=time;
          if(start+count*DT<=INTRO_DURATION)nextStates=await backend.advance(count,{...p,l2:0});
          else nextStates=await backend.advanceVarying(count,i=>({...p,l2:openingLength(start+i*DT,p.l2)}));
        } else { nextStates=await backend.advance(count,p); }
        if(version!==poseVersion||resetPending)return;
        states=nextStates;
        steps+=count;time=steps*DT;
      }
      if(resetPending)return;
      if(mode==='grid') {
        grid.draw(states,ensemble,p,selected,input('colour-source').value==='initial',!element('settings').classList.contains('hidden'));
        drawInspection(count>0);
      } else {
        const visual={...p,l2:grow?openingVisualLength(time,p.l2):p.l2};
        view.draw(states,visual,input('trails').checked,input('compare').checked,count>0);
      }
      const simple=mode==='single'&&(p.l2===0||(grow&&time<INTRO_DURATION));
      const extending=mode==='single'&&grow&&time>=INTRO_DURATION&&time<OPENING_DURATION&&p.l2>0;
      element('opening-title').textContent=simple?'The rhythm of\na single pendulum.':extending?'One more arm.\nA richer motion.':'Simple rules.\nComplex motion.';
      element('phase').textContent=mode==='grid'?'Many beginnings. The same rules.':simple?'A predictable rhythm':extending?'From one arm to two':'Deterministic does not mean predictable';
      element('explanation').textContent=mode==='grid'?'Position records the starting angles. Colour records the current angles, unless initial-colour reference is selected.':simple?'Back and forth, a single pendulum repeats its swing. With no friction, the same starting conditions give the same steady rhythm.':extending?'After ten seconds of regular swings, the second arm grows over eight simulation seconds. A new degree of freedom opens up richer motion.':'Compare nearby starting angles. Some trajectories separate rapidly; others stay regular.';
      status.textContent=`WebGPU · ${mode==='grid'?ensemble.size**2+' cells · ':''}t = ${time.toFixed(2)} s · ${steps} steps · Δt = 1/480 s${paused?' · paused':''}${accumulator>.25?' · catching up':''}`;
    } catch(error) {fail(error);} finally {busy=false;}
  }
}

setGridEnabled(false); setFieldEnabled(false);
renderBookmarks();
updateDurationReadout();
if(globalThis.location?.hash)autoplay=!loadShareHash(globalThis.location.hash);
GPUBackend.create().then(gpu=>{
  backend=gpu;
  gpu.device.lost.then(info=>fail(new Error(`GPU device lost: ${info.message}. Reload to reconnect.`)));
  gpu.device.addEventListener('uncapturederror',e=>fail(new Error(e.error.message)));
  for(const id of ['pause','step']) /** @type {HTMLButtonElement} */(element(id)).disabled=false;
  /** @type {HTMLButtonElement} */(element('play-story')).disabled=false;
  if(autoplay)startProduction();
  requestAnimationFrame(frame);
}).catch(fail);
view.draw(states,p,false,false,false);
