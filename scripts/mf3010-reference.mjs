// SPDX-License-Identifier: GPL-2.0-only
// Synthetic CUPS v3 RGB input for an installed, unmodified Canon Linux filter.
// Redirect stdout to rastertoufr2, never to a printer.
import {once} from 'node:events';

const jobs={blank:['blank'],square:['square'],text:['text'],line:['line'],
  double:['square','text'],triple:['square','text','blank'],medium:['medium'],noise:['noise']};
const name=process.argv[2];
if(!Object.hasOwn(jobs,name))throw Error('Choose '+Object.keys(jobs).join(', '));

const width=4960,height=7016;
const header=Buffer.alloc(1796);
header.write('PlainPaper',128);
header.write('A4',1732);
function fields(offset,values,float=false){
  values.forEach((v,i)=>header[float?'writeFloatLE':'writeUInt32LE'](v,offset+4*i));
}
fields(276,[600,600,14,14,581,827]);
fields(340,[1]);
fields(352,[595,842]);
fields(372,[width,height,0,8,24,width*3,0,1]);
fields(420,[3]);
fields(424,[1,595.3,841.9,14.173,14.173,581.127,827.727],true);

const shapes={
  square:[[600,600,600,600]],line:[[888,2040,3000,6]],
  text:[[160,160,30,600],[160,160,330,30],[460,160,30,300],[160,430,330,30],
    [700,160,30,600],[700,730,330,30]]
};

process.stdout.write('3SaR');
for(const type of jobs[name]){
  process.stdout.write(header);
  let seed=3010;
  for(let y=0;y<height;y++){
    const row=Buffer.alloc(width*3,255);
    for(const [x,top,w,h] of shapes[type]||[]){
      if(y>=top&&y<top+h)row.fill(0,x*3,(x+w)*3);
    }
    if(y>=900 && y<(type==='noise'?1350:type==='medium'?1005:0)){
      for(let x=0;x<width;x++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        if(seed>>>31)row.fill(0,3*x,3*x+3);
      }
    }
    if(!process.stdout.write(row))await once(process.stdout,'drain');
  }
}
