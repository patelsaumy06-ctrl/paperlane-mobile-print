// SPDX-License-Identifier: GPL-2.0-only
export function thumbnailGrid(grid,{select,move}){
 const images=new WeakMap();
 let tiles=[],drag,frame,selected;
 async function capture(item,doc){
  const canvas=document.createElement('canvas');
  canvas.width=240;
  canvas.height=340;
  try{
   await doc.paint(1,canvas,{});
   images.set(item,canvas);
  }catch{
   // A failed thumbnail must not prevent the full preview or removal.
   canvas.width=canvas.height=1;
  }
 }
 function span(name,text){
  const el=document.createElement('span');
  el.className=name;
  el.textContent=text;
  return el;
 }
 function render(items){
  cancel();
  selected=null;
  tiles=items.map((item,index)=>{
   const button=document.createElement('button');
   button.type='button';
   button.className='file-thumb';
   const count=item.last-item.first+1;
   const kind=item.file.type==='application/pdf'?'PDF · '+count+(count===1?' page':' pages'):item.edits?'Photo · edited':'Photo';
   button.setAttribute('aria-label',(index+1)+'. '+item.file.name+', '+kind);
   const handle=span('thumb-grip','');
   handle.setAttribute('aria-hidden','true');
   const picture=span('thumb-picture','');
   picture.append(images.get(item)||span('thumb-error','No preview'));
   button.append(picture,span('thumb-order',index+1),handle,span('thumb-name',item.file.name),span('thumb-kind',kind));
   button.addEventListener('click',()=>select(item));
   button.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||event.button!==0||button.disabled||drag)return;
    if(event.pointerType!=='mouse'&&event.target!==handle)return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    drag={item,index,button,id:event.pointerId,x:event.clientX,y:event.clientY};
   });
   return {button,item};
  });
  grid.replaceChildren(...tiles.map(t=>t.button));
  grid.scrollTop=0;
 }
 function update(item,locked){
  if(locked)cancel();
  for(const tile of tiles){
   tile.button.disabled=locked;
   tile.button.setAttribute('aria-pressed',String(item===tile.item));
   if(item&&item===tile.item&&selected!==item){
    const top=tile.button.offsetTop;
    if(top<grid.scrollTop)grid.scrollTop=top;
    else if(top+tile.button.offsetHeight>grid.scrollTop+grid.clientHeight)
     grid.scrollTop=top+tile.button.offsetHeight-grid.clientHeight;
   }
  }
  selected=item;
 }
 function point(){
  const {x,y,ghost}=drag;
  ghost.style.transform='translate('+(x-45)+'px,'+(y-65)+'px)';
  const hit=document.elementFromPoint(x,y)?.closest('.file-thumb');
  drag.target=tiles.findIndex(t=>t.button===hit);
  for(const [i,t] of tiles.entries())t.button.classList.toggle('drop-target',i===drag.target);
 }
 function scroll(){
  const box=grid.getBoundingClientRect();
  const {x,y}=drag;
  if(x>=box.left&&x<=box.right&&y>=box.top-30&&y<=box.bottom+30){
   const edge=Math.min(42,box.height/4);
   const delta=y<box.top+edge?-6:y>box.bottom-edge?6:0;
   if(delta){grid.scrollTop+=delta;point();}
  }
  frame=requestAnimationFrame(scroll);
 }
 function cancel(){
  if(!drag)return;
  const {button,id,ghost}=drag;
  drag=null;
  if(button.hasPointerCapture(id))button.releasePointerCapture(id);
  if(ghost){
   cancelAnimationFrame(frame);
   ghost.remove();
   button.classList.remove('moving');
   for(const t of tiles)t.button.classList.remove('drop-target');
  }
 }
 grid.addEventListener('pointermove',event=>{
  if(!drag||event.pointerId!==drag.id)return;
  if(!drag.ghost){
   if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<5)return;
   const ghost=drag.ghost=document.createElement('canvas');
   ghost.className='thumb-ghost';
   ghost.width=180;ghost.height=255;
   const image=images.get(drag.item);
   if(image)ghost.getContext('2d').drawImage(image,0,0,180,255);
   document.body.append(ghost);
   drag.button.classList.add('moving');
   frame=requestAnimationFrame(scroll);
  }
  drag.x=event.clientX;drag.y=event.clientY;
  point();
 });
 grid.addEventListener('pointerup',event=>{
  if(!drag||drag.id!==event.pointerId)return;
  if(!drag.ghost){cancel();return;}
  drag.x=event.clientX;drag.y=event.clientY;
  point();
  const {item,index,target}=drag;
  cancel();
  if(target>=0&&target!==index)move(item,target);
 });
 for(const name of ['lostpointercapture','pointercancel'])
  grid.addEventListener(name,e=>{if(drag?.id===e.pointerId)cancel();});
 window.addEventListener('blur',cancel);
 return {capture,render,update};
}
