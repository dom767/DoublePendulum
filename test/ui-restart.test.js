import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

// Boot complete browser modules with the declared HTML controls, without a DOM framework.
async function boot(supported=false,desktop=false,options={}) {
  const documentListeners={};
  const html=readFileSync('index.html','utf8'), nodes=new Map();
  for(const match of html.matchAll(/\bid="([^"]+)"[^>]*>/g)) {
    const listeners={};
    const classes=new Set((match[0].match(/class="([^"]*)"/)?.[1]??'').split(/\s+/).filter(Boolean));
    const children=[];
    const node={value:match[0].match(/\bvalue="([^"]*)"/)?.[1]??'',checked:match[0].includes('checked'),disabled:false,
      textContent:'',attributes:{},style:{},width:0,height:0,clientWidth:1000,clientHeight:800,children,
      appendChild(child){children.push(child);return child;},
      classList:{toggle:(x,force)=>{if(force??!classes.has(x))classes.add(x);else classes.delete(x);},contains:x=>classes.has(x),add:x=>classes.add(x),remove:x=>classes.delete(x)},
      addEventListener:(type,fn)=>{const previous=listeners[type];listeners[type]=e=>{previous?.(e);return fn(e);};},setAttribute(name,value){this.attributes[name]=value;},focus(){},reportValidity:()=>true,reset(){},
      open:false,showModal(){this.open=true;},close(){this.open=false;listeners.close?.();},
      setPointerCapture(){},releasePointerCapture(){},hasPointerCapture:()=>false,
      getBoundingClientRect:()=>({left:0,top:0,width:1000,height:800}),
      listeners,getContext:()=>new Proxy({},{get:()=>()=>{}})};
    nodes.set(match[1],node);
  }
  nodes.get('colour-palette').value='3';
  nodes.get('speed').value='1';nodes.get('opening').value='fixed';
  nodes.get('grid-size').value='10';nodes.get('colour-source').value='current';
  nodes.get('field-run').value='animate';
  nodes.get('map-metric').value='final-angle';nodes.get('map-dt').value='120';
  nodes.get('domain-preset').value='full';nodes.get('field-domain-preset').value='full';
  const frames=[],calls=[],copied=[];
  const storageMap=new Map();
  let state=new Float32Array(8);
  const gpu={fork(){return {...this,destroy(){}};},device:{lost:new Promise(()=>{}),addEventListener(){}},
    reset(a,b){state=new Float32Array([a,b,0,0,a+.0001,b,0,0]);calls.push({kind:'reset',state:state.slice()});},
    resetStates(initial){state=initial.slice();calls.push({kind:'grid',state:state.slice()});},
    resetMetricStates(initial,metric){state=initial.slice();calls.push({kind:'grid',state:state.slice(),metric});},
    async advance(count,p){calls.push({kind:'advance',count,p});return state.slice();},
    async advanceInPlace(count,p,dt){calls.push({kind:'inplace',count,p,dt});},
    async advanceMetricInPlace(count,p,metric,dt,offset){calls.push({kind:'inplace',count,p,metric,dt,offset});},
    async readColours(mode=0,target=1000){calls.push({kind:'colours',mode,target});return new Uint8ClampedArray(state.length);},
    async advanceVarying(count,paramsAt){return this.advance(count,paramsAt(0));}};
  const location={origin:'http://127.0.0.1:8093',pathname:'/',search:'',hash:options.hash||''};
  const context=vm.createContext({console,Float32Array,Uint8ClampedArray,Uint32Array,Math,Number,Error,String,Array,Object,JSON,Date,URLSearchParams,setTimeout,clearTimeout,devicePixelRatio:1,
    location,history:{replaceState(_s,_t,url){const i=String(url).indexOf('#');location.hash=i>=0?String(url).slice(i):'';}},
    localStorage:{getItem:k=>storageMap.get(k)??null,setItem:(k,v)=>{storageMap.set(k,String(v));}},
    navigator:{clipboard:{async writeText(text){copied.push(text);}}},
    ImageData:class ImageData{constructor(data,width,height){if(typeof data==='number'){this.width=data;this.height=width;this.data=new Uint8ClampedArray(data*width*4);}else{this.data=data;this.width=width;this.height=height??data.length/width/4;}}},
    document:{getElementById:id=>{assert.ok(nodes.has(id),`HTML declares #${id}`);return nodes.get(id);},
      createElement:tag=>tag!=='canvas'?{value:'',textContent:'',style:{},children:[],listeners:{},appendChild(child){this.children.push(child);return child;},addEventListener(type,fn){this.listeners[type]=fn;},setAttribute(){},classList:{toggle(){}}}:({width:0,height:0,getContext:()=>new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4),width:w,height:h}),putImageData(){},drawImage(){},setTransform(){},clearRect(){},fillRect(){},fillText(){},measureText:()=>({width:40}),setLineDash(){},strokeRect(){},save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},arc(){},fill(){},translate(){},rotate(){}},{get:(t,prop)=>prop in t?t[prop]:()=>{}})}),
      body:{classList:{toggle(){}}},addEventListener(type,fn){(documentListeners[type]??=[]).push(fn);}},
    getComputedStyle:()=>({getPropertyValue:()=> 'monospace'}),
    matchMedia:query=>({matches:query==='(min-width: 768px)'?desktop:query==='(prefers-reduced-motion: reduce)'&&!!options.reducedMotion,addEventListener(){}}),requestAnimationFrame:fn=>frames.push(fn)});
  const cache=new Map();
  function load(url) {
    if(cache.has(url.href))return cache.get(url.href);
    if(supported&&url.pathname.endsWith('/gpu-backend.js')) {
      const mod=new vm.SyntheticModule(['GPUBackend'],function(){this.setExport('GPUBackend',{create:async()=>gpu});},{context,identifier:url.href});
      cache.set(url.href,mod);return mod;
    }
    const mod=new vm.SourceTextModule(readFileSync(url,'utf8'),{context,identifier:url.href});cache.set(url.href,mod);
    return mod;
  }
  const main=load(new URL('../src/main.js',import.meta.url));
  await main.link((specifier,parent)=>load(new URL(specifier,parent.identifier)));await main.evaluate();
  await new Promise(resolve=>setImmediate(resolve));
  return {nodes,calls,copied,location,key(event){for(const fn of documentListeners.keydown??[])fn(event);},async tick(now){const frame=frames.shift();assert.ok(frame,'Frame is scheduled');await frame(now);}};
}
test('UI boots, handles unsupported GPU, and binds restart to valid form settings',async()=>{
  const {nodes}=await boot();
  assert.match(nodes.get('view-status').textContent,/WebGPU is required/);
  assert.equal(nodes.get('pause').disabled,true);
  assert.doesNotThrow(()=>nodes.get('restart').listeners.click());
  assert.doesNotThrow(()=>nodes.get('parameters').listeners.submit({preventDefault(){}}));
});

