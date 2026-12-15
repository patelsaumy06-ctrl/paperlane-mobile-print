// SPDX-License-Identifier: GPL-2.0-only
// OpenPrinting foo2zjs model 1, -P -L0, plain A4 600x600, one bit per pixel.
import {join} from './ipp-codec.mjs';
import {MAX_JOB_BYTES,MAX_SHEETS} from './document-core.mjs';

export const width=4768,height=6824,stride=608;
const bytes=s=>new TextEncoder().encode(s);
const uel='\x1b%-12345X';
const prefix=bytes(uel+'@PJL JOB\n@PJL SET JAMRECOVERY=OFF\n@PJL SET DENSITY=3\n'+
  '@PJL SET ECONOMODE=OFF\n@PJL SET RET=MEDIUM\n@PJL INFO STATUS\n'+
  '@PJL USTATUS DEVICE = ON\n@PJL USTATUS JOB = ON\n@PJL USTATUS PAGE = ON\n'+
  '@PJL USTATUS TIMED = 30\n@PJL SET JOBATTR="JobAttr4=');
function chunk(type,items=[],size=0){
  const length=16+items.length*12;
  const header=new Uint8Array(length),v=new DataView(header.buffer);
  v.setUint32(0,length+size);v.setUint32(4,type);v.setUint32(8,items.length);
  v.setUint16(12,length-16);v.setUint16(14,0x5a5a);
  items.forEach(([id,value],i)=>{
    const at=16+12*i;
    v.setUint32(at,12);v.setUint16(at+4,id);header[at+6]=1;v.setUint32(at+8,value);
  });
  return header;
}
const start=join([bytes('"\0'+uel+'JZJZ'),chunk(0,[[1,0],[2,1],[0,0]])]);
const end=join([chunk(1),bytes(uel+'@PJL EOJ\n'+uel)]);
const page=chunk(2,[[23,0],[17,width],[18,height],[16,1],[12,width],[13,height],
  [7,1],[8,600],[9,600],[5,7],[4,1],[3,9],[6,1]]);
const bih=Uint8Array.of(0,0,1,0,0,0,19,0,0,0,26,168,0,0,0,128,16,0,3,92);
const startPage=join([page,chunk(4,[],20),bih]),endPage=join([chunk(6),chunk(3)]);
const matches=(data,pos,expected)=>expected.every((v,i)=>v===data[pos+i]);

export function encodeLjPage(module,raster){
  if(!(raster instanceof Uint8Array)||raster.length!==width/8*height)throw Error('Invalid HP 1020 A4 raster.');
  const unavailable=()=>8;
  const api=new WebAssembly.Instance(module,{wasi_snapshot_preview1:{
    fd_write:unavailable,fd_close:unavailable,fd_seek:unavailable
  }}).exports;
  api._initialize();
  // Fresh linear memory provides 12 zero padding bytes at the right of each row.
  const dest=new Uint8Array(api.memory.buffer,api.input(),stride*height);
  for(let y=0;y<height;y++)dest.set(raster.subarray(y*(width/8),(y+1)*(width/8)),y*stride);
  const size=api.encode(),stream=new Uint8Array(api.memory.buffer,api.output(),size);
  if(size<22||!matches(stream,0,bih)||stream[size-2]!==255||stream[size-1]!==2)
    throw Error('LaserJet 1020 JBIG compression failed.');
  const parts=[startPage];
  for(let pos=20;pos<size;pos+=65536){
    const block=stream.subarray(pos,pos+65536);
    const pad=pos+block.length===size?16+(-block.length&3):0;
    parts.push(chunk(5,[],block.length+pad),block,new Uint8Array(pad));
  }
  return join([...parts,endPage]);
}

export function buildLjJob(parts,copies,date=new Date()){
  if(!Number.isInteger(copies)||copies<1||copies>3||!parts.length||parts.length*copies>MAX_SHEETS||
    parts.some(p=>p.language!=='lj1020'||!(p.bytes instanceof Uint8Array)))throw Error('Invalid LaserJet 1020 pages.');
  const stamp=bytes(date.toISOString().slice(0,19).replace(/\D/g,''));
  const pages=Array.from({length:copies},()=>parts.map(p=>p.bytes)).flat();
  if(pages.reduce((n,p)=>n+p.length,0)+prefix.length+14+start.length+end.length>MAX_JOB_BYTES)
    throw Error('LaserJet job exceeds 32 MB. Choose fewer pages or copies.');
  const job=join([prefix,stamp,start,...pages,end]);
  inspectLjJob(job);
  return job;
}

export function inspectLjJob(job){
  const bad=()=>{throw Error('Invalid LaserJet 1020 print stream. No data was sent.');};
  if(!(job instanceof Uint8Array)||job.length>MAX_JOB_BYTES||!matches(job,0,prefix))bad();
  const view=new DataView(job.buffer,job.byteOffset,job.length);
  let pos=prefix.length,pages=0;
  function consume(expected){
    if(!matches(job,pos,expected))bad();
    pos+=expected.length;
  }
  for(let i=0;i<14;i++){const c=job[pos++];if(!(c>=48&&c<=57))bad();}
  consume(start);
  while(matches(job,pos,startPage)){
    if(++pages>MAX_SHEETS)bad();
    consume(startPage);
    for(;;){
      if(pos+16>job.length)bad();
      const size=view.getUint32(pos)-16;
      if(size<1||size>65552||size%4||pos+16+size>job.length)bad();
      consume(chunk(5,[],size));pos+=size;
      if(matches(job,pos,endPage)){
        let p=pos;
        while(p>pos-size&&job[p-1]===0)p--;
        if(pos-p<16||pos-p>19||job[p-1]!==2||job[p-2]!==255)bad();
        consume(endPage);break;
      }
      if(size!==65536)bad();
    }
  }
  consume(end);
  if(!pages||pos!==job.length)bad();
  return pages;
}
