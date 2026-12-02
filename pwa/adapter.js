(()=>{'use strict';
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
    }catch(e){finish(controller.signal.aborted||e.name==='AbortError'?'aborted':'error',{message:(e instanceof TypeError?'网络或跨域限制：请确认供应商支持浏览器 HTTPS/CORS 访问。':String(e.message||e))});}
    finally{activeChats.delete(id);}
  }
  window.AndroidBridge = {
    openExternal(url){const u=new URL(url,location.href);if(u.protocol==='https:')window.open(u.href,'_blank','noopener,noreferrer');return result(true);},
    toast(message){const e=document.createElement('div');e.textContent=String(message);e.style.cssText='position:fixed;bottom:20px;left:12px;right:12px;background:#333;color:#fff;padding:12px;border-radius:8px;z-index:2147483647;text-align:center';document.body.append(e);setTimeout(()=>e.remove(),2500);},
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

})();