test('settings start hidden on desktop and phone, and remain discoverable through Settings',async()=>{
  for(const desktop of [false,true]) {
    const {nodes}=await boot(false,desktop);
    assert.equal(nodes.get('settings').classList.contains('hidden'),true);
    nodes.get('settings-toggle').listeners.click();
    assert.equal(nodes.get('settings').classList.contains('hidden'),false);
  }
});

test('mode buttons take over autoplay immediately, and Settings exposes ordinary controls',async()=>{
  for(const id of ['single-toggle','grid-toggle','field-toggle','fixed-map-toggle','settings-toggle']) {
    const {nodes,tick}=await boot(true);await tick(100);
    nodes.get(id).listeners.click();await tick(200);
    assert.equal(nodes.get('app').classList.contains('story-mode'),false,id);
    if(id==='settings-toggle')assert.equal(nodes.get('settings').classList.contains('hidden'),false);
    await tick(300);assert.equal(nodes.get('app').classList.contains('story-mode'),false,'Autoplay stays cancelled');
  }
});

test('valid shared views override autoplay while an unrelated hash does not',async()=>{
  const {encodeShareHash}=await import('../src/maps/state.js');
  const hash=encodeShareHash({mode:'single',fieldRun:'animate',domain:{center1:15,center2:20,span1:360,span2:360},steps:2000,dtDenom:240,metric:'final-angle',p:{l1:1,l2:1,m1:1,m2:1}});
  const shared=await boot(true,true,{hash});await shared.tick(100);
  assert.equal(shared.nodes.get('app').classList.contains('story-mode'),false);
  assert.equal(shared.nodes.get('angle1').value,'15');
  const ordinary=await boot(true,true,{hash:'#unrelated'});await ordinary.tick(100);
  assert.equal(ordinary.nodes.get('app').classList.contains('story-mode'),true);
});

