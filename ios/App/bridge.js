(() => {
  'use strict';
  const native = window.webkit?.messageHandlers?.deephub;
  if (!native) return;
  const post = m => native.postMessage(m);
  const baseFetch = window.fetch.bind(window), requests = new Map(), exports = new Map();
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
    if(e.kind==='exportAck'){
      const pending=exports.get(e.id);
      if(!pending)return;
      exports.delete(e.id);clearTimeout(pending.timer);
      if(e.ok)pending.resolve(e.path||true);else pending.reject(Error(e.message||'文件写入失败'));
      return;
    }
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
      catch(e){cleanup();reject(e);try{controller.error(e)}catch{}}
    });
  };
  // Match the exact event contract extracted from Android v1.2.3.
  let providerSettings=null;
  const activeChats=new Map();
  const result=(ok,message)=>JSON.stringify(message?{ok,message}:{ok});
  const emit=(requestId,type,rest={})=>window.__nativeEvent?.({requestId,type,...rest});
  function endpoint(base,resource){
    const u=new URL(String(base).trim());
    if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error('请输入有效 HTTPS Base URL');
    u.pathname=u.pathname.replace(/\/+$/,'').replace(/\/chat\/completions$/,'').replace(/\/models$/,'')+'/'+resource;
    return u.href;
  }
  async function apiError(response){
    let msg='HTTP '+response.status;
    try{const t=await response.text();const j=JSON.parse(t);if(typeof j.error?.message==='string')msg+=': '+j.error.message.slice(0,500);}catch{}
    return msg;
  }
  async function streamChat(settings,request,controller){
    const id=request.requestId;
    let terminal=false,usage,finishReason;
    const finish=(type,rest)=>{if(!terminal){terminal=true;activeChats.delete(id);emit(id,type,rest);}};
    try{
      const messages=Array.isArray(request.messages)?request.messages.slice():[];
      if(typeof request.systemPrompt==='string'&&request.systemPrompt.trim())messages.unshift({role:'system',content:request.systemPrompt});
      const payload={model:request.model||settings.model,messages,stream:true,stream_options:{include_usage:true}};
      const headers={Authorization:'Bearer '+settings.apiKey,'Content-Type':'application/json',Accept:'text/event-stream'};
      let response=await fetch(endpoint(settings.baseUrl,'chat/completions'),{method:'POST',headers,body:JSON.stringify(payload),signal:controller.signal});
      // Some compatible providers reject stream_options. Retry only on explicit HTTP 400 with that option named.
      if(response.status===400){const detail=await response.text();if(/stream_options/i.test(detail)){delete payload.stream_options;response=await fetch(endpoint(settings.baseUrl,'chat/completions'),{method:'POST',headers,body:JSON.stringify(payload),signal:controller.signal});}else{finish('error',{code:400,message:'HTTP 400: '+detail.slice(0,300)});return;}}
      if(!response.ok){finish('error',{code:response.status,message:await apiError(response)});return;}
      if(!response.body)throw Error('API 未返回流');
      const reader=response.body.getReader(),decoder=new TextDecoder();
      let buffer='',sseData=[],doneMarker=false;
      const consume=(line)=>{
        if(line.endsWith('\r'))line=line.slice(0,-1);
        if(line===''){
          if(!sseData.length)return;
          const raw=sseData.join('\n');sseData=[];
          if(raw.trim()==='[DONE]'){doneMarker=true;return;}
          const j=JSON.parse(raw);
          if(j.error)throw Error(String(j.error.message||'API 返回错误'));
          if(j.usage)usage=j.usage;
          const choice=j.choices?.[0];
          if(choice){
            const d=choice.delta||{};
            if(typeof d.reasoning_content==='string'&&d.reasoning_content)emit(id,'reasoning',{content:d.reasoning_content});
            else if(typeof d.reasoning==='string'&&d.reasoning)emit(id,'reasoning',{content:d.reasoning});
            if(typeof d.content==='string'&&d.content)emit(id,'delta',{content:d.content});
            if(choice.finish_reason)finishReason=choice.finish_reason;
          }
        }else if(line.startsWith('data:'))sseData.push(line.slice(5).replace(/^ /,''));
      };
      try{
        while(!doneMarker){
          const {value,done}=await reader.read();
          if(done){buffer+=decoder.decode();break;}
          buffer+=decoder.decode(value,{stream:true});
          let i;while((i=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,i);buffer=buffer.slice(i+1);consume(line);if(doneMarker)break;}
          if(buffer.length>4_000_000)throw Error('流事件过大');
        }
        if(!doneMarker){if(buffer)consume(buffer);consume('');}
      }finally{try{await reader.cancel()}catch{};reader.releaseLock();}
      if(controller.signal.aborted)finish('aborted');
      else if(!doneMarker&&!finishReason)finish('error',{message:'连接提前结束，未收到完整结束事件'});
      else if(finishReason==='content_filter')finish('error',{message:'服务端过滤了本次回答'});
      else finish('done',{usage,finishReason:finishReason||'stop'});
    }catch(e){finish(controller.signal.aborted||e.name==='AbortError'?'aborted':'error',{message:String(e.message||e)});}
    finally{activeChats.delete(id);}
  }
  window.AndroidBridge = {
    openExternal(url){post({kind:'external',url:String(url)});return result(true);},
    toast(message){notice(message);},
    saveSettings(raw){
      try{const p=JSON.parse(raw);endpoint(p.baseUrl,'models');if(typeof p.apiKey!=='string'||!p.apiKey.trim())throw Error('API Key 为空');providerSettings={apiKey:p.apiKey,baseUrl:p.baseUrl,model:p.model};return result(true);}
      catch(e){return result(false,e.message);}
    },
    sendChat(raw){
      try{const r=JSON.parse(raw);if(!providerSettings||typeof r.requestId!=='string'||!Array.isArray(r.messages)||!r.messages.length||activeChats.size)throw Error('请求无效或已有对话运行');const controller=new AbortController(),settings=providerSettings;providerSettings=null;activeChats.set(r.requestId,controller);void streamChat(settings,r,controller);return result(true);}
      catch(e){return result(false,e.message);}
    },
    abortChat(id){activeChats.get(id)?.abort();return result(true);},
    testConnection(id,raw){
      try{const p=JSON.parse(raw),url=endpoint(p.baseUrl,'models');if(typeof p.apiKey!=='string'||!p.apiKey.trim())throw Error('API Key 为空');const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),40000);
        void (async()=>{try{const r=await fetch(url,{headers:{Authorization:'Bearer '+p.apiKey,Accept:'application/json'},signal:controller.signal});if(!r.ok)throw Error(await apiError(r));const j=await r.json();if(!Array.isArray(j.data))throw Error('模型列表格式不兼容');emit(id,'testResult',{ok:true,models:j.data.map(m=>m.id).filter(x=>typeof x==='string')});}catch(e){emit(id,'testResult',{ok:false,message:String(e.message||e)});}finally{clearTimeout(timer);}})();return result(true);}
      catch(e){return result(false,e.message);}
    }
  };
  // Await native disk acknowledgement, sending small chunks to avoid giant WebKit messages.
  function exportCall(kind,fields){
    const id='x'+(++serial);
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{exports.delete(id);reject(Error('文件写入超时'));},30000);
      exports.set(id,{resolve,reject,timer});
      try{post({kind,id,...fields});}catch(e){clearTimeout(timer);exports.delete(id);reject(e);}
    });
  }
  window.DHExportFile=async function(name,blob){
    if(!(blob instanceof Blob)||!blob.size)throw Error('导出文件为空');
    if(blob.size>250_000_000)throw Error('文件超过当前 iOS 导出上限 250 MB');
    const transfer='f'+(++serial);
    try{
      await exportCall('exportBegin',{transfer,name:String(name),size:blob.size});
      for(let offset=0;offset<blob.size;offset+=262144){
        const data=new Uint8Array(await blob.slice(offset,offset+262144).arrayBuffer());
        await exportCall('exportChunk',{transfer,offset,body:to64(data)});
      }
      return await exportCall('exportEnd',{transfer});
    }catch(e){try{post({kind:'exportAbort',id:'x'+(++serial),transfer})}catch{};throw e;}
  };
  const originalClick=HTMLAnchorElement.prototype.click;
  async function exportAnchor(a) {
    try{const r=await baseFetch(a.href);await window.DHExportFile(a.download||'deephub-export.json',await r.blob());}
    catch(e){notice('导出失败：'+e.message);}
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
