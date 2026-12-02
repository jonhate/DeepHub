(() => {
  'use strict';
  const native = window.webkit?.messageHandlers?.deephub;
  if (!native) return;
  const post = m => native.postMessage(m);
  const baseFetch = window.fetch.bind(window), requests = new Map();
  let serial = 0;
  const from64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  function to64(bytes) {
    let s = '';
    for(let i=0;i<bytes.length;i+=8192) s+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(s);
  }
  function notice(message) {
    const e = document.createElement('div');
    e.textContent = String(message); e.style.cssText='position:fixed;bottom:24px;left:12px;right:12px;padding:12px;background:#333;color:white;z-index:2147483647;border-radius:8px;text-align:center';
    document.body.append(e); setTimeout(()=>e.remove(),2400);
  }
  window.__DHNativeEvent = e => {
    if(e.kind==='notice'){notice(e.message);return;}
    const p=requests.get(e.id); if(!p)return;
    if(e.kind==='response'){
      p.started=true;
      try {p.resolve(new Response([204,205,304].includes(e.status)?null:p.stream,{status:e.status,headers:e.headers}));}
      catch(error){p.reject(error);p.cleanup();post({kind:'abort',id:e.id});}
    } else if(e.kind==='chunk'){try{p.controller.enqueue(from64(e.data));}catch{}}
    else if(e.kind==='end'){if(!p.started)p.reject(new Error('No HTTP response'));try{p.controller.close();}catch{}p.cleanup();}
    else if(e.kind==='error'){const error=new TypeError(e.message);if(!p.started)p.reject(error);else try{p.controller.error(error);}catch{}p.cleanup();}
  };
  window.fetch = async (input,init) => {
    const url = new URL(typeof input==='string'||input instanceof URL?input:input.url,location.href);
    if(url.protocol!=='https:' || url.origin===location.origin)return baseFetch(input,init);
    const request = new Request(input,init);
    if(request.signal.aborted)throw new DOMException('Aborted','AbortError');
    const id = 'r'+(++serial);
    const body = request.body ? to64(new Uint8Array(await request.arrayBuffer())) : null;
    return new Promise((resolve,reject)=>{
      let controller;
      const stream=new ReadableStream({start(c){controller=c;},cancel(){post({kind:'abort',id});cleanup();}});
      const abort=()=>{post({kind:'abort',id});const e=new DOMException('Aborted','AbortError');reject(e);try{controller.error(e);}catch{}cleanup();};
      const cleanup=()=>{requests.delete(id);request.signal.removeEventListener('abort',abort);};
      requests.set(id,{resolve,reject,controller,stream,cleanup,started:false});
      request.signal.addEventListener('abort',abort,{once:true});
      if(request.signal.aborted){abort();return;}
      try{post({kind:'fetch',id,url:url.href,method:request.method,headers:Object.fromEntries(request.headers.entries()),body});}
      catch(e){cleanup();reject(e);}
    });
  };
  window.AndroidBridge = {
    openExternal(url){post({kind:'external',url:String(url)});return JSON.stringify({ok:true});},
    toast(message){notice(message);}
  };
  // Capture explicit download anchors and share locally, not through a remote service.
  const originalClick=HTMLAnchorElement.prototype.click;
  async function exportAnchor(a) {
    try{
      const r=await baseFetch(a.href), bytes=new Uint8Array(await r.arrayBuffer());
      post({kind:'export',name:a.download||'deephub-export.json',body:to64(bytes)});
    }catch(e){notice('导出失败：'+e.message);}
  }
  HTMLAnchorElement.prototype.click=function(){
    if(this.download && /^(blob:|data:)/.test(this.href)){void exportAnchor(this);return;}
    return originalClick.call(this);
  };
  document.addEventListener('click',e=>{
    const a=e.target.closest?.('a[download]');
    if(a&&/^(blob:|data:)/.test(a.href)){e.preventDefault();void exportAnchor(a);}
  });
})();
