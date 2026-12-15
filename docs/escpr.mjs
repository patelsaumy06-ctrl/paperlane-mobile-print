// SPDX-License-Identifier: GPL-2.0-only
// Epson ESC/P-R, RGB, plain A4, 360 dpi. Each sheet is a separate job.
import {join} from './ipp-codec.mjs';
import {MAX_JOB_BYTES} from './document-core.mjs';
const W=2892,H=4125;
const bytes=s=>Uint8Array.from(s,c=>c.charCodeAt(0));
function packet(type,name,body){
  const data=new Uint8Array(10+body.length);
  data[0]=27;data[1]=type.charCodeAt(0);
  new DataView(data.buffer).setUint32(2,body.length,true);
  data.set(bytes(name),6);data.set(body,10);
  return data;
}
const remote='\x1b(R\x08\0\0REMOTE1',exit='\x1b\0\0\0';
function start(date,mono){
  const year=date.getFullYear();
  return join([
    bytes('\0\0\0\x1b\x01@EJL 1284.4\n@EJL     \n\x1b@'+remote+'TI\x08\0\0'),
    Uint8Array.of(year>>8,year,date.getMonth()+1,date.getDate(),date.getHours(),date.getMinutes(),date.getSeconds()),
    bytes('JS\x04\0\0\0\0\0JH\x0e\0\0\0\0\0\0\0ESCPRLibHD\x03\0\0\x03\x04PP\x03\0\0\x01\xff'+
          'US\x03\0\0\x05\xffUS\x03\0\0\x08\xff'+exit+'\x1b(R\x06\0\0ESCPR'),
    packet('q','setq',[0,1,mono?1:0,0,0,0,0,0,0]),packet('q','seti',new Uint8Array(10)),
    // Physical size, left/top offsets, printable dimensions and feed direction.
    packet('j','setj',[0,0,11,160,0,0,16,113,0,42,0,42,0,0,W>>8,W,0,0,H>>8,H,0,0]),
    packet('p','sttp',[]),packet('p','setn',[1])
  ]);
}
const end=join([packet('p','endp',[0]),packet('j','endj',[]),
  bytes('\x1b@'+remote+'JE\x01\0\0'+exit)]);

// Counts operate on whole RGB triples. High bytes denote 2–129 identical pixels.
export function packEpson(rgb){
  const out=new Uint8Array(rgb.length*4/3);
  const same=i=>rgb[i]===rgb[i+3] && rgb[i+1]===rgb[i+4] && rgb[i+2]===rgb[i+5];
  let p=0;
  for(let i=0;i<rgb.length;){
    const first=i;
    if(same(i)){
      do{i+=3;}while(i-first<128*3 && same(i));
      i+=3;
      out[p++]=257-(i-first)/3;
      out.set(rgb.subarray(first,first+3),p);p+=3;
    }else{
      do{i+=3;}while(i<rgb.length && i-first<128*3 && !same(i));
      out[p++]=(i-first)/3-1;
      out.set(rgb.subarray(first,i),p);p+=i-first;
    }
  }
  return p<rgb.length?out.subarray(0,p):rgb;
}

export function escprPage(pixels,w,h,date=new Date(),mono=false){
  const parts=[start(date,mono)];
  let size=parts[0].length+end.length;
  const scale=Math.min(W/w,H/h),width=Math.floor(w*scale),height=Math.floor(h*scale);
  const left=Math.floor((W-width)/2),top=Math.floor((H-height)/2);
  const line=new Uint8Array(W*3).fill(255);
  let previous=-1,body;
  for(let y=0;y<height;y++){
    const source=Math.floor(y*h/height);
    if(source!==previous){
      previous=source;
      let white=true;
      for(let x=0;x<width;x++){
        const i=4*(source*w+Math.floor(x*w/width)),d=3*(left+x);
        line[d]=pixels[i];line[d+1]=pixels[i+1];line[d+2]=pixels[i+2];
        if((line[d]&line[d+1]&line[d+2])!==255)white=false;
      }
      body=null;
      if(!white){
        const encoded=packEpson(line);
        body=new Uint8Array(7+encoded.length);
        body[4]=encoded===line?0:1;
        new DataView(body.buffer).setUint16(5,encoded.length);
        body.set(encoded,7);
      }
    }
    if(!body)continue;
    new DataView(body.buffer).setUint16(2,y+top);
    size+=10+body.length;
    if(size>MAX_JOB_BYTES)throw Error('Page exceeds 32 MB.');
    parts.push(packet('d','dsnd',body));
  }
  return join([...parts,end]);
}
