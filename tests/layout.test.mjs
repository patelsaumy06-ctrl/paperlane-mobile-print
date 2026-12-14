import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutPlan} from '../docs/layout.mjs';
function plan(kind,count,opts={},copies=1,range='all'){
 const source={count,at:()=>({file:{type:'image/jpeg'}})};
 return layoutPlan(source,range,copies,{kind,margins:[5,5,5,5],repeat:6,size:'35x45',...opts});
}
test('grid flow uses complete source order and partial sheets, with set copies',()=>{
 for(const n of [2,4,6,9]){
  const p=plan(String(n),n+1,{},2);
  assert.equal(p.sheets,4);
  assert.equal(p.layouts[0].length,n);
  assert.deepEqual(p.layouts[1].map(s=>s.page),[n+1]);
  for(const {x,y,w,h} of p.layouts.flat()){
   assert.ok(x>=5&&y>=5&&x+w<=205.001&&y+h<=292.001);
  }
 }
 assert.deepEqual(plan('4',9,{},1,'2,4,8').layouts[0].map(s=>s.page),[2,4,8]);
 assert.throws(()=>plan('2',20,{},3),/20 sheets/);
});
test('margins are measured independently in A4 mm',()=>{
 const slot=plan('1',1,{margins:[11,12,13,14]}).layouts[0][0];
 assert.deepEqual(slot,{page:1,x:14,y:11,w:184,h:273});
 assert.throws(()=>plan('2',1,{margins:[0,5,5,5]}),/margin/);
});
test('passport prints preserve physical dimensions and paginate repeats',()=>{
 for(const size of ['35x45','51x51','25x35']){
  const p=plan('passport',2,{repeat:20,size});
  assert.equal(p.layouts.flat().length,40);
  for(const [i,s] of p.layouts.flat().entries()){
   assert.equal(s.w+'x'+s.h,size);
   assert.equal(s.page,i<20?1:2);
   assert.ok(s.x+s.w<=205&&s.y+s.h<=292);
  }
 }
 assert.throws(()=>plan('passport',1,{repeat:0}),/20 prints/);
});
test('front and back of each ID stay on a single sheet',()=>{
 const p=plan('id',4);
 assert.equal(p.sheets,2);
 assert.deepEqual(p.layouts[1].map(s=>s.page),[3,4]);
 const [front,back]=p.layouts[0];
 assert.equal(front.w,85.6);assert.equal(back.h,54);
 assert.ok(front.y+front.h<back.y);
 assert.throws(()=>plan('id',3),/front and back/);
});

test('a single photo repeats only on request',()=>{
 assert.equal(plan('9',1).layouts[0].length,1);
 assert.deepEqual(plan('9',1,{fill:true}).layouts[0].map(s=>s.page),Array(9).fill(1));
});
