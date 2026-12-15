// SPDX-License-Identifier: GPL-2.0-only
// Keep normalized coordinates in the original image so repeated edits never resample it.
export const defaults=()=>({crop:[0,0,1,1],rotation:0,scale:100,brightness:100});
export function drawPhoto(image,canvas,{rotation=0,margin=0,cover=false,edits=defaults(),fullHeight=canvas.height,offsetY=0}={}){
 const [left,top,right,bottom]=edits.crop;
 const w=(right-left)*image.width,h=(bottom-top)*image.height;
 const angle=(rotation+edits.rotation)%360;
 const swap=angle%180!==0;
 const scale=(cover?Math.max:Math.min)((canvas.width-2*margin)/(swap?h:w),
  (fullHeight-2*margin)/(swap?w:h))*edits.scale/100;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.save();
 try{
  ctx.translate(canvas.width/2,fullHeight/2-offsetY);
  ctx.rotate(angle*Math.PI/180);
  if(edits.brightness!==100)ctx.filter='brightness('+edits.brightness+'%)';
  ctx.drawImage(image,left*image.width,top*image.height,w,h,-w*scale/2,-h*scale/2,w*scale,h*scale);
 }finally{ctx.restore();}
}

const clamp=(v,min,max)=>Math.max(min,Math.min(v,max));
export function dragCrop([l,t,r,b],grip,dx,dy){
 if(grip==='move'){
  dx=clamp(dx,-l,1-r);dy=clamp(dy,-t,1-b);
  return [l+dx,t+dy,r+dx,b+dy];
 }
 if(grip.includes('w'))l=clamp(l+dx,0,r-.05);
 if(grip.includes('e'))r=clamp(r+dx,l+.05,1);
 if(grip.includes('n'))t=clamp(t+dy,0,b-.05);
 if(grip.includes('s'))b=clamp(b+dy,t+.05,1);
 return [l,t,r,b];
}
