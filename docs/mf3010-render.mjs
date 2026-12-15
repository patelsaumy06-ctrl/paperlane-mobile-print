// SPDX-License-Identifier: GPL-2.0-only
import {paintSheet} from './layout.mjs?v=21';
import {MAX_JOB_BYTES} from './document-core.mjs';
import {buildMf3010Job,width,height,bandRows} from './mf3010.mjs';

async function convert(worker,strip,signal){
  signal.throwIfAborted();
  let stop,timer;
  try {
    return await new Promise((resolve,reject)=>{
      stop=()=>reject(new DOMException('Stopped','AbortError'));
      timer=setTimeout(()=>reject(Error('MF3010 conversion timed out. Try 300 dpi or fewer pages.')),120000);
      signal.addEventListener('abort',stop,{once:true});
      worker.onerror=()=>reject(Error('Cannot load the MF3010 driver. Reopen online in Android Chrome.'));
      worker.onmessage=({data})=>data.error ? reject(Error(data.error)) : resolve(data.bands);
      worker.postMessage(strip,[strip.pixels.buffer]);
    });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort',stop);
    worker.onmessage=worker.onerror=null;
  }
}

export async function renderMf3010(source,plan,{rotation,quality,dpi,signal,progress}){
  signal.throwIfAborted();
  const worker=new Worker(new URL('./mf3010-worker.mjs',import.meta.url),{type:'module'});
  const canvas=document.createElement('canvas');
  const pages=[];
  let total=0;
  try {
    // Limit a strip to 15 MiB of RGBA. Await the worker before painting
    // the next one so slow phones cannot queue a full page of pixel buffers.
    const scale=dpi===300 ? 2 : 1;
    canvas.width=width/scale;
    const sheetHeight=height*3/(2*scale);
    const step=bandRows*(dpi===300?6:2);
    for(const slots of plan.layouts){
      const bands=[];
      for(let top=0;top<height;top+=step){
        signal.throwIfAborted();
        progress?.(pages.length,top/height);
        const rows=Math.min(step,height-top);
        canvas.height=rows*3/(2*scale);
        const stripTop=top*3/(2*scale);
        if(source)await paintSheet(source,slots,canvas,{rotation,signal,kind:plan.kind,sheetHeight,stripTop});
        else drawTest(canvas,sheetHeight,stripTop);
        const pixels=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,canvas.width,canvas.height).data;
        const data=await convert(worker,{pixels,dpi,top,rows,quality},signal);
        for(const band of data){
          total+=band.length;
          if(total*plan.copies>MAX_JOB_BYTES)throw Error('MF3010 job exceeds 32 MB. Choose fewer pages or copies.');
          bands.push(band);
        }
      }
      pages.push(bands);
    }
    signal.throwIfAborted();
    return buildMf3010Job(pages,plan.copies);
  } finally {
    worker.terminate();
    canvas.width=canvas.height=1;
  }
}

function drawTest(canvas,sheetHeight,stripTop){
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='white';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.setTransform(canvas.width/210,0,0,sheetHeight/297,0,-stripTop);
  ctx.fillStyle='black';
  ctx.font='6px sans-serif';
  ctx.fillText('Paperlane   Canon MF3010   A4',15,24);
  ctx.font='4px sans-serif';
  ctx.fillText('Check the 20 mm square and six lines.',15,34);
  ctx.fillRect(15,42,20,20);
  for(let i=0;i<6;i++)ctx.fillRect(45,42+i*4,125,0.25+i*0.1);
  ctx.fillText('End of page',15,280);
}
