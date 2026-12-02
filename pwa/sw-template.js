const PREFIX='deephub-pwa-static-', CACHE=PREFIX+'__VERSION__';
const ASSETS=__ASSETS__;
// Pages redirects index.html to the directory URL. Cache the canonical URL,
// never a followed redirect, for navigation responses (WebKit rejects them).
const SHELL=new URL('./',self.registration.scope).href;
const PRECACHE=ASSETS.map(a=>new URL(a,self.registration.scope).href===new URL('index.html',self.registration.scope).href?SHELL:a);
const URLS=new Set(PRECACHE.map(a=>new URL(a,self.registration.scope).href));
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(CACHE);
  const shell=await fetch(SHELL,{cache:'reload',redirect:'error'});
  if(!shell.ok||shell.redirected)throw Error('DeepHub shell must be a direct response');
  await c.addAll(PRECACHE.filter(a=>new URL(a,self.registration.scope).href!==SHELL));
  await c.put(SHELL,shell);
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);
  if(r.method!=='GET'||u.origin!==self.location.origin||r.headers.has('authorization'))return;
  if(r.mode==='navigate'){
    if(u.pathname!==new URL(SHELL).pathname)return;
    e.respondWith(caches.open(CACHE).then(c=>c.match(SHELL)).then(v=>v&&v.ok&&!v.redirected?v:fetch(r)));return;
  }
  if(URLS.has(u.href))e.respondWith(caches.open(CACHE).then(c=>c.match(r)).then(v=>v&&!v.redirected?v:fetch(r)));
});
