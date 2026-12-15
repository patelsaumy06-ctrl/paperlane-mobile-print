// SPDX-License-Identifier: GPL-2.0-only
import {MAX_JOB_BYTES,MAX_SHEETS} from './document-core.mjs';
import {join} from './ipp-codec.mjs';

// Isolate each page so cancellation also stops synchronous native rasterization.
export async function prepareInkjetPage(canvas,language,color,signal,quality='photo',paper){
  signal?.throwIfAborted();
  const {width,height}=canvas;
  const pixels=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,width,height).data;
  const worker=new Worker(new URL('./inkjet-worker.mjs',import.meta.url),{type:'module'});
  let stop,timer;
  try{
    return await new Promise((resolve,reject)=>{
      stop=()=>reject(new DOMException('Stopped','AbortError'));
      signal?.addEventListener('abort',stop,{once:true});
      timer=setTimeout(()=>reject(Error('Page conversion timed out. Try a smaller document.')),120000);
      worker.onerror=()=>reject(Error('The printer driver could not run. Reload the site in Android Chrome.'));
      worker.onmessage=({data})=>{
        if(data.error || !data.bytes?.length)reject(Error(data.error || 'Empty printer output.'));
        else resolve({language,bytes:data.bytes});
      };
      worker.postMessage({language,color,quality,paper,pixels,width,height},[pixels.buffer]);
    });
  }finally{
    clearTimeout(timer);
    if(stop)signal?.removeEventListener('abort',stop);
    worker.terminate();
  }
}

export function buildInkjetJob(parts,copies,language){
  if(!Number.isInteger(copies)||copies<1||copies>3||!parts.length||parts.length*copies>MAX_SHEETS)
    throw Error('Invalid sheet count.');
  if(parts.some(p=>p.language!==language || !(p.bytes instanceof Uint8Array) || !p.bytes.length))
    throw Error('Inkjet printer changed. Review the job again.');
  if(parts.reduce((total,p)=>total+p.bytes.length,0)*copies>MAX_JOB_BYTES)
    throw Error('Job exceeds 32 MB. Choose fewer pages or copies.');
  if(parts.length*copies===1)return parts[0].bytes;
  return join(Array.from({length:copies},()=>parts.map(p=>p.bytes)).flat());
}
