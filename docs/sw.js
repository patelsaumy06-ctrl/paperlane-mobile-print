// SPDX-License-Identifier: GPL-2.0-only
importScripts('./offline-assets.js');
const scope=self.registration.scope;
const prefix='paperlane:'+scope+':';
const cacheName=prefix+version;
const urls=new Map(Object.keys(assets).map(name=>[new URL(name,scope).href,name]));

self.addEventListener('install',event=>event.waitUntil((async()=>{
  // Install only a complete release. A failed update leaves the active one intact.
  const cache=await caches.open(cacheName);
  const keys=[...urls.keys()];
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

self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||!request.url.startsWith(scope))return;
  const url=new URL(request.url);
  url.search='';url.hash='';
  const key=url.href===scope?new URL('index.html',scope).href:url.href;
  // Never cache user-selected files, blobs or unrelated requests.
  if(!urls.has(key))return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    const hit=await cache.match(key);
    if(hit)return hit;
    const fresh=await fetch(key,{integrity:assets[urls.get(key)]});
    await cache.put(key,fresh.clone());
    return fresh;
  })());
});

self.addEventListener('message',event=>{
  if(event.data!=='offline-check')return;
  event.waitUntil((async()=>{
    const cache=await caches.open(cacheName);
    const saved=new Set((await cache.keys()).map(request=>request.url));
    const missing=[...urls.keys()].filter(url=>!saved.has(url));
    try{
      for(let i=0;i<missing.length;i+=12)
        await cache.addAll(missing.slice(i,i+12).map(url=>new Request(url,{integrity:assets[urls.get(url)]})));
      event.ports[0].postMessage(true);
    }catch{event.ports[0].postMessage(false);}
  })());
});
