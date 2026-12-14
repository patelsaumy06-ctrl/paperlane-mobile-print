// SPDX-License-Identifier: GPL-2.0-only
import {parsePages} from './document-core.mjs?v=5';
import {openDocument} from './document-render.mjs?v=19';

async function identify(file){
 const b=new Uint8Array(await file.slice(0,12).arrayBuffer());
 const type=new TextDecoder().decode(b).startsWith('%PDF-')?'application/pdf':
  [137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v)?'image/png':
  b[0]===255&&b[1]===216&&b[2]===255?'image/jpeg':null;
 if(!type)throw Error('Choose PDF, JPG or PNG. Export Word to PDF or HEIC to JPG first.');
 return new File([file],file.name,{type});
}

// Index every file before review. Keep just one decoded document on the phone.
export async function openBatch(files,open=openDocument,onIndex){
 if(!files.length||files.length>20)throw Error('Choose between 1 and 20 files.');
 let size=files.reduce((sum,file)=>sum+file.size,0);
 if(files.some(file=>!file.size||file.size>20*1024*1024)||size>50*1024*1024)
  throw Error('Choose nonempty files up to 20 MB each and 50 MB total.');
 const items=[];
 let count=0,current,active,tail=Promise.resolve(),closed=false;
 async function release(){
  const old=active;
  current=active=null;
  await old?.close();
 }
 for(const original of files){
  try{
   const file=await identify(original);
   active=await open(file);
   if(!active.count)throw Error('No printable pages.');
   current={file,first:count+1,last:count+active.count};
   items.push(current);
   count=current.last;
   if(files.length>1){
    await onIndex?.(current,active,items.length);
    await release();
   }
  }catch(error){
   await release();
   throw Error(original.name+' - '+(error.message||'Unable to read this file.'));
  }
 }
 const at=page=>items.find(item=>page>=item.first&&page<=item.last);
 // Track page selections by item identity so even duplicate filenames stay distinct.
 function edit(page,action,range){
  const item=at(page);
  const index=items.indexOf(item);
  const offset=page-item?.first;
  const target=Number.isInteger(action)?action:index+(action==='up'?-1:action==='down'?1:0);
  if(closed||!item||items.length<2||target<0||target>=items.length||
     (!Number.isInteger(action)&&!['up','down','remove'].includes(action)))throw Error('Cannot edit this file.');
  let selection;
  if(range==='none')selection=[];
  else if(range.trim()&&!/^all$/i.test(range.trim())){
   selection=parsePages(range,count).map(n=>{
    const owner=at(n);
    return {owner,local:n-owner.first};
   });
  }
  items.splice(index,1);
  if(action==='remove')size-=item.file.size;
  else items.splice(target,0,item);
  count=0;
  for(const entry of items){
   const pages=entry.last-entry.first+1;
   entry.first=count+1;
   count+=pages;
   entry.last=count;
  }
  const kept=selection?.filter(({owner})=>items.includes(owner))
   .map(({owner,local})=>owner.first+local).sort((a,b)=>a-b);
  return {
   page:action==='remove'?items[Math.min(index,items.length-1)].first:item.first+offset,
   range:kept?(kept.join(', ')||'none'):'all'
  };
 }
 function withDocument(page,signal,run){
   const task=tail.then(async()=>{
    signal?.throwIfAborted();
    const item=at(page);
    if(closed||!item)throw Error('Page unavailable.');
    if(current!==item){
     await release();
     signal?.throwIfAborted();
     active=await open(item.file);
     current=item;
    }
    return run(active,item);
   });
   tail=task.catch(()=>{});
   return task;
 }
 return {items,get count(){return count;},get size(){return size;},at,edit,
  paint(page,canvas,options){
   return withDocument(page,options.signal,(doc,item)=>doc.paint(page-item.first+1,canvas,{
    ...options,edits:options.original?undefined:item.edits
   }));
  },
  sample(item){
   return withDocument(item.first,null,doc=>doc.sample());
  },
  async close(){closed=true;await tail;await release();}
 };
}
