/* SPDX-License-Identifier: GPL-2.0-only
 * Experimental JavaScript SPL/QPDL encoder, Paperlane contributors, 2026.
 * Format and transformations adapted from SpliX by Aurelien Croc (AP2C),
 * copyright 2006-2008, and OpenPrinting contributors. See COPYING.txt and
 * THIRD-PARTY.txt. No manufacturer binary or firmware is included.
 */
export const PROFILE = Object.freeze({vendorId:0x04e8,productId:0x345b,configuration:1,interface:1,alternate:0,output:2});
export const PAGE = Object.freeze({width:4864,height:6912,stride:608,bandHeight:128,dpi:600});
const text = value => new TextEncoder().encode(value);
export const JOB_START = '\x1b%-12345X@PJL SET JOBNAME="Paperlane test"\n@PJL SET COPIES=1\n@PJL SET DUPLEX=OFF\n@PJL SET PAPERTYPE=NORMAL\n@PJL SET RESOLUTION=600\n@PJL ENTER LANGUAGE = QPDL\n';
const END = text('\x09\x1b%-12345X');
function join(parts) {
  const result=new Uint8Array(parts.reduce((n,p)=>n+p.length,0)); let offset=0;
  for(const part of parts){result.set(part,offset);offset+=part.length;} return result;
}
// Algorithm 0x11: use a valid fixed look-back table and run/literal tokens.
// This favors predictable memory and simplicity over optimal compression.
export function encode11(input) {
  if (!(input instanceof Uint8Array) || !input.length) throw new Error('Empty raster band');
  const out=new Uint8Array(133 + input.length + Math.ceil(input.length/128));
  const view=new DataView(out.buffer); view.setUint32(0,1,true);
  for(let i=0;i<64;i++)view.setUint16(4+i*2,1,true);
  out[132]=input[0]; let read=1,write=133;
  const runAt = offset => {let n=0;while(n<514 && offset+n<input.length && input[offset+n]===input[offset-1])n++;return n;};
  while(read<input.length){
    const run=runAt(read);
    if(run>=3){const n=run-3;out[write++]=0x80|(n&127);out[write++]=(n>>1)&0xc0;read+=run;}
    else {const start=read++;while(read<input.length && read-start<128 && runAt(read)<3)read++;
      out[write++]=read-start-1;out.set(input.subarray(start,read),write);write+=read-start;}
  }
  return out.slice(0,write);
}
export function encodeTestRaster(raster,standardWidth=false) {
  const stride=standardWidth?620:PAGE.stride;
  if (!(raster instanceof Uint8Array) || raster.length!==stride*PAGE.height) throw new Error('Invalid A4 test raster');
  // Page geometry is in 300 dpi units. Raster resolution is 600 dpi.
  // QPDL v3 / monochrome / auto tray / one simplex copy.
  const header=Uint8Array.of(0,6,0,1,2,0x09,0xb0,0x0d,0xb3,1,0,1,0,0,3,1,6);
  const parts=[text(JOB_START),header];
  for(let band=0;band<PAGE.height/PAGE.bandHeight;band++){
    const source=raster.subarray(band*stride*128,(band+1)*stride*128);
    if(!source.some(value=>value!==0))continue;
    // SpliX algo0x11 transforms rows into byte-columns and inverts bits.
    const transposed=new Uint8Array(source.length);
    for(let x=0;x<stride;x++)for(let y=0;y<128;y++)transposed[x*128+y]=source[y*stride+x]^255;
    const encoded=encode11(transposed), record=new Uint8Array(11+4+encoded.length+4), view=new DataView(record.buffer);
    record.set([12,band,stride>>5,(stride*8)&255,0,128,0x11]);view.setUint32(7,encoded.length+8,false);
    record.set([0xef,0xcd,0xab,9],11);record.set(encoded,15);
    let sum=0;for(let i=11;i<record.length-4;i++)sum=(sum+record[i])>>>0;
    view.setUint32(record.length-4,sum,false);parts.push(record);
  }
  parts.push(Uint8Array.of(1,0,1),END);return join(parts);
}
// Small built-in bitmap alphabet avoids font downloads and canvas differences.
const glyphs={
 A:['01110','10001','10001','11111','10001','10001','10001'],B:['11110','10001','10001','11110','10001','10001','11110'],
 C:['01111','10000','10000','10000','10000','10000','01111'],D:['11110','10001','10001','10001','10001','10001','11110'],
 E:['11111','10000','10000','11110','10000','10000','11111'],F:['11111','10000','10000','11110','10000','10000','10000'],
 G:['01111','10000','10000','10111','10001','10001','01111'],H:['10001','10001','10001','11111','10001','10001','10001'],
 I:['11111','00100','00100','00100','00100','00100','11111'],J:['00111','00010','00010','00010','10010','10010','01100'],
 K:['10001','10010','10100','11000','10100','10010','10001'],L:['10000','10000','10000','10000','10000','10000','11111'],
 M:['10001','11011','10101','10101','10001','10001','10001'],N:['10001','11001','10101','10011','10001','10001','10001'],
 O:['01110','10001','10001','10001','10001','10001','01110'],P:['11110','10001','10001','11110','10000','10000','10000'],
 Q:['01110','10001','10001','10001','10101','10010','01101'],R:['11110','10001','10001','11110','10100','10010','10001'],
 S:['01111','10000','10000','01110','00001','00001','11110'],T:['11111','00100','00100','00100','00100','00100','00100'],
 U:['10001','10001','10001','10001','10001','10001','01110'],V:['10001','10001','10001','10001','10001','01010','00100'],
 W:['10001','10001','10001','10101','10101','10101','01010'],X:['10001','10001','01010','00100','01010','10001','10001'],
 Y:['10001','10001','01010','00100','00100','00100','00100'],Z:['11111','00001','00010','00100','01000','10000','11111'],
 '0':['01110','10001','10011','10101','11001','10001','01110'],'1':['00100','01100','00100','00100','00100','00100','01110'],
 '2':['01110','10001','00001','00010','00100','01000','11111'],'3':['11110','00001','00001','01110','00001','00001','11110'],
 '4':['00010','00110','01010','10010','11111','00010','00010'],'5':['11111','10000','10000','11110','00001','00001','11110'],
 '6':['01110','10000','10000','11110','10001','10001','01110'],'7':['11111','00001','00010','00100','01000','01000','01000'],
 '8':['01110','10001','10001','01110','10001','10001','01110'],'9':['01110','10001','10001','01111','00001','00001','01110'],
 '-':['00000','00000','00000','11111','00000','00000','00000']
};
export function makeTestRaster(){
 const data=new Uint8Array(PAGE.stride*PAGE.height);
 function rect(x,y,w,h){for(let row=y;row<y+h;row++)for(let col=x;col<x+w;col++)data[row*PAGE.stride+(col>>3)]|=0x80>>(col&7);}
 function line(value,x,y,scale=10){for(const char of value){const glyph=glyphs[char];if(glyph)glyph.forEach((row,dy)=>[...row].forEach((bit,dx)=>{if(bit==='1')rect(x+dx*scale,y+dy*scale,scale,scale);}));x+=6*scale;}}
 line('PAPERLANE USB TEST',320,250,16);
 line('ONE PAGE - A4 - 600 DPI',320,460);
 line('SAMSUNG SCX-4650 4X21S SERIES',320,610);
 line('USB 04E8 - 345B',320,760);
 line('IF THIS TEXT IS CLEAR',320,1010);
 line('THE EXPERIMENTAL PRINT PATH WORKS',320,1160);
 line('REPORT THE RESULT IN CHAT',320,1310);
 rect(320,1530,4000,6);rect(320,1940,4000,6);rect(320,1530,6,416);rect(4314,1530,6,416);
 for(let x=400;x<4250;x+=100)rect(x,1600,12,270);
 return data;
}
export function makeTestJob(){return encodeTestRaster(makeTestRaster());}
