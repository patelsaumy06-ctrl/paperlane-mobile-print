import test from 'node:test';
import assert from 'node:assert/strict';
import {openBatch} from '../docs/batch.mjs';

const pdf=new File(['%PDF-1.4'],'a.pdf');
const jpg=new File([Uint8Array.of(255,216,255,217)],'b.jpg');
test('combined pages map to local page numbers with a single decoder',async()=>{
 let live=0;
 const painted=[];
 const source=await openBatch([jpg,pdf,jpg,pdf],async file=>{
  assert.equal(++live,1);
  return {count:file.type==='application/pdf'?2:1,
   paint(page){painted.push([file.name,page]);},
   close(){live--;}};
 });
 assert.equal(source.count,6);
 for(let i=1;i<=6;i++)await source.paint(i,null,{});
 await source.close();
 assert.equal(live,0);
 assert.deepEqual(painted,[['b.jpg',1],['a.pdf',1],['a.pdf',2],['b.jpg',1],['a.pdf',1],['a.pdf',2]]);
});
test('an invalid member fails the batch before printing',async()=>{
 const bad=new File(['invalid'],'broken.pdf');
 await assert.rejects(openBatch([jpg,bad],async()=>({count:1,close(){}})),/broken.pdf/);
 await assert.rejects(openBatch(Array(21).fill(pdf)),/20 files/);
 await assert.rejects(openBatch(Array(3).fill({size:18*1024*1024})),/50 MB/);
});

test('edits retain PDF pages, selected content and print order even with duplicate names',async()=>{
 const painted=[];
 const other=new File(['%PDF-1.4 second'],'a.pdf');
 const source=await openBatch([jpg,pdf,other],async file=>{
  const id=file.type==='image/jpeg'?'jpg':(await file.text()).includes('second')?'second':'first';
  return {count:id==='jpg'?1:2,paint(n){painted.push(id+n);},close(){}};
 });
 assert.throws(()=>source.edit(1,'up','all'));
 assert.deepEqual(source.edit(3,'up','1, 3, 5'),{page:2,range:'2, 3, 5'});
 assert.deepEqual(source.edit(3,'down','2, 3, 5'),{page:5,range:'2, 4, 5'});
 assert.deepEqual(source.edit(1,'remove','2, 4, 5'),{page:1,range:'2, 3'});
 assert.equal(source.count,3);
 assert.equal(source.size,jpg.size+other.size);
 for(let i=1;i<=3;i++)await source.paint(i,null,{});
 assert.deepEqual(painted,['second1','second2','jpg1']);
 assert.deepEqual(source.edit(3,'remove','3'),{page:1,range:'none'});
 assert.throws(()=>source.edit(1,'remove','all'));
 assert.equal(source.count,2);
 await source.close();
});

test('thumbnail indexing and direct drops preserve page selections and output order',async()=>{
 const indexed=[],printed=[];
 const source=await openBatch([pdf,jpg,pdf,jpg],async file=>({
  count:file.type==='application/pdf'?2:1,close(){},
  paint(n){printed.push([file,n]);}
 }),async(item,doc,n)=>indexed.push(item.file));
 assert.equal(indexed.length,4);
 assert.deepEqual(source.edit(2,3,'2,3'),{page:6,range:'1, 6'});
 assert.deepEqual(source.items.map(i=>indexed.indexOf(i.file)),[1,2,3,0]);
 for(let page=1;page<=6;page++)await source.paint(page,null,{});
 assert.deepEqual(printed.map(([file,n])=>[indexed.indexOf(file),n]),[[1,1],[2,1],[2,2],[3,1],[0,1],[0,2]]);
 assert.deepEqual(source.edit(5,0,'all'),{page:1,range:'all'});
 assert.throws(()=>source.edit(1,4,'all'));
 await source.close();
});
