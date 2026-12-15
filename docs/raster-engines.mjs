// SPDX-License-Identifier: GPL-2.0-only
import {blackPixel} from './document-core.mjs';
import {join} from './ipp-codec.mjs';
import {PAGE,encodeTestRaster} from './spl-test.mjs';

const ascii=s=>new TextEncoder().encode(s);
const bytes=(...v)=>Uint8Array.of(...v);
const uel='\x1b%-12345X';

// Scale into a printable rectangle. Keep padding white and high bits leftmost.
export function monochrome(pixels,w,h,width,height,quality='photo',aspect=1){
  const stride=Math.ceil(width/8),data=new Uint8Array(stride*height);
  const scale=Math.min(width/w,height/(h*aspect));
  const cols=Math.floor(w*scale),rows=Math.floor(h*scale*aspect);
  const left=(width-cols)>>1,top=(height-rows)>>1;
  for(let y=0;y<rows;y++){
    const offset=4*w*Math.floor(y*h/rows);
    for(let x=0;x<cols;x++){
      const i=offset+4*Math.floor(x*w/cols);
      if(blackPixel(pixels[i],pixels[i+1],pixels[i+2],pixels[i+3],x,y,quality))
        data[(top+y)*stride+((left+x)>>3)]|=128>>((left+x)&7);
    }
  }
  return data;
}

// Brother mode 1030. Independent substitute records reset the seed at every
// block boundary. A zero edit count may only refer to an in-block row.
export function brotherPage(bits){
  const stride=604;
  if(bits.length!==stride*6817)throw Error('Invalid Brother A4 raster.');
  const pjl=uel+'@PJL\n';
  const parts=[new Uint8Array(128),ascii(pjl+'@PJL JOB NAME="Paperlane"\n'+pjl+
    ['RAS1200MODE = FALSE','RESOLUTION = 600','ECONOMODE = OFF','SOURCETRAY = AUTO',
     'MEDIATYPE = PLAIN','DENSITY=0','DEVBIASADJUST=0','PAPER = A4','PAGEPROTECT = AUTO','ORIENTATION = PORTRAIT']
    .map(v=>'@PJL SET '+v+'\n').join('')+'@PJL ENTER LANGUAGE = PCL\n\x1bE\x1b&l1X\x1b&u600D\x1b*t600R\x1b&l0S\x1b*b1030m')];
  let rows=[],size=0,prev;
  function flush(){
    parts.push(ascii((size+2)+'w'),bytes(0,rows.length),...rows);
    rows=[];size=0;prev=null;
  }
  for(let i=0;i<bits.length;i+=stride){
    if(rows.length===64||size+stride+5>=16350)flush();
    const line=bits.subarray(i,i+stride);
    let record;
    if(!line.some(Boolean))record=bytes(255);
    else if(prev&&line.every((v,x)=>v===prev[x]))record=bytes(0);
    else record=join([bytes(1,7,255,255,stride-8-510),line]);
    rows.push(record);size+=record.length;prev=line;
  }
  flush();
  return join([...parts,ascii('1030M\f'+pjl+'@PJL EOJ NAME="Paperlane"\n'+uel+'\n')]);
}

function pcl5(pixels,w,h,quality,color){
  const width=2280,height=3300,stride=color?width*3:width/8;
  const parts=[ascii('\x1bE\x1b&l26A\x1b&l0E\x1b&u300D\x1b*p0x100Y\x1b*t300R')];
  if(color)parts.push(ascii('\x1b*v6W'),bytes(0,3,0,8,8,8));
  parts.push(ascii('\x1b*r'+width+'S\x1b*r'+height+'T\x1b*r1A\x1b*b0M'));
  const mono=color?null:monochrome(pixels,w,h,width,height,quality);
  const command=ascii('\x1b*b'+stride+'W');
  const scale=Math.min(width/w,height/h),left=Math.floor((width-scale*w)/2),top=Math.floor((height-scale*h)/2);
  for(let y=0;y<height;y++){
    let row;
    if(!color)row=mono.subarray(y*stride,(y+1)*stride);
    else{
      row=new Uint8Array(stride).fill(255);
      const sy=Math.floor((y-top)/scale);
      if(sy>=0&&sy<h)for(let x=left;x<left+w*scale;x++){
        const i=4*(sy*w+Math.floor((x-left)/scale));
        row[3*x]=pixels[i];row[3*x+1]=pixels[i+1];row[3*x+2]=pixels[i+2];
      }
    }
    parts.push(command,row);
  }
  return join([...parts,ascii('\x1b*rB\f\x1bE')]);
}

