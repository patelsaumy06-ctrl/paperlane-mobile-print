// SPDX-License-Identifier: GPL-2.0-only
import {blackPixel} from './document-core.mjs';
import {width,height,stride,bandRows} from './mf3010.mjs';

export function createEncoder(module) {
  const unavailable = () => 8;
  const api = new WebAssembly.Instance(module,{wasi_snapshot_preview1:{
    fd_close:unavailable,fd_seek:unavailable,fd_write:unavailable
  }}).exports;
  api._initialize();
  return (packed,y) => {
    const rows = Math.min(bandRows,height-y);
    if (!Number.isInteger(y) || y<0 || y>=height || y%bandRows ||
        !(packed instanceof Uint8Array) || packed.length!==rows*stride)
      throw Error('Invalid MF3010 band size or position.');
    new Uint8Array(api.memory.buffer,api.input(),packed.length).set(packed);
    const size = api.encode(rows);
    const bytes = new Uint8Array(api.memory.buffer,api.output(),size);
    if (size<22 || bytes[size-2]!==255 || bytes[size-1]!==2)
      throw Error('MF3010 JBIG compression failed. Try preparing the page again.');
    // Each independent encoder emits a BIH and SDNORM. Canon keeps one
    // full-height BIH, preserves the internal stripe and ends each band SDRST.
    const data = bytes.slice(y ? 20 : 0);
    if (!y) new DataView(data.buffer).setUint32(8,height);
    data[data.length-1]=3;
    return data;
  };
}

// Exactly 3 source rows per 4 (300 dpi) or 2 (600 dpi) output rows.
// The final byte of each 621-byte row is white padding.
export function rasterBands(pixels,dpi,top,rows,quality,encode) {
  const scale = dpi===300 ? 2 : 1;
  const srcWidth = width/scale;
  const srcRows = rows*3/(2*scale);
  if (![300,600].includes(dpi) || !['text','photo'].includes(quality) ||
      !Number.isInteger(top) || top<0 || top%bandRows || !Number.isInteger(rows) ||
      rows<=0 || top+rows>height || (top+rows!==height && rows%bandRows) ||
      !(pixels instanceof Uint8ClampedArray) || pixels.length!==srcWidth*srcRows*4)
    throw Error('Invalid MF3010 raster strip.');
  const bands=[];
  for(let offset=0;offset<rows;offset+=bandRows){
    const count=Math.min(bandRows,rows-offset);
    const packed=new Uint8Array(stride*count);
    for(let y=0;y<count;y++){
      const sy=Math.floor((offset+y+0.5)*3/(2*scale));
      const base=sy*srcWidth*4;
      const neighbor=base+(y%2?-1:1)*srcWidth*4;
      for(let x=0;x<width;x+=scale){
        const p=base+(x/scale)*4;
        let r=pixels[p],g=pixels[p+1],b=pixels[p+2];
        if(scale===1){
          // Preserve fine black rules in text mode. Area-average photos.
          const q=neighbor+x*4;
          if(quality==='text'){
            if(blackPixel(pixels[q],pixels[q+1],pixels[q+2],pixels[q+3],x,top+y,'text')){
              packed[y*stride+(x>>3)]|=0x80>>(x&7);
              continue;
            }
          }else{
            r=(2*r+pixels[q])/3;g=(2*g+pixels[q+1])/3;b=(2*b+pixels[q+2])/3;
          }
        }
        if(blackPixel(r,g,b,pixels[p+3],x/scale,top+y,quality))
          packed[y*stride+(x>>3)] |= (scale===2?0xc0:0x80)>>(x&7);
      }
    }
    bands.push(encode(packed,top+offset));
  }
  return bands;
}
