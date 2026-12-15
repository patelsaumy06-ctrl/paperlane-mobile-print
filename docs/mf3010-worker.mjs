// SPDX-License-Identifier: GPL-2.0-only
import {createEncoder,rasterBands} from './mf3010-raster.mjs';

let encode;
self.onmessage = async ({data:{pixels,dpi,top,rows,quality}}) => {
  try {
    if(!encode){
      const response=await fetch(new URL('./mf3010.wasm',import.meta.url));
      if(!response.ok) throw Error('MF3010 driver unavailable. Reopen online and wait for Ready offline.');
      encode=createEncoder(await WebAssembly.compile(await response.arrayBuffer()));
    }
    const bands=rasterBands(pixels,dpi,top,rows,quality,encode);
    self.postMessage({bands},bands.map(b=>b.buffer));
  } catch (error) {
    self.postMessage({error:'MF3010 encoding failed. '+error.message});
  }
};