// PCL XL 1.1 little endian, direct 8-bit Gray. ReadImage rows align to 4.
function pclXL(pixels,w,h){
  const u8=(attr,v)=>[0xc0,v,0xf8,attr],u16=(attr,v)=>[0xc1,v,v>>8,0xf8,attr];
  const xy=(attr,x,y)=>[0xd1,x,x>>8,y,y>>8,0xf8,attr];
  const stride=(w+3)&~3;
  const parts=[ascii(uel+'@PJL ENTER LANGUAGE=PCLXL\r\n) HP-PCL XL;1;1;Paperlane\n'),
    bytes(...u8(134,0),...xy(137,300,300),...u8(143,0),0x41,
      ...u8(136,0),...u8(130,1),0x48,...u8(40,0),...u8(37,2),0x43,
      ...u8(3,1),0x6a,...xy(76,100,141),0x6b,
      ...u8(100,0),...u8(98,2),...u16(108,w),...u16(107,h),...xy(103,2280,3225),0xb0)];
  for(let y=0;y<h;y+=32){
    const rows=Math.min(32,h-y),n=rows*stride;
    const data=new Uint8Array(n);
    for(let dy=0;dy<rows;dy++)for(let x=0;x<w;x++){
      const i=4*((y+dy)*w+x);
      data[dy*stride+x]=Math.round(.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2]);
    }
    parts.push(bytes(...u16(109,y),...u16(99,rows),...u8(101,0),0xb1,0xfa,n,n>>8,n>>16,n>>24),data);
  }
  return join([...parts,bytes(0xb2,0x44,0x49,0x42),ascii(uel)]);
}

function thermal(language,mono){
  if(language==='escpos'){
    const image=mono(576,1200),parts=[bytes(27,64)];
    for(let y=0;y<1200;y+=128){
      const height=Math.min(128,1200-y);
      parts.push(bytes(29,118,48,0,72,0,height,0),image.subarray(y*72,(y+height)*72));
    }
    return join([...parts,bytes(10)]);
  }
  const image=mono(800,1200);
  if(language==='tspl')return join([ascii('SIZE 100 mm,150 mm\r\nCLS\r\nBITMAP 0,0,100,1200,0,'),
    image.map(v=>255-v),ascii('\r\nPRINT 1\r\n')]);
  const parts=[ascii('^XA^PW800^LL1200')];
  const hex=Array.from({length:256},(_,i)=>i.toString(16).toUpperCase().padStart(2,'0'));
  for(let y=0;y<1200;y+=600){
    const text=Array.from(image.subarray(y*100,(y+600)*100),v=>hex[v]).join('');
    parts.push(ascii('^FO0,'+y+'^GFA,60000,60000,100,'+text+'^FS'));
  }
  return join([...parts,ascii('^XZ')]);
}

function dotMatrix(mono){
  // Nine-pin ESC * mode 0 has 60 horizontal and 72 vertical dots/inch.
  const raster=mono(456,760,72/60),parts=[bytes(27,64,27,51,24)];
  for(let y=0;y<760;y+=8){
    const row=new Uint8Array(456);
    for(let x=0;x<456;x++)for(let bit=0;bit<8;bit++)
      if(raster[(y+bit)*57+(x>>3)]&(128>>(x&7)))row[x]|=128>>bit;
    parts.push(bytes(27,42,0,200,1),row,bytes(13,y===752?12:10));
  }
  return join([...parts,bytes(27,64)]);
}

export function encodeRaster(language,pixels,w,h,quality){
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>4096||h>4096||pixels.length!==4*w*h)
    throw Error('Invalid raster dimensions.');
  const mono=(width,height,aspect)=>monochrome(pixels,w,h,width,height,quality,aspect);
  switch(language){
    case 'brlaser':return brotherPage(mono(4825,6817));
    case 'qpdl-4960':{
      // SpliX full-width A4 bands, leaving the unprintable right edge blank.
      const inner=mono(4752,6752),bits=new Uint8Array(620*PAGE.height);
      for(let y=0;y<6752;y++)bits.set(inner.subarray(y*594,(y+1)*594),y*620);
      return encodeTestRaster(bits,true);
    }
    case 'qpdl-v3':return encodeTestRaster(mono(PAGE.width,PAGE.height));
    case 'pcl5e':case 'pcl5c':return pcl5(pixels,w,h,quality,language==='pcl5c');
    case 'pclxl':return pclXL(pixels,w,h);
    case 'escp':return dotMatrix(mono);
    case 'escpos':case 'zpl':case 'tspl':return thermal(language,mono);
    default:throw Error('Unsupported raster language.');
  }
}