test('optional introduction runs only the GPU single-arm branch for the first ten seconds',async()=>{
  const {nodes,calls,tick}=await boot(true,true);
  nodes.get('single-toggle').listeners.click();nodes.get('opening').value='grow';nodes.get('restart').listeners.click();
  await tick(100);
  assert.match(nodes.get('phase').textContent,/predictable rhythm/);
  for(let i=1;i<=150;i++)await tick(100+i*100);
  const intro=calls.filter(c=>c.kind==='advance');
  assert.equal(intro.reduce((total,c)=>total+c.count,0),4800);
  assert.ok(intro.every(c=>c.p.l2===0));
  assert.equal(calls.some(c=>c.kind==='grid'),false,'The manual opening keeps its single-arm introduction');
  assert.match(nodes.get('phase').textContent,/one arm to two/);
  await tick(15200);await tick(15300);
  assert.ok(calls.filter(c=>c.kind==='advance').at(-1).p.l2>0);
});

test('grid mode resets the GPU ensemble, steps it, inspects a cell and replays in single mode',async()=>{
  const {nodes,calls,tick}=await boot(true);
  nodes.get('pause').listeners.click();await tick(100);calls.length=0;
  assert.equal(nodes.get('pause-label').textContent,'Play');
  nodes.get('grid-size').value='6';nodes.get('grid-toggle').listeners.click();await tick(116);
  assert.equal(calls.find(c=>c.kind==='grid').state.length,36*4);
  assert.match(nodes.get('view-status').textContent,/36 cells/);
  assert.equal(nodes.get('opening-controls').classList.contains('hidden'),true);
  nodes.get('step').listeners.click();await tick(132);
  assert.equal(calls.at(-1).count,1);assert.match(nodes.get('view-status').textContent,/1 steps/);
  nodes.get('cell-row').value='2';nodes.get('cell-col').value='3';nodes.get('inspect').listeners.click();
  assert.equal(nodes.get('inspector').open,true);
  assert.match(nodes.get('cell-details').textContent,/Row 2, column 3/);
  const initial=calls.find(c=>c.kind==='grid').state.slice((1*6+2)*4,(1*6+2)*4+4);
  nodes.get('length1').value='2'; // Unapplied draft must not change the replayed cell's physical parameters.
  nodes.get('replay-cell').listeners.click();await tick(148);
  assert.equal(nodes.get('inspector').open,false);assert.equal(nodes.get('opening').value,'fixed');
  const resets=calls.filter(c=>c.kind==='reset'),replay=resets.at(-1).state;
  assert.equal(replay[0],initial[0]);assert.equal(replay[1],initial[1]);
  nodes.get('step').listeners.click();await tick(164);
  assert.equal(calls.filter(c=>c.kind==='advance').at(-1).p.l1,1);
  assert.equal(nodes.get('single-controls').classList.contains('hidden'),false);
  assert.match(nodes.get('view-status').textContent,/1 steps/);
});

