import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=name=>readFileSync(new URL('../docs/'+name,import.meta.url),'utf8');
const target=JSON.parse(read('manifest.webmanifest')).share_target;
const scope='https://example.test/paperlane-mobile-print/';
const listeners={};
const self={registration:{scope},addEventListener(type,fn){listeners[type]=fn;}};
// Exercise the storage-restricted fallback without network or IndexedDB.
runInNewContext(read('sw.js'),{self,URL,Response,File,crypto,version:'test',assets:{},
  importScripts(){},setTimeout(fn,delay){return setTimeout(fn,delay).unref();},clearTimeout});
async function send(files,headers={}){
  const body=new FormData();
  for(const file of files)body.append(target.params.files[0].name,file);
  const request=new Request(new URL(target.action,scope),{method:target.method,body,headers});
  let response;
  listeners.fetch({request,respondWith(p){response=p;},waitUntil(){}});
  const redirect=await response;
  assert.equal(redirect.status,303);
  const url=new URL(redirect.headers.get('Location'));
  assert.equal(url.search,'');
  assert.equal(url.pathname,new URL(scope).pathname);
  assert.match(url.hash,/^#share=[a-f0-9-]{36}$/);
  return url.hash.slice(7);
}
async function take(id){
  let result,done;
  listeners.message({source:{url:scope},data:{type:'receive-document',id},
    ports:[{postMessage(value){result=value;}}],waitUntil(p){done=p;}});
  await done;
  return result;
}
test('installed app receives PDFs and photos via a local multipart POST',()=>{
  assert.equal(target.method,'POST');
  assert.equal(target.enctype,'multipart/form-data');
  for(const mime of ['application/pdf','image/jpeg','image/png'])
    assert.ok(target.params.files[0].accept.includes(mime));
});
test('concurrent offline shares are separate and can only be claimed once',async()=>{
  const first=new File(['%PDF-1.4'],'one.pdf',{type:'application/pdf'});
  const second=new File(['image'],'two.jpg',{type:'image/jpeg'});
  const [a,b]=await Promise.all([send([first]),send([second])]);
  assert.notEqual(a,b);
  assert.equal((await take(b)).file.name,second.name);
  assert.equal(await (await take(a)).file.text(),'%PDF-1.4');
  assert.equal((await take(a)).error,'expired');
});
test('empty, oversized and excessive shares return an error without a file',async()=>{
  const f=new File(['x'],'x.png');
  for(const [files,headers,code] of [[[],{},'missing'],[Array(21).fill(f),{},'count'],
     [[new File([],'empty.pdf')],{},'size'],[[f],{'Content-Length':'53000000'},'size']]){
    const result=await take(await send(files,headers));
    assert.equal(result.error,code);
    assert.equal(result.file,undefined);
  }
});
test('a shared JPEG retains its filename, type and bytes',async()=>{
  const photo=new File([Uint8Array.of(255,216,255,217)],'phone.jpeg',{type:'image/jpeg'});
  const {file}=await take(await send([photo]));
  assert.equal(file.name,photo.name);
  assert.equal(file.type,photo.type);
  assert.deepEqual(await file.arrayBuffer(),await photo.arrayBuffer());
});

test('mixed share keeps every attachment in order and is consumed once',async()=>{
 const pdf=new File(['%PDF-1.4'],'a.pdf',{type:'application/pdf'});
 const jpg=new File(['photo'],'b.jpg',{type:'image/jpeg'});
 const id=await send([pdf,jpg,pdf]);
 const {files}=await take(id);
 assert.deepEqual(Array.from(files,f=>f.name),['a.pdf','b.jpg','a.pdf']);
 assert.equal((await take(id)).error,'expired');
});
