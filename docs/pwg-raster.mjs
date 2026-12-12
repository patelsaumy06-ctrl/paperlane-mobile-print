// PWG 5102.4, network byte order, chunky 8-bit sRGB.
import {join} from './ipp-codec.mjs';
import {MAX_JOB_BYTES} from './document-core.mjs';

export function rasterHeader(width,height,dpi,sheets){
  const header=new Uint8Array(1796), view=new DataView(header.buffer);
  const set=(offset,value)=>view.setUint32(offset,value);
  header.set(new TextEncoder().encode('PwgRaster'));
  set(276,dpi);set(280,dpi);set(340,1);set(352,595);set(356,841);
  set(372,width);set(376,height);set(384,8);set(388,24);set(392,width*3);
  set(400,19);set(420,3);set(452,sheets);set(456,1);set(460,1);
  set(472,width);set(476,height);
  header.set(new TextEncoder().encode('iso_a4_210x297mm'),1732);
  return header;
}
// PackBits counts apply to full RGB pixels, not individual channels.
export function packRgbLine(rgb,repeat){
  const width=rgb.length/3, out=new Uint8Array(1+width*4);
  out[0]=repeat-1;
  let dst=1,x=0;
  const equal=(a,b)=>rgb[3*a]===rgb[3*b] && rgb[3*a+1]===rgb[3*b+1] && rgb[3*a+2]===rgb[3*b+2];
  while(x<width){
    let run=1;
    while(x+run<width && run<128 && equal(x,x+run))run++;
    if(run>1){
      out[dst++]=run-1;out.set(rgb.subarray(x*3,x*3+3),dst);dst+=3;x+=run;
    }else{
      const start=x++;
      while(x<width && x-start<128 && !(x+1<width && equal(x,x+1)))x++;
      const count=x-start;
      out[dst++]=count===1?0:257-count;
      out.set(rgb.subarray(3*start,3*x),dst);dst+=3*count;
    }
  }
  return out.slice(0,dst);
}
export async function rasterPage(canvas,dpi,color,sheets,signal){
  const width=Math.floor(210*dpi/25.4),height=Math.floor(297*dpi/25.4);
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const chunks=[rasterHeader(width,height,dpi,sheets)];
  let size=1796;
  for(let start=0;start<canvas.height;start+=32){
    signal?.throwIfAborted();
    const rows=Math.min(32,canvas.height-start);
    const data=ctx.getImageData(0,start,canvas.width,rows).data;
    for(let y=0;y<rows;y++){
      let repeats=Math.ceil((start+y+1)*height/canvas.height)-Math.ceil((start+y)*height/canvas.height);
      if(!repeats)continue;
      const rgb=new Uint8Array(width*3);
      for(let x=0;x<width;x++){
        const i=4*(y*canvas.width+Math.floor(x*canvas.width/width)),d=3*x;
        if(color){rgb[d]=data[i];rgb[d+1]=data[i+1];rgb[d+2]=data[i+2];}
        else rgb[d]=rgb[d+1]=rgb[d+2]=Math.round(.2126*data[i]+.7152*data[i+1]+.0722*data[i+2]);
      }
      while(repeats>0){
        const count=Math.min(256,repeats), line=packRgbLine(rgb,count);
        size+=line.length;if(size>MAX_JOB_BYTES)throw Error('Raster exceeds 32 MB. Choose fewer pages.');
        chunks.push(line);repeats-=count;
      }
    }
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  return join(chunks);
}
