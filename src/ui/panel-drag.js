/** Move a floating panel by its header, with pointer capture and viewport bounds.
 * @param {HTMLElement} panel @param {HTMLElement} handle
 * @param {()=>{width:number,height:number}} viewport */
export function setupPanelDrag(panel,handle,viewport) {
  let drag=null,moved=false,placed=false;
  handle.classList.add('panel-drag-handle');handle.tabIndex=0;
  handle.setAttribute('aria-description','Drag to move this panel, or use arrow keys while this header is focused.');
  function place(left,top) {
    const bounds=viewport(),rect=panel.getBoundingClientRect();
    const width=Math.min(rect.width,Math.max(1,bounds.width-16));
    panel.style.position='fixed';panel.style.margin='0';panel.style.width=`${width}px`;
    panel.style.right='auto';panel.style.bottom='auto';
    panel.style.left=`${Math.max(8,Math.min(left,bounds.width-width-8))}px`;
    panel.style.top=`${Math.max(8,Math.min(top,bounds.height-Math.min(rect.height,bounds.height-16)-8))}px`;
    placed=true;
  }
  handle.addEventListener('pointerdown',event=>{
    const target=/** @type {Element} */(event.target);
    if(event.button!==0||target?.closest('button,input,select,textarea,a'))return;
    event.stopPropagation();
    const rect=panel.getBoundingClientRect();
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,left:rect.left,top:rect.top};moved=false;
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove',event=>{
    if(!drag||drag.id!==event.pointerId)return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    if(!moved&&Math.hypot(dx,dy)<4)return;
    moved=true;event.preventDefault();event.stopPropagation();
    place(drag.left+dx,drag.top+dy);handle.classList.add('is-dragging');
  });
  function finish(event) {
    if(!drag||drag.id!==event.pointerId)return;
    drag=null;handle.classList.remove('is-dragging');
    if(handle.hasPointerCapture(event.pointerId))handle.releasePointerCapture(event.pointerId);
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])handle.addEventListener(type,finish);
  handle.addEventListener('click',event=>{
    if(moved){event.preventDefault();event.stopPropagation();moved=false;}
  },true);
  handle.addEventListener('keydown',event=>{
    if(event.target!==handle||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    const rect=panel.getBoundingClientRect(),step=event.shiftKey?1:10;
    place(rect.left+(event.key==='ArrowRight'?step:event.key==='ArrowLeft'?-step:0),rect.top+(event.key==='ArrowDown'?step:event.key==='ArrowUp'?-step:0));
  });
  function resize() {
    if(placed&&!panel.classList.contains('hidden')){const rect=panel.getBoundingClientRect();place(rect.left,rect.top);}
  }
  globalThis.addEventListener?.('resize',resize);
  return ()=>globalThis.removeEventListener?.('resize',resize);
}
