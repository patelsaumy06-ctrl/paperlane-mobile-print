// SPDX-License-Identifier: GPL-2.0-only
import {deskjetPage} from './deskjet.mjs';
import {escprPage} from './escpr.mjs';
import {renderGutenprint} from './gutenprint.mjs';

self.onmessage=async ({data:{pixels,width,height,language,color}})=>{
  try{
    if(!color)for(let i=0;i<pixels.length;i+=4){
      const gray=Math.round(.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2]);
      pixels[i]=pixels[i+1]=pixels[i+2]=gray;
    }
    let bytes;
    if(language==='pcl3gui')bytes=deskjetPage(pixels,width,height);
    else if(language==='escpr')bytes=escprPage(pixels,width,height);
    else{
      const response=await fetch(new URL('./inkjet.wasm',import.meta.url),{cache:'force-cache'});
      if(!response.ok)throw Error('The inkjet driver could not load. Reconnect to the internet and refresh.');
      const module=await WebAssembly.compile(await response.arrayBuffer());
      bytes=renderGutenprint(module,language,pixels,width,height);
    }
    self.postMessage({bytes},[bytes.buffer]);
  }catch(e){self.postMessage({error:e.message || 'Inkjet conversion failed.'});}
};
