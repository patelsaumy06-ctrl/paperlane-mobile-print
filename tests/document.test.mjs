import test from 'node:test';import assert from 'node:assert/strict';
import {parsePages,jobPlan,assembleJob,fitRect,packRows,blackPixel,MAX_JOB_BYTES} from '../docs/document-core.mjs';
test('collated copies preserve complete page bytes and enforce job limits',()=>{
 const a=Uint8Array.of(1,2),b=Uint8Array.of(3,4,5);
 assert.deepEqual([...assembleJob([a,b],2)],[1,2,3,4,5,1,2,3,4,5]);
 assert.throws(()=>assembleJob([],1));assert.throws(()=>assembleJob([a],4));
 assert.throws(()=>assembleJob(Array(11).fill(a),2));
 assert.throws(()=>assembleJob([new Uint8Array(MAX_JOB_BYTES/2+1)],2),/too large/);
});
test('page selection deduplicates, orders and validates ranges',()=>{
 assert.deepEqual(parsePages('3,1-2,2',5),[1,2,3]);assert.deepEqual(parsePages('all',3),[1,2,3]);
 for(const bad of ['0','4','3-1','1,','1.2','1-999999999'])assert.throws(()=>parsePages(bad,3));
 assert.throws(()=>parsePages('all',21));assert.throws(()=>jobPlan('1-10',10,3));assert.throws(()=>jobPlan('1',10,0));
 assert.deepEqual(jobPlan('2-3',5,2),{pages:[2,3],copies:2,sheets:4});
});
test('fit whole page keeps portrait, landscape and rotated content inside margins',()=>{
 for(const [w,h] of [[600,800],[800,600],[2000,2000]]){
  const b=fitRect(w,h,2432,3456,60);assert.ok(b.x>=59.99&&b.y>=59.99);
  assert.ok(b.x+b.width<=2372.01&&b.y+b.height<=3396.01);assert.ok(Math.abs(b.width/b.height-w/h)<0.000001);
 }
});
test('transparent pixels become white; text and halftone modes differ predictably',()=>{
 assert.equal(blackPixel(0,0,0,0,0,0,'text'),false);assert.equal(blackPixel(0,0,0,255,0,0,'text'),true);
 let dots=0;for(let y=0;y<4;y++)for(let x=0;x<4;x++)dots+=blackPixel(128,128,128,255,x,y,'photo');
 assert.equal(dots,8);
});
test('300 dpi pixels are doubled horizontally and vertically without shifting bands',()=>{
 const pixels=Uint8ClampedArray.from([0,0,0,255,255,255,255,255,0,0,0,255,255,255,255,255]);
 const out=new Uint8Array(4);packRows(pixels,4,1,1,out,1,'text');assert.deepEqual([...out],[0,0,0xcc,0xcc]);
 assert.throws(()=>packRows(pixels,5,0,1,out,1));
});
