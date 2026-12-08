// SPDX-License-Identifier: GPL-2.0-only
export const MAX_SHEETS=20, MAX_JOB_BYTES=32*1024*1024;
export function parsePages(value,count){
 if(!Number.isInteger(count)||count<1)throw Error('The document has no printable pages.');
 const input=value.trim().toLowerCase();
 if(!input||input==='all'){if(count>MAX_SHEETS)throw Error('Choose a range of up to 20 pages.');return Array.from({length:count},(_,i)=>i+1);}
 const result=new Set();
 for(const piece of input.split(',')){
  const match=piece.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
  if(!match)throw Error('Use page numbers such as 1-3, 5.');
  const first=Number(match[1]),last=Number(match[2]||match[1]);
  if(first<1||last<first||last>count)throw Error('Page range must be between 1 and '+count+'.');
  if(last-first+1>MAX_SHEETS)throw Error('Choose up to 20 pages per job.');
  for(let page=first;page<=last;page++){result.add(page);if(result.size>MAX_SHEETS)throw Error('Choose up to 20 pages per job.');}
 }
 return [...result].sort((a,b)=>a-b);
}
export function jobPlan(range,count,copies){
 const pages=parsePages(range,count),n=Number(copies);
 if(!Number.isInteger(n)||n<1||n>3)throw Error('Choose 1 to 3 copies.');
 if(pages.length*n>MAX_SHEETS)throw Error('Limit each job to 20 sheets including copies.');
 return {pages,copies:n,sheets:pages.length*n};
}
export function assembleJob(parts,copies){
 if(!parts.length||!Number.isInteger(copies)||copies<1||copies>3||parts.length*copies>MAX_SHEETS)throw Error('Invalid print job.');
 if(parts.some(part=>!(part instanceof Uint8Array)||!part.length))throw Error('Invalid page data.');
 const total=parts.reduce((sum,part)=>sum+part.length,0)*copies;
 if(total>MAX_JOB_BYTES)throw Error('This print job is too large. Choose fewer pages or use Text mode.');
 const bytes=new Uint8Array(total);let offset=0;
 for(let copy=0;copy<copies;copy++)for(const part of parts){bytes.set(part,offset);offset+=part.length;}
 return bytes;
}
export function fitRect(sourceWidth,sourceHeight,width,height,margin=0){
 if(![sourceWidth,sourceHeight,width,height].every(v=>Number.isFinite(v)&&v>0)||margin<0||2*margin>=Math.min(width,height))throw Error('Invalid page dimensions.');
 const scale=Math.min((width-2*margin)/sourceWidth,(height-2*margin)/sourceHeight);
 return {scale,width:sourceWidth*scale,height:sourceHeight*scale,x:(width-sourceWidth*scale)/2,y:(height-sourceHeight*scale)/2};
}
const BAYER=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
export function blackPixel(r,g,b,a,x,y,quality){
 const alpha=a/255,grey=(r*0.2126+g*0.7152+b*0.0722)*alpha+255*(1-alpha);
 return grey<(quality==='photo'?(BAYER[(y&3)*4+(x&3)]+0.5)*16:170);
}
// Convert 300dpi rows into a 600dpi 1-bit raster without a 600dpi RGBA canvas.
export function packRows(rgba,width,startRow,rows,target,stride,quality='text'){
 if(width*2!==stride*8||rgba.length!==width*rows*4||target.length<(startRow+rows)*2*stride)throw Error('Invalid raster buffer.');
 for(let y=0;y<rows;y++){
  const offset=(startRow+y)*2*stride;
  for(let x=0;x<width;x++){const i=(y*width+x)*4;
   if(blackPixel(rgba[i],rgba[i+1],rgba[i+2],rgba[i+3],x,startRow+y,quality)){
    const mask=0xc0>>((x*2)&7),index=offset+((x*2)>>3);
    target[index]|=mask;target[index+stride]|=mask;
   }
  }
 }
}
