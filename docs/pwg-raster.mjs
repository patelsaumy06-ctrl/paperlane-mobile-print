// PWG 5102.4, network byte order, chunky 8-bit sRGB or sGray.
import {a4} from './media.mjs';
import {join} from './ipp-codec.mjs';
import {MAX_JOB_BYTES} from './document-core.mjs';

export function rasterHeader(width,height,dpi,sheets,channels=3,paper=a4,apple=false){
  if(apple){
    const header=new Uint8Array(32),view=new DataView(header.buffer);
    header.set([channels*8,channels===3?1:0,1]);
    view.setUint32(12,width);view.setUint32(16,height);view.setUint32(20,dpi);
    return header;
  }
  const header=new Uint8Array(1796), view=new DataView(header.buffer);
  const set=(offset,value)=>view.setUint32(offset,value);
  header.set(new TextEncoder().encode('PwgRaster'));
  set(276,dpi);set(280,dpi);set(340,1);set(352,paper.width*72/25.4);set(356,paper.height*72/25.4);
  set(372,width);set(376,height);set(384,8);set(388,8*channels);set(392,width*channels);
  set(400,channels===1?18:19);set(420,channels);set(452,sheets);set(456,1);set(460,1);
  set(472,width);set(476,height);
  header.set(new TextEncoder().encode(paper.key),1732);
  return header;
}
// PackBits counts apply to full pixels, not individual channels.
export function packRgbLine(rgb,repeat,channels=3){
  const width=rgb.length/channels, out=new Uint8Array(1+width*4);
  out[0]=repeat-1;
  let dst=1,x=0;
  const equal=(a,b)=>channels===1?rgb[a]===rgb[b]:rgb[3*a]===rgb[3*b] && rgb[3*a+1]===rgb[3*b+1] && rgb[3*a+2]===rgb[3*b+2];
  while(x<width){
    let run=1;
    while(x+run<width && run<128 && equal(x,x+run))run++;
    if(run>1){
      out[dst++]=run-1;out.set(rgb.subarray(x*channels,(x+1)*channels),dst);dst+=channels;x+=run;
    }else{
      const start=x++;
      while(x<width && x-start<128 && !(x+1<width && equal(x,x+1)))x++;
      const count=x-start;
      out[dst++]=count===1?0:257-count;
      out.set(rgb.subarray(channels*start,channels*x),dst);dst+=channels*count;
    }
  }
  return out.slice(0,dst);
}
export async function rasterPage(canvas,dpi,color,sheets,signal,grayRaster=false,paper=a4,apple=false){
  const channels=!color&&grayRaster?1:3;
  const width=Math.floor(paper.width*dpi/25.4),height=Math.floor(paper.height*dpi/25.4);
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const chunks=[rasterHeader(width,height,dpi,sheets,channels,paper,apple)];
  let size=1796;
  for(let start=0;start<canvas.height;start+=32){
    signal?.throwIfAborted();
    const rows=Math.min(32,canvas.height-start);
    const data=ctx.getImageData(0,start,canvas.width,rows).data;
    for(let y=0;y<rows;y++){
      let repeats=Math.ceil((start+y+1)*height/canvas.height)-Math.ceil((start+y)*height/canvas.height);
      if(!repeats)continue;
      const rgb=new Uint8Array(width*channels);
      for(let x=0;x<width;x++){
        const i=4*(y*canvas.width+Math.floor(x*canvas.width/width)),d=channels*x;
        if(color){rgb[d]=data[i];rgb[d+1]=data[i+1];rgb[d+2]=data[i+2];}
        else {
          rgb[d]=Math.round(.2126*data[i]+.7152*data[i+1]+.0722*data[i+2]);
          if(channels===3)rgb[d+1]=rgb[d+2]=rgb[d];
        }
      }
      while(repeats>0){
        const count=Math.min(256,repeats), line=packRgbLine(rgb,count,channels);
        size+=line.length;if(size>MAX_JOB_BYTES)throw Error('Raster exceeds 32 MB. Choose fewer pages.');
        chunks.push(line);repeats-=count;
      }
    }
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  return join(chunks);
}
