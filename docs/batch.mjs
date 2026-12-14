// SPDX-License-Identifier: GPL-2.0-only
import {openDocument} from './document-render.mjs?v=14';

async function identify(file){
 const b=new Uint8Array(await file.slice(0,12).arrayBuffer());
 const type=new TextDecoder().decode(b).startsWith('%PDF-')?'application/pdf':
  [137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v)?'image/png':
  b[0]===255&&b[1]===216&&b[2]===255?'image/jpeg':null;
 if(!type)throw Error('Choose PDF, JPG or PNG. Export Word to PDF or HEIC to JPG first.');
 return new File([file],file.name,{type});
}

// Index every file before review. Keep just one decoded document on the phone.
export async function openBatch(files,open=openDocument){
 if(!files.length||files.length>20)throw Error('Choose between 1 and 20 files.');
 const size=files.reduce((sum,file)=>sum+file.size,0);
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
   if(files.length>1)await release();
  }catch(error){
   await release();
   throw Error(original.name+' - '+(error.message||'Unable to read this file.'));
  }
 }
 const at=page=>items.find(item=>page>=item.first&&page<=item.last);
 return {items,count,size,at,
  paint(page,canvas,options){
   const task=tail.then(async()=>{
    options.signal?.throwIfAborted();
    const item=at(page);
    if(closed||!item)throw Error('Page unavailable.');
    if(current!==item){
     await release();
     options.signal?.throwIfAborted();
     active=await open(item.file);
     current=item;
    }
    return active.paint(page-item.first+1,canvas,options);
   });
   tail=task.catch(()=>{});
   return task;
  },
  async close(){closed=true;await tail;await release();}
 };
}