test('autoplay ends at persistent mode cards and opens the selected mode',async()=>{
  const {nodes,calls,tick}=await boot(true);
  nodes.get('view').clientWidth=64;nodes.get('view').clientHeight=48;
  await tick(100);
  assert.equal(nodes.get('app').classList.contains('story-mode'),true);
  assert.equal(nodes.get('story-title').textContent,'Pendulums are predictable');
  assert.equal(nodes.get('pause-label').textContent,'Pause');
  let clock=100;
  async function to(seconds) {
    for(let i=0;i<10000;i++) {
      if(parseFloat(nodes.get('story-progress').textContent)>=seconds)return;
      await tick(clock+=100);
    }
    assert.fail('Story did not reach '+seconds+' seconds: '+nodes.get('view-status').textContent);
  }
  await to(19);assert.ok(calls.some(c=>c.kind==='grid'&&c.state.length===9*4));
  nodes.get('pause').listeners.click();await tick(clock+=100);
  const held=nodes.get('story-progress').textContent;await tick(clock+=100);
  assert.equal(nodes.get('story-progress').textContent,held);nodes.get('pause').listeners.click();
  await to(39);assert.ok(calls.some(c=>c.kind==='grid'&&c.state.length===256*4));
  await to(47);const count=calls.filter(c=>c.kind==='advance').length;
  await to(50);assert.equal(calls.filter(c=>c.kind==='advance').length,count,'Colour reveal holds physics');
  await to(61);assert.ok(calls.some(c=>c.kind==='grid'&&c.state.length===4096*4));
  await to(71);assert.ok(calls.some(c=>c.kind==='grid'&&c.state.length===64*48*4));
  const beforeCloseups=calls.length;
  await to(89);assert.ok(calls.slice(beforeCloseups).some(c=>c.kind==='grid'&&c.state.length===4),'One selected pixel state is replayed');
  await to(116);assert.equal(nodes.get('app').classList.contains('production-ending'),true);
  assert.equal(nodes.get('story-choices').classList.contains('hidden'),false);
  for(const name of ['single','grid','map','fixed-map'])assert.equal(nodes.get('explore-'+name+'-image').width,320);
  await to(120);for(let i=0;i<3;i++)await tick(clock+=100);
  assert.equal(nodes.get('app').classList.contains('production-ending'),true,'The chooser waits for a selection');
  assert.equal(nodes.get('pause-label').textContent,'Play');
  nodes.get('explore-fixed-map').listeners.click();await tick(clock+=100);
  assert.equal(nodes.get('app').classList.contains('story-mode'),false);
  assert.equal(nodes.get('story-choices').classList.contains('hidden'),true);
  assert.equal(nodes.get('fixed-map-toggle').attributes['aria-pressed'],'true');
  nodes.get('play-story').listeners.click();await tick(clock+=100);
  assert.match(nodes.get('story-progress').textContent,/^0.0 \/ 120.0/);
  nodes.get('single-toggle').listeners.click();await tick(clock+=100);
  assert.equal(nodes.get('app').classList.contains('story-mode'),false);
});

test('every explore card activates the same mode as its menu button',async()=>{
  for(const [name,menu] of [['single','single-toggle'],['grid','grid-toggle'],['map','field-toggle'],['fixed-map','fixed-map-toggle']]) {
    const {nodes,tick}=await boot(true);await tick(100);
    nodes.get('explore-'+name).listeners.click();await tick(200);
    assert.equal(nodes.get(menu).attributes['aria-pressed'],'true',name);
    assert.equal(nodes.get('app').classList.contains('story-mode'),false);
    assert.equal(nodes.get('story-choices').classList.contains('hidden'),true);
    if(name==='single')assert.equal(nodes.get('opening').value,'fixed');
  }
});

