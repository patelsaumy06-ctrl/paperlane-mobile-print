// SPDX-License-Identifier: GPL-2.0-only


self.onmessage=async ({data:{pixels,width,height,language,color,quality,paper}})=>{
  try{
    if(!color||language==='escpr-mono')for(let i=0;i<pixels.length;i+=4){
      const gray=Math.round(.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2]);
      pixels[i]=pixels[i+1]=pixels[i+2]=gray;
    }
    let bytes;
    if(language==='lj1020'){
      const [{encodeLjPage,width:w,height:h},{monochrome},response]=await Promise.all([
        import('./lj1020.mjs'),import('./raster-engines.mjs'),fetch(new URL('./lj1020.wasm',import.meta.url))
      ]);
      if(!response.ok)throw Error('LaserJet 1020 driver unavailable. Reopen Paperlane online.');
      const module=await WebAssembly.compile(await response.arrayBuffer());
      bytes=encodeLjPage(module,monochrome(pixels,width,height,w,h,quality));
    }
    else if(language==='pcl3gui'||language==='pcl3gui600')bytes=(await import('./deskjet.mjs')).deskjetPage(pixels,width,height,language==='pcl3gui600');
    else if(language==='escpr'||language==='escpr-mono')bytes=(await import('./escpr.mjs')).escprPage(pixels,width,height,new Date(),language==='escpr-mono');
    else if(!/^(bjc-|escp2(?:-|$))/.test(language)){
      const {encodeRaster}=await import('./raster-engines.mjs');
      bytes=encodeRaster(language,pixels,width,height,quality,paper);
    }
    else{
      const response=await fetch(new URL('./inkjet.wasm',import.meta.url),{cache:'force-cache'});
      if(!response.ok)throw Error('The inkjet driver could not load. Reconnect to the internet and refresh.');
      const module=await WebAssembly.compile(await response.arrayBuffer());
      bytes=(await import('./gutenprint.mjs')).renderGutenprint(module,language,pixels,width,height);
    }
    self.postMessage({bytes},[bytes.buffer]);
  }catch(e){self.postMessage({error:e.message || 'Inkjet conversion failed.'});}
};
