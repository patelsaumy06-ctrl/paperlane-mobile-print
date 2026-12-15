// SPDX-License-Identifier: GPL-2.0-only
// PCL3GUI RGB component, mode 10. Reference: HPLIP hpcups Pcl3Gui2 and Mode10.
// Plain A4, 300 dpi draft or 600 dpi normal on selected Smart Tank profiles.
import {join} from './ipp-codec.mjs';
import {MAX_JOB_BYTES} from './document-core.mjs';

export const HP_WIDTH=2400, HP_HEIGHT=3296;
const encode=s=>new TextEncoder().encode(s);
const reset='\x1bE\x1b%-12345X';
function headerFor(dpi,width){
  // HPLIP Pcl3Gui2 RGB-only CRD. Two big-endian resolution fields.
  const hi=String.fromCharCode(dpi>>8,dpi&255);
  return encode(reset+'@PJL ENTER LANGUAGE=PCL3GUI\n'+
  '\x1b&l1H\x1b&l0M\x1b&l26A\x1b*o'+(dpi===300?-2:0)+'M\x1b*o5W\r\x03\0\0\0'+
  '\x1b*g12W\x06\x07\0\x01'+hi+hi+'\x0a\x01\x20\x01'+
  '\x1b&u'+dpi+'D\x1b*t'+dpi+'R\x1b*r'+width+'S\x1b&l-2H\x1b*r1A\x1b*p0Y');
}
const footer=encode('\x1b*rC\f'+reset);

// Pixels are 23-bit absolute RGB (blue loses one low bit). Copy runs refer
// to the previous raster. Short literals avoid interleaved length extensions.
export function mode10(row,seed){
  const bytes=new Uint8Array(row.length*4+8);
  let x=0,pos=0;
  function extra(n){
    while(n>=255){bytes[pos++]=255;n-=255;}
    bytes[pos++]=n;
  }
  while(x<row.length){
    const start=x;
    while(x<row.length && row[x]===seed[x])x++;
    if(x===row.length)break;
    const skip=x-start,first=x;
    while(x+1<row.length && row[x+1]===row[first])x++;
    const run=x-first+1;
    if(run===1){
      x++;
      while(x<row.length && x-first<7 && row[x]!==seed[x] && row[x]!==row[x+1])x++;
    }else x++;
    bytes[pos++]=(Math.min(3,skip)<<3)|(run>1?128|Math.min(7,run-2):x-first-1);
    if(skip>=3)extra(skip-3);
    for(let i=first;i<(run>1?first+1:x);i++){
      const pixel=row[i];
      bytes[pos++]=pixel>>>16;bytes[pos++]=pixel>>>8;bytes[pos++]=pixel;
    }
    if(run>=9)extra(run-9);
  }
  return bytes.slice(0,pos);
}

export function deskjetPage(pixels,w,h,normal=false){
  const widthLimit=normal?4800:HP_WIDTH,heightLimit=normal?6800:HP_HEIGHT;
  const header=headerFor(normal?600:300,widthLimit);
  const parts=[header];
  let length=header.length+footer.length;
  let row=new Uint32Array(widthLimit),seed=new Uint32Array(widthLimit).fill(0x7fffff);
  const scale=Math.min(widthLimit/w,heightLimit/h);
  const width=Math.floor(w*scale),height=Math.floor(h*scale);
  const left=Math.floor((widthLimit-width)/2),top=Math.floor((heightLimit-height)/2);
  let previous=-2;
  for(let y=0;y<heightLimit;y++){
    const source=y<top || y>=top+height ? -1 : Math.floor((y-top)*h/height);
    let packed=new Uint8Array();
    if(source!==previous){
      row.fill(0x7fffff);
      if(source>=0)for(let x=0;x<width;x++){
        const i=4*(source*w+Math.floor(x*w/width));
        row[left+x]=(pixels[i]<<15)|(pixels[i+1]<<7)|(pixels[i+2]>>>1);
      }
      packed=mode10(row,seed);
      [seed,row]=[row,seed];
      previous=source;
    }
    const command=encode('\x1b*b'+packed.length+'W');
    length+=command.length+packed.length;
    if(length>MAX_JOB_BYTES)throw Error('Page exceeds 32 MB.');
    parts.push(command,packed);
  }
  return join([...parts,footer]);
}