test('pixel field matches the canvas, animates in place, then maps exactly 1000 steps',async()=>{
  const {nodes,calls,tick}=await boot(true);
  nodes.get('field-run').value='animate';
  nodes.get('field-toggle').listeners.click();await tick(100);await tick(116);
  const field=calls.find(c=>c.kind==='grid');
  assert.equal(field.state.length,1000*800*4);
  assert.ok(calls.some(c=>c.kind==='colours'));
  assert.match(nodes.get('view-status').textContent,/1000×800 pixels/);
  assert.equal(nodes.get('app').classList.contains('field-mode'),true);
  nodes.get('field-run').value='map';
  nodes.get('field-run').listeners.change();
  let clock=132;
  for(let i=0;i<80;i++)await tick(clock+=16);
  const inplace=calls.filter(c=>c.kind==='inplace');
  assert.ok(inplace.reduce((n,c)=>n+c.count,0)>=1000);
  assert.match(nodes.get('render-label').textContent,/1000/);
  nodes.get('view').listeners.wheel({preventDefault(){},deltaY:-1,clientX:250,clientY:200});
  const beforeZoom=calls.filter(c=>c.kind==='grid').length;
  await new Promise(resolve=>setTimeout(resolve,170));
  await tick(clock+=16);await tick(clock+=16);
  assert.ok(calls.filter(c=>c.kind==='grid').length>beforeZoom,'Zoom resamples a new field');
});

