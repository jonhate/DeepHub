const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const messages=[];
global.window=global;
global.location={href:'deephub://localhost/index.html',origin:'deephub://localhost'};
global.HTMLAnchorElement=class {click(){}};
global.document={addEventListener(){},createElement(){return {style:{},remove(){}}},body:{append(){}}};
global.webkit={messageHandlers:{deephub:{postMessage:m=>messages.push(m)}}};
vm.runInThisContext(fs.readFileSync(__dirname+'/App/bridge.js','utf8'));
const tick=()=>new Promise(r=>setImmediate(r));
async function request(url,init){
 const pending=fetch(url,init);
 for(let i=0;i<20&&!messages.some(m=>m.kind==='fetch');i++)await tick();
 const m=messages.shift();assert.equal(m.kind,'fetch');return {pending,m};
}
(async()=>{
 const a=await request('https://api.example.com/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer TEST-ONLY','Content-Type':'application/json'},body:'{"stream":true}'});
 assert.equal(a.m.method,'POST');assert.equal(a.m.headers.authorization,'Bearer TEST-ONLY');
 assert.equal(Buffer.from(a.m.body,'base64').toString(),'{"stream":true}');
 __DHNativeEvent({id:a.m.id,kind:'response',status:200,headers:{'content-type':'text/event-stream'}});
 const response=await a.pending;assert.equal(response.status,200);
 const reader=response.body.getReader();
 const text='data: 中文🙂\n\n',bytes=Buffer.from(text);
 __DHNativeEvent({id:a.m.id,kind:'chunk',data:bytes.subarray(0,8).toString('base64')});
 __DHNativeEvent({id:a.m.id,kind:'chunk',data:bytes.subarray(8).toString('base64')});
 __DHNativeEvent({id:a.m.id,kind:'end'});
 const out=[];for(;;){const {value,done}=await reader.read();if(done)break;out.push(value)}
 assert.equal(Buffer.concat(out).toString(),text);console.log('PASS exact UTF-8 streaming bytes and request encoding');
 const b=await request('https://api.example.com/error');__DHNativeEvent({id:b.m.id,kind:'response',status:401,headers:{}});
 const br=await b.pending;assert.equal(br.ok,false);__DHNativeEvent({id:b.m.id,kind:'chunk',data:Buffer.from('unauthorized').toString('base64')});__DHNativeEvent({id:b.m.id,kind:'end'});assert.equal(await br.text(),'unauthorized');console.log('PASS HTTP error returned without hiding body');
 const controller=new AbortController();const c=await request('https://api.example.com/slow',{signal:controller.signal});controller.abort();await assert.rejects(c.pending,{name:'AbortError'});assert.deepEqual(messages.shift(),{kind:'abort',id:c.m.id});console.log('PASS abort before response');
 const d=await request('https://api.example.com/disconnect');__DHNativeEvent({id:d.m.id,kind:'response',status:200,headers:{}});const dr=(await d.pending).body.getReader();__DHNativeEvent({id:d.m.id,kind:'error',message:'offline'});await assert.rejects(dr.read(),/offline/);console.log('PASS network failure after response');
 const e=await request('https://api.example.com/offline');const rejection=assert.rejects(e.pending,/offline/);__DHNativeEvent({id:e.m.id,kind:'error',message:'offline'});await rejection;console.log('PASS network failure before response');
 assert.equal(JSON.parse(AndroidBridge.openExternal('https://example.com')).ok,true);assert.equal(messages.shift().kind,'external');console.log('PASS external link bridge');
 const events=[];global.__nativeEvent=e=>events.push(e);
 assert.equal(JSON.parse(AndroidBridge.saveSettings(JSON.stringify({baseUrl:'https://api.example.com/v1',apiKey:'TEST-ONLY',model:'test'}))).ok,true);
 assert.equal(JSON.parse(AndroidBridge.sendChat(JSON.stringify({requestId:'chat1',messages:[{role:'user',content:'你好'}],model:'test'}))).ok,true);
 for(let i=0;i<20&&!messages.length;i++)await tick();
 const cm=messages.shift();assert.equal(cm.url,'https://api.example.com/v1/chat/completions');assert.equal(JSON.parse(Buffer.from(cm.body,'base64')).model,'test');
 __DHNativeEvent({id:cm.id,kind:'response',status:200,headers:{'content-type':'text/event-stream'}});
 const stream='data: {"choices":[{"delta":{"reasoning_content":"思考"}}]}\n\ndata: {"choices":[{"delta":{"content":"你好"},"finish_reason":"stop"}]}\n\ndata: {"choices":[],"usage":{"prompt_tokens":2,"completion_tokens":3}}\n\ndata: [DONE]\n\n';
 const raw=Buffer.from(stream);for(let i=0;i<raw.length;i+=7)__DHNativeEvent({id:cm.id,kind:'chunk',data:raw.subarray(i,i+7).toString('base64')});
 __DHNativeEvent({id:cm.id,kind:'end'});for(let i=0;i<30&&!events.some(e=>e.type==='done');i++)await tick();
 assert.deepEqual(events.filter(e=>e.type==='delta'||e.type==='reasoning').map(e=>[e.type,e.content]),[['reasoning','思考'],['delta','你好']]);assert.equal(events.find(e=>e.type==='done').usage.completion_tokens,3);console.log('PASS original Android-compatible chat event contract');
 // reader cancellation after [DONE] may enqueue native abort only if transport not already closed.
 messages.length=0;events.length=0;
 assert.equal(JSON.parse(AndroidBridge.testConnection('test1',JSON.stringify({baseUrl:'https://api.example.com/v1/',apiKey:'TEST-ONLY'}))).ok,true);
 for(let i=0;i<20&&!messages.length;i++)await tick();
 const tm=messages.shift();assert.equal(tm.url,'https://api.example.com/v1/models');
 __DHNativeEvent({id:tm.id,kind:'response',status:200,headers:{}});
 __DHNativeEvent({id:tm.id,kind:'chunk',data:Buffer.from('{"data":[{"id":"test-model"}]}').toString('base64')});__DHNativeEvent({id:tm.id,kind:'end'});
 for(let i=0;i<30&&!events.length;i++)await tick();
 assert.deepEqual(events[0],{requestId:'test1',type:'testResult',ok:true,models:['test-model']});console.log('PASS original provider connection test contract');
 messages.length=0;
 const data=Buffer.alloc(600000,23), pending=DHExportFile('backup.zip',new Blob([data]));
 const chunks=[];let finished=false;
 for(let i=0;i<100&&!finished;i++){
   if(!messages.length){await tick();continue;}
   const m=messages.shift();
   if(m.kind==='exportBegin'){assert.equal(m.size,data.length);assert.equal(m.name,'backup.zip');}
   else if(m.kind==='exportChunk'){assert.equal(m.offset,chunks.reduce((n,b)=>n+b.length,0));chunks.push(Buffer.from(m.body,'base64'));}
   else if(m.kind==='exportEnd'){finished=true;}
   else throw Error(m.kind);
   __DHNativeEvent({kind:'exportAck',id:m.id,ok:true,path:finished?'DeepHub/Exports/backup.zip':''});
 }
 assert.equal(await pending,'DeepHub/Exports/backup.zip');assert.deepEqual(Buffer.concat(chunks),data);assert.equal(chunks.length,3);console.log('PASS chunked export content and native acknowledgement');
 const fail=DHExportFile('failure.zip',new Blob(['test']));
 const rejected=assert.rejects(fail,/disk full/);
 await tick();const m=messages.shift();assert.equal(m.kind,'exportBegin');__DHNativeEvent({kind:'exportAck',id:m.id,ok:false,message:'disk full'});
 await rejected;assert.equal(messages.shift().kind,'exportAbort');console.log('PASS failed export is not reported as success');


})().catch(e=>{console.error(e);process.exitCode=1});
