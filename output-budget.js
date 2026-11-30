/* DeepHub 1.1.8: preserve all request messages; bound output for long native requests. */
(function(root){'use strict';
const CAP=8192, MARGIN=1024, MIN=1024;
function initial(t){
 if(t.max_tokens!=null)return t;
 const size=JSON.stringify(t.messages||[]).length+String(t.system||'').length;
 return size>=160000?{...t,max_tokens:CAP}:t;
}
function retry(t,error){
 const s=String(error?.message||error||'');
 const m=s.match(/maximum context length is\s+([\d,]+)\s+tokens[\s\S]*?\(\s*([\d,]+)\s+in the messages\s*,\s*([\d,]+)\s+in the completion/i);
 if(!m)return null;
 const [limit,input,requested]=m.slice(1).map(x=>Number(x.replace(/,/g,'')));
 const cap=Math.min(CAP,limit-input-MARGIN,requested-MARGIN,Number(t.max_tokens??Infinity)-1);
 if(!Number.isSafeInteger(cap)||cap<MIN)return null;
 return {...t,max_tokens:cap};
}
async function* stream(t,send,signal,notice=()=>{}){
 let req=initial(t),started=false;
 try{for await(const event of send(req)){started=true;yield event;}return;}
 catch(e){signal?.throwIfAborted();const next=!started&&retry(req,e);if(!next)throw e;req=next;notice('已自动降低输出预算，保留全部历史并重试');}
 signal?.throwIfAborted();yield*send(req);
}
root.DHOutputBudget={initial,retry,stream};
})(typeof window==='undefined'?globalThis:window);