test('milestone 4 map controls: metrics, fixed N/Δt, preview badge, bookmarks, reset view, and share link',async()=>{
  const {nodes,calls,copied,tick}=await boot(true,true);
  let clock=100;
  await tick(clock+=16);
  // Open curated low-energy candidate regular bookmark (first-flip, 120° span).
  nodes.get('bookmark-select').value='builtin:low-energy';
  nodes.get('bookmark-load').listeners.click();
  await tick(clock+=16);
  assert.equal(nodes.get('app').classList.contains('field-mode'),true);
  assert.match(nodes.get('render-label').textContent,/Refining/,'The 2x2 image is displayed before 1x1 refinement');
  for(let i=0;i<90;i++) await tick(clock+=16);
  assert.equal(nodes.get('render-status').classList.contains('is-preview'),false,'Preview flag clears once all full-res tiles complete');
  assert.match(nodes.get('render-label').textContent,/Complete.*N=1000/);
  assert.ok(calls.some(c=>c.kind==='inplace'&&c.metric==='first-flip'));

  // Change N and Δt and switch to sensitivity metric.
  nodes.get('map-steps').value='400';
  nodes.get('map-dt').value='960';
  nodes.get('map-metric').value='sensitivity';
  nodes.get('parameters').listeners.submit({preventDefault(){}});
  await tick(clock+=16);await tick(clock+=16);
  assert.ok(calls.some(c=>c.kind==='inplace'&&c.metric==='sensitivity'&&Math.abs(c.dt-1/960)<1e-9));

  // Save a custom bookmark, copy share link, then reset view.
  nodes.get('bookmark-name').value='Candidate island';
  nodes.get('bookmark-save').listeners.click();
  assert.match(nodes.get('bookmark-status').textContent,/Candidate island/);
  await nodes.get('copy-share-link').listeners.click();
  assert.equal(copied.length,1);
  assert.match(copied[0],/#.*metric=sensitivity.*n=1000.*dt=960/);
  nodes.get('field-reset-view').listeners.click();await tick(clock+=16);
  assert.equal(nodes.get('field-span1').value,'360');

  // Boot a fresh instance from the copied share link hash.
  const hash=copied[0].slice(copied[0].indexOf('#'));
  const shared=await boot(true,true,{hash});
  await shared.tick(200);
  assert.equal(shared.nodes.get('app').classList.contains('field-mode'),true);
  assert.equal(shared.nodes.get('map-metric').value,'sensitivity');
  assert.equal(shared.nodes.get('map-steps').value,'1000');
  assert.equal(shared.nodes.get('map-dt').value,'960');
});


test('direct modes stay explicit and static computation completes while paused',async()=>{
  const {nodes,calls,tick}=await boot(true);await tick(100);
  assert.equal(calls.filter(c=>c.kind==='advance').length,0);
  nodes.get('grid-toggle').listeners.click();await tick(116);
  assert.equal(nodes.get('grid-label').textContent,'Grid');assert.match(nodes.get('view-status').textContent,/100 cells/);
  nodes.get('grid-toggle').listeners.click();await tick(132);assert.match(nodes.get('view-status').textContent,/100 cells/);
  nodes.get('pause').listeners.click();nodes.get('fixed-map-toggle').listeners.click();
  for(let i=0;i<90;i++)await tick(148+i*16);
  assert.match(nodes.get('render-label').textContent,/Complete/);assert.equal(nodes.get('pause-label').textContent,'Play');
  assert.equal(nodes.get('fixed-map-toggle').attributes['aria-pressed'],'true');
  const batches=calls.filter(c=>c.kind==='inplace');assert.ok(batches.length>0);
  assert.ok(batches.every(c=>Math.abs(c.dt-1/120)<1e-9));
  const completed=calls.length;await tick(2000);assert.equal(calls.length,completed,'Completed static pixels never advance again');
  nodes.get('field-toggle').listeners.click();await tick(2016);
  assert.equal(nodes.get('field-run').value,'animate');
  assert.equal(nodes.get('fixed-map-toggle').attributes['aria-pressed'],'false');
  assert.equal(nodes.get('field-toggle').attributes['aria-pressed'],'true');
  nodes.get('single-toggle').listeners.click();await tick(2032);assert.equal(nodes.get('opening').value,'fixed');
});


test('timeline UI updates cumulative totals, previews, pauses, replays and cancels on mode exit',async()=>{
  const {nodes,tick}=await boot(true);
  await tick(100);nodes.get('edit-story').listeners.click();
  assert.equal(nodes.get('story-timeline').classList.contains('hidden'),false);
  const rows=nodes.get('timeline-points').children;
  assert.equal(rows.length,15);
  assert.equal(rows[0].children[5].textContent,'Animation: Show the single pendulum swinging. Keep the camera still.');
  const duration=rows[0].children[2].children[1];duration.value='0';duration.listeners.input();
  assert.match(nodes.get('timeline-clock').textContent,/112.00 s/);
  duration.listeners.change();await tick(200);
  assert.match(nodes.get('story-title').textContent,/But add another arm/,'A zero-duration opening moves directly to the next caption');
  assert.equal(nodes.get('pause-label').textContent,'Play');
  nodes.get('timeline-play').listeners.click();await tick(300);await tick(400);
  nodes.get('timeline-play').listeners.click();assert.equal(nodes.get('pause-label').textContent,'Play');
  nodes.get('timeline-replay').listeners.click();await tick(500);
  assert.match(nodes.get('timeline-clock').textContent,/0.00/);
  nodes.get('single-toggle').listeners.click();await tick(600);
  assert.match(nodes.get('view-status').textContent,/t = /);
});


test('timeline replay starts paused for reduced-motion users',async()=>{
  const {nodes,tick}=await boot(true,false,{reducedMotion:true});
  await tick(100);nodes.get('edit-story').listeners.click();nodes.get('timeline-replay').listeners.click();await tick(200);
  assert.equal(nodes.get('pause-label').textContent,'Play');
  assert.match(nodes.get('timeline-clock').textContent,/0.00 \/ 120.00/);
});


test('story heading and text fields edit previews, import atomically, and reset',async()=>{
  const {nodes,tick}=await boot(true);
  await tick(100);nodes.get('edit-story').listeners.click();
  let row=nodes.get('timeline-points').children[0];
  const heading=row.children[3].children[0],text=row.children[4].children[0];
  heading.value='Our opening';heading.listeners.input();heading.listeners.change();await tick(200);
  text.value='First line.\n<Literal text>';text.listeners.input();await tick(300);
  assert.equal(nodes.get('story-title').textContent,'Our opening');
  assert.equal(nodes.get('story-caption').textContent,'First line.\n<Literal text>');
  assert.equal(nodes.get('pause-label').textContent,'Play');
  // Import a v3 story through the real file handler; invalid text leaves the current story intact.
  const {productionPoints}=await import('../src/story/production-timeline.js');
  const data={version:3,points:productionPoints.map(p=>({id:p.id,duration:p.duration,heading:p.heading,caption:p.caption}))};
  data.points[0].heading='Imported opening';
  await nodes.get('timeline-import').listeners.change({target:{files:[{size:100,text:async()=>JSON.stringify(data)}],value:'story.json'}});await tick(400);
  assert.equal(nodes.get('story-title').textContent,'Imported opening');
  /** @type {any} */(data.points[0]).heading=42;
  await nodes.get('timeline-import').listeners.change({target:{files:[{size:100,text:async()=>JSON.stringify(data)}],value:'bad.json'}});await tick(500);
  assert.equal(nodes.get('story-title').textContent,'Imported opening');
  assert.match(nodes.get('timeline-message').textContent,/heading/);
  nodes.get('timeline-defaults').listeners.click();await tick(600);
  assert.equal(nodes.get('story-title').textContent,'Pendulums are predictable');
});


test('number shortcuts select palettes, protect inputs and restore palette 4 defaults',async()=>{
  const app=await boot();
  const selector=app.nodes.get('colour-palette');
  assert.equal(selector.value,'3');
  for(let number=1;number<=7;number++) {
    app.key({key:String(number),target:{closest:()=>null},preventDefault(){}});
    assert.equal(selector.value,String(number-1));
  }
  app.key({key:'2',target:{closest:()=>({})},preventDefault(){assert.fail('Input shortcut intercepted');}});
  assert.equal(selector.value,'6');
  selector.value='3';selector.listeners.change();
  app.nodes.get('defaults').listeners.click();
  assert.equal(selector.value,'3');
});


test('Fixed Map renders a 2x2 preview before a pan is released',async()=>{
  const {nodes,calls,tick}=await boot(true,true);
  await tick(100);nodes.get('fixed-map-toggle').listeners.click();
  for(let i=0;i<30;i++)await tick(116+i*16);
  const surface=nodes.get('view');
  const event={type:'pointerdown',pointerId:1,button:0,clientX:200,clientY:200,preventDefault(){},stopPropagation(){}};
  surface.listeners.pointerdown(event);
  surface.listeners.pointermove({...event,type:'pointermove',clientX:400});
  const before=calls.filter(call=>call.kind==='inplace').length;
  await tick(700);
  assert.deepEqual(calls.filter(call=>call.kind==='inplace').slice(before).map(call=>call.count),[1000],
    'A held pan submits one 1000-step coarse frame');
  assert.match(nodes.get('render-label').textContent,/Panning/);
  surface.listeners.pointerup({...event,type:'pointerup',clientX:400});
  await tick(716);await tick(732);
  assert.doesNotMatch(nodes.get('render-label').textContent,/Panning/,'Release resumes 1x1 refinement');
});


test('Fixed Map starts at 2x2 then refines to 1x1 using bounded integration batches',async()=>{
  const {nodes,calls,tick}=await boot(true,true);await tick(100);
  const start=calls.length;
  nodes.get('fixed-map-toggle').listeners.click();await tick(116);
  const preview=calls.slice(start).find(call=>call.kind==='grid');
  assert.equal(preview.state.length,500*400*4);
  assert.match(nodes.get('render-label').textContent,/Refining/);
  for(let i=0;i<20;i++)await tick(132+i*16);
  const work=calls.slice(start);
  assert.ok(work.filter(call=>call.kind==='inplace').every(call=>call.count<=256));
  const refinements=work.filter(call=>call.kind==='grid').slice(1);
  assert.equal(refinements.reduce((sum,call)=>sum+call.state.length/4,0),1000*800);
  assert.match(nodes.get('render-label').textContent,/Complete.*render \d+ ms/);
});
