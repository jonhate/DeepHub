const PREFIX='deephub-pwa-static-', CACHE=PREFIX+'__VERSION__';
const ASSETS=__ASSETS__;
const URLS=new Set(ASSETS.map(a=>new URL(a,self.registration.scope).href));
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS))));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);
  if(r.method!=='GET'||u.origin!==self.location.origin||r.headers.has('authorization'))return;
  if(r.mode==='navigate'){
    if(u.pathname!==new URL(self.registration.scope).pathname&&u.pathname!==new URL('index.html',self.registration.scope).pathname)return;
    e.respondWith(caches.open(CACHE).then(c=>c.match(new URL('index.html',self.registration.scope).href)).then(v=>v||fetch(r)));return;
  }
  if(URLS.has(u.href))e.respondWith(caches.open(CACHE).then(c=>c.match(r)).then(v=>v||fetch(r)));
});
