// SPDX-License-Identifier: GPL-2.0-only
import {drawPhoto,defaults,dragCrop} from './photo.mjs';

export function editPhoto(item,image,slot,rotation,cover){
 const $=id=>document.getElementById(id);
 const modal=$('photo-editor'),box=$('crop-box'),canvas=$('edit-view'),frame=$('edit-frame');
 let draft=structuredClone(item.edits||defaults()),cropping=false,drag,result=null;
 function showBox(){
  const [l,t,r,b]=draft.crop;
  Object.assign(box.style,{left:l*100+'%',top:t*100+'%',width:(r-l)*100+'%',height:(b-t)*100+'%'});
 }
 function fit(){
  const stage=$('edit-stage');
  const factor=Math.min((stage.clientWidth-32)/canvas.width,(stage.clientHeight-32)/canvas.height);
  frame.style.width=Math.max(1,canvas.width*factor)+'px';
  frame.style.height=Math.max(1,canvas.height*factor)+'px';
 }
 function draw(){
  const w=cropping?image.width:slot.w,h=cropping?image.height:slot.h;
  const scale=800/Math.max(w,h);
  canvas.width=Math.max(1,Math.round(w*scale));
  canvas.height=Math.max(1,Math.round(h*scale));
  if(cropping)canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
  else drawPhoto(image,canvas,{rotation,cover,edits:draft});
  fit();showBox();
  box.hidden=!cropping;
  $('crop-toggle').setAttribute('aria-pressed',String(cropping));
  $('crop-toggle').textContent=cropping?'Done cropping':'Crop';
  for(const name of ['turn-left','turn-right','edit-adjust'])$(name).hidden=cropping;
  $('photo-scale').value=draft.scale;
  $('photo-brightness').value=draft.brightness;
  $('size-label').textContent=draft.scale+'%';
  $('light-label').textContent=draft.brightness+'%';
  $('edit-tip').textContent=cropping?'Drag corners on the original photo. Drag inside the box to move it.':
   draft.scale>100?'Zoomed in. Parts outside the frame will be cropped.':
   cover?'Passport frame. Check the crop and printed dimensions.':'Size is relative to this print area. Your original stays unchanged.';
 }
 function point(event){
  if(!drag||drag.id!==event.pointerId)return;
  draft.crop=dragCrop(drag.crop,drag.grip,(event.clientX-drag.x)/frame.clientWidth,(event.clientY-drag.y)/frame.clientHeight);
  showBox();
 }
 box.onpointerdown=event=>{
  if(!event.isPrimary||event.button!==0)return;
  event.preventDefault();
  drag={id:event.pointerId,grip:event.target.dataset.grip,crop:draft.crop,x:event.clientX,y:event.clientY};
  box.setPointerCapture(event.pointerId);
 };
 box.onpointermove=point;
 box.onpointerup=e=>{point(e);drag=null;};
 box.onlostpointercapture=()=>{drag=null;};
 box.onkeydown=e=>{
  const delta={ArrowLeft:[-.01,0],ArrowRight:[.01,0],ArrowUp:[0,-.01],ArrowDown:[0,.01]}[e.key];
  if(delta){e.preventDefault();draft.crop=dragCrop(draft.crop,e.target.dataset.grip,...delta);showBox();}
 };
 $('edit-name').textContent=item.file.name;
 $('crop-toggle').onclick=()=>{cropping=!cropping;draw();};
 $('turn-left').onclick=()=>{draft.rotation=(draft.rotation+270)%360;draw();};
 $('turn-right').onclick=()=>{draft.rotation=(draft.rotation+90)%360;draw();};
 $('photo-scale').oninput=e=>{draft.scale=Number(e.target.value);draw();};
 $('photo-brightness').oninput=e=>{draft.brightness=Number(e.target.value);draw();};
 $('edit-reset').onclick=()=>{draft=defaults();cropping=false;draw();};
 $('edit-cancel').onclick=()=>modal.close();
 $('edit-save').onclick=()=>{result=draft;modal.close();};
 modal.showModal();
 modal.scrollTop=0;
 draw();
 window.addEventListener('resize',fit);
 return new Promise(resolve=>{
  modal.addEventListener('close',()=>{
   window.removeEventListener('resize',fit);
   box.onpointerdown=box.onpointermove=box.onpointerup=box.onlostpointercapture=box.onkeydown=null;
   for(const control of modal.querySelectorAll('input,button'))control.onclick=control.oninput=null;
   image.width=image.height=canvas.width=canvas.height=1;
   $('edit-name').textContent='';
   resolve(result);
  },{once:true});
 });
}
