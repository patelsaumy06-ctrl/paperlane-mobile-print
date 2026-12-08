import test from 'node:test';
import assert from 'node:assert/strict';
import {encode11,encodeTestRaster,makeTestJob,makeTestRaster,PAGE,JOB_START} from '../docs/spl-test.mjs';

// Independent format reader: decode tokens as a printer would, rejecting
// invalid offsets, lengths and overrun. It does not call encoder helpers.
function decode11(bytes,length){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const seed=view.getUint32(0,true), offsets=Array.from({length:64},(_,i)=>view.getUint16(4+i*2,true));
 assert.ok(seed>0&&seed<=128);const output=new Uint8Array(length);
 output.set(bytes.subarray(132,132+seed));let pos=132+seed,w=seed;
 while(pos<bytes.length){const a=bytes[pos++];if(a&128){const b=bytes[pos++],count=((a&127)|((b&192)<<1))+3,offset=offsets[b&63];
   assert.ok(offset>0&&offset<=w);assert.ok(w+count<=length);for(let i=0;i<count;i++)output[w]=output[w++-offset];
  }else{const count=a+1;assert.ok(w+count<=length);assert.ok(pos+count<=bytes.length);output.set(bytes.subarray(pos,pos+count),w);pos+=count;w+=count;}}
 assert.equal(w,length);return output;
}
test('0x11 round trips long runs, alternating bytes and deterministic noise',()=>{
 for(const size of [1,2,127,128,129,514,515,77824]){
  for(const kind of ['white','alternating','noise']){
   let state=1234;const input=Uint8Array.from({length:size},(_,i)=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return kind==='white'?255:kind==='alternating'?i%2:state>>>24;});
   assert.deepEqual(decode11(encode11(input),input.length),input);
  }
 }
});
test('single-page stream has correct framing, checksums, band geometry and pixels',()=>{
 const expected=makeTestRaster(),job=makeTestJob(),prefix=new TextEncoder().encode(JOB_START);
 assert.deepEqual(job.subarray(0,prefix.length),prefix);
 let pos=prefix.length;assert.deepEqual([...job.subarray(pos,pos+17)],[0,6,0,1,2,9,176,13,179,1,0,1,0,0,3,1,6]);pos+=17;
 const reconstructed=new Uint8Array(expected.length);let previous=-1,bands=0;
 while(job[pos]===12){
  const view=new DataView(job.buffer,job.byteOffset+pos);const number=job[pos+1],width=view.getUint16(2),height=view.getUint16(4),size=view.getUint32(7);
  assert.ok(number>previous&&number<54);previous=number;assert.equal(width,4864);assert.equal(height,128);assert.equal(job[pos+6],17);
  assert.deepEqual([...job.subarray(pos+11,pos+15)],[239,205,171,9]);
  let checksum=0;for(const b of job.subarray(pos+11,pos+11+size-4))checksum+=b;
  assert.equal(view.getUint32(11+size-4),checksum>>>0);
  const decoded=decode11(job.subarray(pos+15,pos+11+size-4),608*128);
  for(let y=0;y<128;y++)for(let x=0;x<608;x++)reconstructed[(number*128+y)*608+x]=decoded[x*128+y]^255;
  pos+=11+size;bands++;
 }
 assert.ok(bands>5);assert.deepEqual(reconstructed,expected);
 assert.deepEqual([...job.subarray(pos,pos+3)],[1,0,1]);pos+=3;
 assert.equal(new TextDecoder().decode(job.subarray(pos)),'\x09\x1b%-12345X');
 assert.ok(job.length<1024*1024);
 // Fixed page has readable marks and plenty of white space.
 assert.ok(expected.some(v=>v!==0));assert.equal(expected.length,PAGE.height*PAGE.stride);
});
test('rejects invalid rasters before generating a job',()=>{
 assert.throws(()=>encodeTestRaster(new Uint8Array(20)),/Invalid/);assert.throws(()=>encode11(new Uint8Array()),/Empty/);
});
