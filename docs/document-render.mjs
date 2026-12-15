import {drawPhoto} from './photo.mjs?v=21';
// Browser-local document rendering. PDF.js retains its Apache-2.0 license.
import {fitRect} from './document-core.mjs?v=5';
let pdfLibrary;
const check=signal=>{if(signal?.aborted)throw new DOMException('Stopped','AbortError');};
export async function openDocument(file){
 if(file.type==='application/pdf'){
  pdfLibrary ||= import('./vendor/pdfjs/pdf.mjs');
  const lib=await pdfLibrary;lib.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.mjs',import.meta.url).href;
  const folder=new URL('./vendor/pdfjs/',import.meta.url).href;
  const loading=lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,stopAtErrors:true,
    cMapUrl:folder+'cmaps/',cMapPacked:true,standardFontDataUrl:folder+'standard_fonts/',wasmUrl:folder+'wasm/',iccUrl:folder+'iccs/'});
  let pdf;try{pdf=await loading.promise;}catch(error){await loading.destroy();if(error.name==='PasswordException')throw Error('This PDF needs a password. Save an unlocked copy and choose it again.');throw Error('This PDF could not be opened. Export it as a new PDF and try again.');}
  return {count:pdf.numPages,async close(){await loading.destroy();},
   async paint(number,canvas,{rotation=0,signal,margin=0,fullHeight=canvas.height,offsetY=0}={}){
    check(signal);const page=await pdf.getPage(number);check(signal);
    const base=page.getViewport({scale:1,rotation:(page.rotate+rotation)%360});
    const box=fitRect(base.width,base.height,canvas.width,fullHeight,margin);
    const context=canvas.getContext('2d',{willReadFrequently:true});
    context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
    const task=page.render({canvas,canvasContext:context,viewport:page.getViewport({scale:box.scale,rotation:(page.rotate+rotation)%360}),
      transform:[1,0,0,1,box.x,box.y-offsetY],background:'rgb(255,255,255)'});
    const cancel=()=>task.cancel();signal?.addEventListener('abort',cancel,{once:true});
    try{await task.promise;check(signal);}finally{signal?.removeEventListener('abort',cancel);page.cleanup();}
   }};
 }
 let bitmap=await createImageBitmap(file);
 if(bitmap.width*bitmap.height>40_000_000){bitmap.close();throw Error('This image is too large. Resize it below 40 megapixels.');}
 return {count:1,async close(){bitmap.close();},
  sample(){
   const canvas=document.createElement('canvas');
   const factor=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));
   canvas.width=Math.max(1,Math.round(bitmap.width*factor));
   canvas.height=Math.max(1,Math.round(bitmap.height*factor));
   canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
   return canvas;
  },
  async paint(number,canvas,options={}){
   check(options.signal);
   drawPhoto(bitmap,canvas,options);
  }
 };
}
