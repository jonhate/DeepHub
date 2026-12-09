import functools,http.server,pathlib,threading,tempfile
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parent/'dist'
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=ROOT))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
with sync_playwright() as p:
 for engine in [p.chromium,p.webkit]:
  with tempfile.TemporaryDirectory() as profile:
   context=engine.launch_persistent_context(profile,headless=True,viewport={'width':390,'height':844})
   page=context.pages[0];page.goto(url);page.wait_for_function("window.DHPWAStorage && document.querySelector('#root')?.innerText.trim()")
   # Exercise the exact production database name, version and schema, not a separate toy database.
   counts=page.evaluate("DHPWAStorage.appCounts()");assert counts['sessions']==0,counts
   page.evaluate("""async()=>{
    const db=await new Promise((r,j)=>{let q=indexedDB.open('chat-demo',11);q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});
    const t=db.transaction(['sessions','sessionSummaries'],'readwrite');
    const s=t.objectStore('sessions'),i=t.objectStore('sessionSummaries');
    // Synthetic stress records: 100 sessions × 1000 messages. Not a valid exported archive fixture.
    for(let k=0;k<100;k++){const id='stress-'+k;s.put({id,messages:Array.from({length:1000},(_,m)=>({id:id+'-'+m,role:m%2?'assistant':'user',content:'message '+m+' '+ '中'.repeat(100)}))});i.put({id,fileIds:[]});}
    await new Promise((r,j)=>{t.oncomplete=r;t.onabort=()=>j(t.error);});db.close();
   }""")
   assert page.evaluate("DHPWAStorage.appCounts()")['sessions']==100
   print('PASS',engine.name,'real DB schema: 100000 synthetic messages transaction committed',flush=True)
   page.evaluate("""async()=>{
    const db=await new Promise((r,j)=>{const q=indexedDB.open('chat-demo',11);q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});
    const t=db.transaction(['sessions','sessionSummaries'],'readwrite');
    const p=new Promise(r=>t.onabort=r);t.objectStore('sessions').clear();t.objectStore('sessionSummaries').clear();t.abort();await p;db.close();
   }""")
   assert page.evaluate("DHPWAStorage.appCounts()")['sessions']==100
   print('PASS',engine.name,'aborted write preserves original records',flush=True)
   # Force exactly the observed Blob storage error to exercise the fallback
   # even on engines/profiles where legacy Blob writes normally succeed.
   compatibility=page.evaluate("""async()=>{
    const d=window.DHPWAStorage, original=IDBObjectStore.prototype.put;
    const fixture=new Blob([Uint8Array.from([80,75,3,4,1,2,3,4])],{type:'application/zip'});
    const legacy=await d.save(fixture,'compatibility-baseline');
    const old=await d.verified(legacy.id);
    let forced=0, next;
    IDBObjectStore.prototype.put=function(value,...args){
      if(this.name==='archives'&&value.blob instanceof Blob){
       forced++;
       throw new DOMException('Error preparing Blob/File data to be stored in object store','UnknownError');
      }
      return original.call(this,value,...args);
    };
    try{next=await d.save(fixture,'forced-arraybuffer');}
    finally{IDBObjectStore.prototype.put=original;}
    const rows=await d.list(), v=await d.verified(next.id), prior=await d.verified(legacy.id);
    const db=await new Promise((r,j)=>{const q=indexedDB.open('deephub-pwa-snapshots-v1',1);q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});
    let stored;
    try{stored=await new Promise((r,j)=>{const q=db.transaction('archives').objectStore('archives').get(next.id);q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});}
    finally{db.close();}
    const before=rows.map(x=>x.id).sort();
    IDBObjectStore.prototype.put=function(value,...args){
      if(this.name==='archives')throw new DOMException('injected quota','QuotaExceededError');
      return original.call(this,value,...args);
    };
    let rejected=false;
    try{await d.save(fixture,'quota-test');}catch(e){rejected=e.name==='QuotaExceededError';}
    finally{IDBObjectStore.prototype.put=original;}
    return {forced,encoding:stored.encoding,buffer:stored.payload instanceof ArrayBuffer,oldBlob:old.blob instanceof Blob,legacyEncoding:old.encoding||'blob',newBlob:v.blob instanceof Blob,identical:v.sha256===prior.sha256&&v.sha256===await d.hash(fixture),rejected,preserved:JSON.stringify(before)===JSON.stringify((await d.list()).map(x=>x.id).sort())};
   }""")
   assert compatibility['forced']==1 and compatibility['encoding']=='arraybuffer-v1' and compatibility['buffer'] and compatibility['oldBlob'] and compatibility['newBlob'] and compatibility['identical'] and compatibility['rejected'] and compatibility['preserved'],compatibility
   if engine.name=='chromium':assert compatibility['legacyEncoding']=='blob',compatibility
   print('PASS',engine.name,'legacy snapshot read, forced ArrayBuffer fallback, hash and quota rollback',compatibility,flush=True)
   # This tests the snapshot transport/hash with synthetic bytes, not app ZIP semantic validity.
   result=page.evaluate("""async()=>{
      const sizes=[10,50,100], out=[];
      for(const mb of sizes){const blob=new Blob([new Uint8Array(mb*1024*1024).fill(mb)],{type:'application/zip'});const r=await DHPWAStorage.save(blob,'stress');const v=await DHPWAStorage.verified(r.id);out.push([v.bytes,v.sha256===r.sha256]);}
      return {out,count:(await DHPWAStorage.list()).length};
   }""")
   assert result['out']==[[10*1024*1024,True],[50*1024*1024,True],[100*1024*1024,True]],result
   assert result['count']==2,result
   print('PASS',engine.name,'10/50/100 MiB snapshot and SHA-256 round trip; retains two versions',flush=True)
   # Remove malformed synthetic records before reloading the actual application UI.
   page.evaluate("""async()=>{
    const db=await new Promise((r,j)=>{const q=indexedDB.open('chat-demo',11);q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});
    const t=db.transaction(['sessions','sessionSummaries'],'readwrite');
    t.objectStore('sessions').clear();t.objectStore('sessionSummaries').clear();await new Promise((r,j)=>{t.oncomplete=r;t.onabort=()=>j(t.error)});db.close();
   }""")
   context.close()
   context=engine.launch_persistent_context(profile,headless=True)
   page=context.pages[0];page.goto(url);page.wait_for_function("window.DHPWAStorage")
   assert page.evaluate("(async()=>{const rows=await DHPWAStorage.list();return rows.length===2&&(await DHPWAStorage.verified(rows[0].id)).bytes===100*1024*1024})()")
   print('PASS',engine.name,'snapshot survives browser process restart',flush=True)
   context.close()
server.shutdown()
