// SPDX-License-Identifier: GPL-2.0-only
importScripts('./offline-assets.js');
const scope=self.registration.scope;
const prefix='paperlane:'+scope+':';
const cacheName=prefix+version;
const urls=new Map(Object.keys(assets).map(name=>[new URL(name,scope).href,name]));

self.addEventListener('install',event=>event.waitUntil((async()=>{
  // Install only a complete release. A failed update leaves the active one intact.
  const cache=await caches.open(cacheName);
  // The large optional Gutenprint module is integrity-checked on first selection.
  const moduleUrl=new URL('inkjet.wasm',scope).href;
  const previous=(await caches.keys()).filter(name=>name.startsWith(prefix)&&name!==cacheName);
  let used=false;
  for(const name of previous)if(await (await caches.open(name)).match(moduleUrl)){used=true;break;}
  const keys=[...urls.keys()].filter(url=>used||url!==moduleUrl);
  for(let i=0;i<keys.length;i+=12){
    await cache.addAll(keys.slice(i,i+12).map(url=>new Request(url,{
      cache:'reload',integrity:assets[urls.get(url)],credentials:'omit'
    })));
    const clients=await self.clients.matchAll({includeUncontrolled:true});
    for(const client of clients)if(client.url.startsWith(scope))
      client.postMessage({type:'saving',percent:Math.min(100,Math.round((i+12)*100/keys.length))});
  }
})()));

self.addEventListener('activate',event=>event.waitUntil((async()=>{
  // Allow existing print sessions to finish before the browser activates an update.
  for(const name of await caches.keys())
    if(name.startsWith(prefix)&&name!==cacheName)await caches.delete(name);
  await self.clients.claim();
})()));

// Android Web Share Target. Only the random claim token travels in the fragment.
const receive=new URL('receive',scope).href;
const pending=new Map();
const lifetime=10*60*1000;

// Commit before redirect. A read and delete in one transaction means that a
// second window, reload or resumed activity cannot take the same file twice.
function inbox(id,payload){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open(prefix+'inbox',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('files').createIndex('expiry','expires');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction('files','readwrite');
      const store=tx.objectStore('files');
      const now=Date.now();
      let result;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(tx.error);
      db.close();
      const expired=store.index('expiry').openKeyCursor(IDBKeyRange.upperBound(now));
      expired.onsuccess=()=>{
        const cursor=expired.result;
        if(cursor){store.delete(cursor.primaryKey);cursor.continue();}
      };
      if(payload)store.put({payload,expires:now+lifetime},id);
      else if(id){
        const read=store.get(id);
        read.onsuccess=()=>{
          if(read.result?.expires>now)result=read.result.payload;
          store.delete(id);
        };
      }
    };
  });
}

async function readShare(request){
  const limit=50*1024*1024;
  if(Number(request.headers.get('content-length'))>limit+65536)return {error:'size'};
  try{
    const files=(await request.formData()).getAll('document').filter(value=>value instanceof File);
    if(!files.length)return {error:'missing'};
    if(files.length>20)return {error:'count'};
    if(files.some(f=>!f.size||f.size>20*1024*1024)||files.reduce((sum,f)=>sum+f.size,0)>limit)return {error:'size'};
    const copies=[];
    for(const file of files){
      const bytes=await file.arrayBuffer();
      if(bytes.byteLength!==file.size)return {error:'read'};
      copies.push(new File([bytes],file.name||'Shared document',{type:file.type}));
    }
    return copies.length===1?{file:copies[0]}:{files:copies};
  }catch{return {error:'read'};}
}

self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method==='POST' && request.url.split('?')[0]===receive){
    const id=crypto.randomUUID();
    let claimed;
    const saved=readShare(request).then(async data=>{
      try{await inbox(id,data);}
      catch{
        // Restricted storage: keep this worker alive for the immediate handoff.
        claimed=new Promise(resolve=>{
          const finish=()=>{clearTimeout(timer);pending.delete(id);resolve();};
          const timer=setTimeout(finish,60000);
          pending.set(id,{data,finish});
        });
      }
    });
    event.waitUntil(saved.then(()=>claimed));
    event.respondWith(saved.then(()=>Response.redirect(scope+'#share='+id,303)));
    return;
  }
  if(request.method!=='GET'||!request.url.startsWith(scope))return;
  const url=new URL(request.url);
  url.search='';url.hash='';
  const key=url.href===scope?new URL('index.html',scope).href:url.href;
  // Never cache user-selected files, blobs or unrelated requests.
  if(!urls.has(key))return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    if(key===scope+'manifest.webmanifest'){
      // Installed WebAPKs need to see registration changes even when the
      // previous worker still controls another open window.
      try{
        const manifest=await fetch(key,{cache:'no-cache'});
        if(manifest.ok)return manifest;
      }catch{/* Offline launch uses the verified release. */}
    }
    const hit=await cache.match(key);
    if(hit)return hit;
    const fresh=await fetch(key,{integrity:assets[urls.get(key)]});
    await cache.put(key,fresh.clone());
    return fresh;
  })());
});

self.addEventListener('message',event=>{
  if(event.data?.type==='receive-document' && event.source?.url?.startsWith(scope) && event.ports[0]){
    if(!/^[a-f0-9-]{36}$/.test(event.data.id)){event.ports[0].postMessage({error:'expired'});return;}
    const item=pending.get(event.data.id);
    if(item){event.ports[0].postMessage(item.data);item.finish();return;}
    event.waitUntil(inbox(event.data.id).then(
      data=>event.ports[0].postMessage(data||{error:'expired'}),
      ()=>event.ports[0].postMessage({error:'expired'})
    ));
    return;
  }
  if(event.data!=='offline-check')return;
  event.waitUntil(inbox().catch(()=>{}));
  event.waitUntil((async()=>{
    const cache=await caches.open(cacheName);
    const saved=new Set((await cache.keys()).map(request=>request.url));
    const missing=[...urls.keys()].filter(url=>urls.get(url)!=='inkjet.wasm'&&!saved.has(url));
    try{
      for(let i=0;i<missing.length;i+=12)
        await cache.addAll(missing.slice(i,i+12).map(url=>new Request(url,{integrity:assets[urls.get(url)]})));
      event.ports[0].postMessage(true);
    }catch{event.ports[0].postMessage(false);}
  })());
});
