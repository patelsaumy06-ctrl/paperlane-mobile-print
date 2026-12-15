// SPDX-License-Identifier: GPL-2.0-only
import {a4} from './media.mjs';
import {parsePages,MAX_SHEETS} from './document-core.mjs?v=5';

const grids={'1':[1,1],'2':[1,2],'4':[2,2],'6':[2,3],'9':[3,3]};
const sizes={'35x45':[35,45],'51x51':[51,51],'25x35':[25,35]};
export function layoutPlan(source,range,copies,options){
 const {kind,margins,size,repeat}=options;
 const [top,right,bottom,left]=margins;
 if(margins.length!==4||margins.some(v=>!Number.isFinite(v)||v<5||v>60))
  throw Error('Set each margin between 5 and 60 mm.');
 if(range==='none')throw Error('Select pages to print.');
 const pages=parsePages(range,source.count);
 if(!Number.isInteger(copies)||copies<1||copies>3)throw Error('Choose 1 to 3 copies.');
 const paper=options.paper||a4;
 const width=paper.width-left-right,height=paper.height-top-bottom;
 if(!(width>0&&height>0))throw Error('Reduce margins to fit this layout.');
 let cols,rows,w,h,x=left,y=top,gap=3,label,sequence=pages;
 if(kind==='passport'){
  if(!sizes[size]||!Number.isInteger(repeat)||repeat<1||repeat>20)throw Error('Choose 1 to 20 prints per photo.');
  if(pages.some(n=>source.at(n).file.type==='application/pdf'))throw Error('Select only photo pages for passport prints.');
  [w,h]=sizes[size];
  cols=Math.floor((width+gap)/(w+gap));rows=Math.floor((height+gap)/(h+gap));
  x+=(width-cols*w-(cols-1)*gap)/2;
  sequence=pages.flatMap(page=>Array(repeat).fill(page));
  label='Passport · '+w+' × '+h+' mm · '+repeat+' per photo';
 }else if(kind==='id'){
  if(pages.length%2)throw Error('Select a front and back for each card. Use two pages per pair.');
  cols=1;rows=2;w=85.6;h=54;gap=10;
  x+=(width-w)/2;
  label='ID front and back · 85.6 × 54 mm';
 }else{
  if(!grids[kind])throw Error('Choose a layout.');
  [cols,rows]=grids[kind];
  w=(width-gap*(cols-1))/cols;h=(height-gap*(rows-1))/rows;
  label=kind==='1'?'Full page':kind+' per sheet';
  if(kind!=='1'&&options.fill&&source.count===1&&source.at(1).file.type!=='application/pdf'){
   sequence=Array(cols*rows).fill(1);
   label+=' · repeated photo';
  }
 }
 const capacity=cols*rows;
 if(w<=0||h<=0||!capacity||w>width||rows*h+(rows-1)*gap>height+0.001)throw Error('Reduce margins to fit this layout.');
 const sheets=Math.ceil(sequence.length/capacity)*copies;
 if(sheets>MAX_SHEETS)throw Error('Limit each job to 20 sheets including copies.');
 const layouts=[];
 sequence.forEach((page,i)=>{
  const slot=i%capacity;
  if(!slot)layouts.push([]);
  layouts.at(-1).push({page,x:x+(slot%cols)*(w+gap),y:y+Math.floor(slot/cols)*(h+gap),w,h});
 });
 return {pages,copies,layouts,sheets,label,kind,margins};
}

// Positions are in millimetres. The Samsung raster covers the inner printable area.
export async function paintSheet(source,slots,canvas,{rotation,signal,kind,samsung=false,paper=a4,sheetHeight=canvas.height,stripTop=0}){
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
 const sx=samsung?300/25.4:canvas.width/paper.width,sy=samsung?sx:sheetHeight/paper.height;
 const dx=(canvas.width-paper.width*sx)/2,dy=(sheetHeight-paper.height*sy)/2;
 const tile=document.createElement('canvas');
 let last;
 try{
  for(const slot of slots){
   signal?.throwIfAborted();
   const x=Math.round(dx+slot.x*sx),y=Math.round(dy+slot.y*sy)-stripTop;
   const fullHeight=Math.round(slot.h*sy),offsetY=sheetHeight===canvas.height?0:Math.max(0,-y);
   const visible=sheetHeight===canvas.height?fullHeight:Math.min(fullHeight,canvas.height-y)-offsetY;
   if(visible<=0)continue;
   const key=[slot.page,offsetY,visible].join('/');
   if(last!==key){
    tile.width=Math.round(slot.w*sx);tile.height=visible;
    await source.paint(slot.page,tile,{rotation,signal,cover:kind==='passport',fullHeight,offsetY});
    signal?.throwIfAborted();
    last=key;
   }
   ctx.drawImage(tile,x,y+offsetY);
   if(kind==='passport'||kind==='id'){
    ctx.strokeStyle='#b5b5b5';ctx.lineWidth=Math.max(1,sx*0.12);
    ctx.strokeRect(x,y,tile.width,fullHeight);
   }
  }
 }finally{tile.width=tile.height=1;}
}
