import functools,http.server,json,pathlib,threading,tempfile,time,re
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parent/'dist'

class PagesRedirectHandler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        # Cloudflare Pages canonicalizes index.html to its parent directory.
        if self.path.split('?',1)[0]=='/DeepHub/index.html':
            self.send_response(308)
            self.send_header('Location','/DeepHub/')
            self.end_headers()
            return
        return super().do_GET()
mount=tempfile.TemporaryDirectory(); (pathlib.Path(mount.name)/'DeepHub').symlink_to(ROOT,target_is_directory=True)
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(PagesRedirectHandler,directory=mount.name))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/DeepHub/'
with sync_playwright() as p:
 for engine in [p.chromium,p.webkit]:
    browser=engine.launch()
    context=browser.new_context(viewport={'width':390,'height':844})
    page=context.new_page(); errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(url)
    page.wait_for_function("document.querySelector('#root')?.innerText.trim() && window.DHContext && window.DHUpdate && window.AndroidBridge",timeout=30000)
    print('ROOT',engine.name,page.locator('#root').inner_text()[:400])
    assert not errors,errors
    # The desktop media query widens the existing layout; no mobile overrides.
    def layout_width():
        return page.evaluate("""() => {
          const el=document.querySelector('.welcome-_1f155');
          return el ? el.getBoundingClientRect().width : 0;
        }""")
    mobile_rule=page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--message-list-max-width').trim()")
    assert mobile_rule=='712px',mobile_rule
    widths=[]
    for screen_width in (1024,1440,1920):
        page.set_viewport_size({'width':screen_width,'height':900})
        page.wait_for_function("matchMedia('(min-width: 768px) and (hover: hover) and (pointer: fine)').matches")
        page.wait_for_function("getComputedStyle(document.documentElement).getPropertyValue('--message-list-max-width').includes('1280px')")
        page.wait_for_function("document.querySelector('.welcome-_1f155')?.getBoundingClientRect().width>0")
        widths.append(layout_width())
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert widths[0]<widths[1] and widths[1]<=widths[2] and widths[2]>840,widths
    page.set_viewport_size({'width':390,'height':844})
    page.wait_for_function("getComputedStyle(document.documentElement).getPropertyValue('--message-list-max-width').trim()==='712px'")
    print('PASS',engine.name,'desktop responsive widths and original mobile breakpoint',widths)
    assert page.evaluate("""async()=>{
      localStorage.setItem('__test','yes');const a=localStorage.getItem('__test')==='yes';localStorage.removeItem('__test');
      const b=await new Promise((res,rej)=>{const r=indexedDB.open('__pwa_test',1);r.onupgradeneeded=()=>r.result.createObjectStore('test');r.onerror=()=>rej(r.error);r.onsuccess=()=>{const d=r.result,t=d.transaction('test','readwrite'),s=t.objectStore('test');s.put('ok','k');const g=s.get('k');t.oncomplete=()=>{d.close();indexedDB.deleteDatabase('__pwa_test');res(g.result==='ok')};t.onerror=()=>rej(t.error);};});return a&&b;
    }""")
    print('PASS',engine.name,'real UI and local storage + IndexedDB')
    # Mock provider, no actual credentials or customer data.
    page.route('https://mock.deephub.invalid/**',lambda route:route.fulfill(status=200,headers={'access-control-allow-origin':'*','content-type':'application/json'},body='{"data":[{"id":"demo"}]}') if route.request.url.endswith('/models') else route.fulfill(status=200,headers={'access-control-allow-origin':'*','content-type':'text/event-stream'},body='data: {"choices":[{"delta":{"reasoning_content":"思考"}}]}\n\ndata: {"choices":[{"delta":{"content":"你好"},"finish_reason":"stop"}]}\n\ndata: {"choices":[],"usage":{"prompt_tokens":2,"completion_tokens":3}}\n\ndata: [DONE]\n\n'))
    page.evaluate("""()=>{window.events=[];window.__nativeEvent=e=>events.push(e);const s=JSON.stringify({apiKey:'TEST-ONLY',baseUrl:'https://mock.deephub.invalid/v1',model:'demo'});AndroidBridge.testConnection('test',s);AndroidBridge.saveSettings(s);AndroidBridge.sendChat(JSON.stringify({requestId:'chat',messages:[{role:'user',content:'hello'}],model:'demo'}));}""")
    page.wait_for_function("events.some(e=>e.type==='testResult') && events.some(e=>['done','error','aborted'].includes(e.type)&&e.requestId==='chat')")
    events=page.evaluate('events')
    assert any(e.get('ok') and e.get('models')==['demo'] for e in events),events
    assert any(e.get('type')=='delta' and e.get('content')=='你好' for e in events),events
    assert any(e.get('type')=='done' and e.get('usage',{}).get('completion_tokens')==3 for e in events),events
    print('PASS',engine.name,'mock provider model list, streaming and token usage')
    page.wait_for_function("navigator.serviceWorker.controller!==null",timeout=45000)
    assert page.evaluate("""async()=>{const k=(await caches.keys()).filter(k=>k.startsWith('deephub-pwa-static-'));if(k.length!==1)return false;const c=await caches.open(k[0]);const r=await c.match(location.href);return !!r&&r.ok&&!r.redirected&&!(await c.match(new URL('index.html',location.href)));}"""),'canonical shell cache'
    page.reload(wait_until='load')
    page.wait_for_function("document.querySelector('#root')?.innerText.trim()")
    assert not errors,errors
    print('PASS',engine.name,'Cloudflare redirect-compatible controlled reload')
    context.set_offline(True);page.reload(wait_until='load');page.wait_for_function("document.querySelector('#root')?.innerText.trim()",timeout=30000)
    print('PASS',engine.name,'offline application shell')
    context.set_offline(False);page.screenshot(path=str(ROOT.parent/f'pwa-{engine.name}.png'))
    browser.close()
server.shutdown()


# E2E acceptance of original UI and original ZIP exporter/importer.
# All model traffic is mocked; no real API key or customer data.
import base64, zipfile, io, hashlib
mount=tempfile.TemporaryDirectory()
(pathlib.Path(mount.name)/'DeepHub').symlink_to(ROOT,target_is_directory=True)
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=mount.name))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/DeepHub/'
def click(page,names):
    for name in names:
        for loc in [page.get_by_role('button',name=name,exact=True),page.get_by_text(name,exact=True),page.locator('[aria-label="'+name+'"]')]:
            for item in loc.all():
                if item.is_visible():
                    item.click(timeout=5000)
                    return
    raise AssertionError('Could not click '+str(names)+'; '+page.locator('body').inner_text()[:1200])
def settings(page):
    if page.get_by_text('自定义',exact=True).first.is_visible() or page.get_by_text('数据安全与备份',exact=True).first.is_visible():
        return
    click(page,['Open sidebar','打开侧栏','打开边栏'])
    click(page,['Settings','设置'])
def data_tab(page):
    settings(page)
    click(page,['Data','数据管理'])
    page.get_by_text('数据安全与备份',exact=True).wait_for()
def provider(route):
    if route.request.url.endswith('/models'):
        route.fulfill(json={'data':[{'id':'test-model'}]},headers={'access-control-allow-origin':'*'})
    else:
        route.fulfill(status=200,headers={'access-control-allow-origin':'*','content-type':'text/event-stream'},body='data: {"choices":[{"delta":{"content":"DH-ROUNDTRIP-ANSWER"},"finish_reason":"stop"}]}\n\ndata: {"choices":[],"usage":{"prompt_tokens":8,"completion_tokens":4}}\n\ndata: [DONE]\n\n')
def app_db(page):
    return page.evaluate("""async()=>{
        const db=await new Promise((r,j)=>{const q=indexedDB.open('chat-demo',11);q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});
        const rows=await new Promise((r,j)=>{const q=db.transaction('sessions').objectStore('sessions').getAll();q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});
        db.close();return rows;
    }""")
# wait_for_function can accept a Promise object as truthy before its boolean
# result settles. Poll resolved counts explicitly; never treat an unfinished
# import as successful or reload while its progress dialog is still visible.
def wait_counts(page, expected, timeout=30000):
    deadline=time.monotonic()+timeout/1000
    last=None
    while time.monotonic()<deadline:
        last=page.evaluate("DHPWAStorage.appCounts()")
        if all(last.get(k)==v for k,v in expected.items()):
            return last
        page.wait_for_timeout(100)
    raise AssertionError(f"Database counts did not settle: expected {expected}, actual {last}")
def wait_import(page):
    wait_counts(page,{'sessions':1,'sessionSummaries':1,'sessionsStaging':0,'filesStaging':0},timeout=60000)
    page.get_by_text(re.compile(r'^(Importing chat history|正在导入聊天记录|正在导入对话历史)$',re.I)).wait_for(state='hidden',timeout=60000)
    wait_counts(page,{'sessions':1,'sessionSummaries':1,'sessionsStaging':0,'filesStaging':0})
    rows=app_db(page)
    assert len(rows)==1 and 'DH-ROUNDTRIP-QUESTION' in json.dumps(rows) and 'DH-ROUNDTRIP-ANSWER' in json.dumps(rows),rows
    return rows
# Inspect all stores within one readonly transaction, without modifying data.
def import_diagnostics(page):
    return page.evaluate("""async()=>{
        const db=await new Promise((r,j)=>{const q=indexedDB.open('chat-demo',11);q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});
        try {
          const names=Array.from(db.objectStoreNames);
          const t=db.transaction(names,'readonly');
          const complete=new Promise((r,j)=>{t.oncomplete=r;t.onabort=()=>j(t.error);t.onerror=()=>{}});
          const req=q=>new Promise((r,j)=>{q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});
          const rows=await Promise.all(names.map(async name=>{
            const s=t.objectStore(name);
            const [count,keys,records]=await Promise.all([req(s.count()),req(s.getAllKeys()),req(s.getAll())]);
            const serialized=JSON.stringify(records);
            return [name,{count,keys,rows:records.length,question:serialized.includes('DH-ROUNDTRIP-QUESTION'),answer:serialized.includes('DH-ROUNDTRIP-ANSWER')}];
          }));
          await complete;
          return Object.fromEntries(rows);
        } finally {db.close();}
    }""")
with sync_playwright() as p:
 for engine in [p.chromium,p.webkit]:
    browser=engine.launch()
    ctx=browser.new_context(viewport={'width':390,'height':844},accept_downloads=True,service_workers='block')
    page=ctx.new_page()
    export_errors=[]
    page.on('console',lambda m:export_errors.append(m.text) if m.type in ('error','warning') else None)
    def capture_dialog(d):
        export_errors.append('dialog: '+d.message)
        d.dismiss()
    page.on('dialog',capture_dialog)
    page.route('https://mock.deephub.invalid/**',provider)
    page.goto(url)
    page.wait_for_function("window.DHPWAStorage && document.querySelector('#root')?.innerText.trim()")
    settings(page)
    click(page,['自定义'])
    for label,value in [('名称','PWA E2E provider'),('Base URL','https://mock.deephub.invalid/v1'),('API Key','TEST-ONLY'),('模型 ID','test-model')]:
        page.get_by_label(label,exact=True).fill(value)
    click(page,['保存并启用'])
    click(page,['Close','关闭'])
    editor=page.locator('textarea:visible').first
    editor.fill('DH-ROUNDTRIP-QUESTION')
    click(page,['Send','发送'])
    page.get_by_text('DH-ROUNDTRIP-ANSWER',exact=True).first.wait_for(timeout=30000)
    wait_counts(page,{'sessions':1,'sessionSummaries':1})
    original=app_db(page)
    assert len(original)==1 and 'DH-ROUNDTRIP-QUESTION' in json.dumps(original) and 'DH-ROUNDTRIP-ANSWER' in json.dumps(original),original
    print('PASS',engine.name,'actual provider settings UI, chat UI and persisted conversation',flush=True)
    data_tab(page)
    with page.expect_download(timeout=30000) as info:
        click(page,['Download','下载'])
    raw=pathlib.Path(info.value.path()).read_bytes()
    assert len(raw)>100 and zipfile.is_zipfile(io.BytesIO(raw))
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        assert z.testzip() is None
        assert all(b'TEST-ONLY' not in z.read(n) for n in z.namelist() if not n.endswith('/')), 'API key exported'
        entries=[z.read(n) for n in z.namelist() if not n.endswith('/')]
        markers={m.decode():any(m in entry for entry in entries) for m in (b'DH-ROUNDTRIP-QUESTION',b'DH-ROUNDTRIP-ANSWER')}
        print('IMPORT DIAGNOSTIC ZIP',engine.name,z.namelist(),markers,flush=True)
        assert all(markers.values()),'ZIP missing original conversation text'
    snapshots=page.evaluate("DHPWAStorage.list().then(rows=>rows.map(({blob,...meta})=>({...meta,blobType:typeof blob,blobSize:blob?.size})))")
    print('SNAPSHOT DIAGNOSTIC',engine.name,snapshots,export_errors,flush=True)
    if len(snapshots)!=1:
        probe=page.evaluate("""async data=>{
          try{
            const blob=new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'application/zip'});
            const result=await DHPWAStorage.save(blob,'diagnostic');
            const verified=await DHPWAStorage.verified(result.id);
            return {ok:true,bytes:verified.bytes,sha256:verified.sha256};
          }catch(e){return {ok:false,name:e.name,message:e.message,stack:e.stack}}
        }""",base64.b64encode(raw).decode())
        print('SNAPSHOT DIAGNOSTIC direct save',engine.name,probe,flush=True)
    assert len(snapshots)==1,(snapshots,export_errors)
    verified=page.evaluate("DHPWAStorage.verified("+json.dumps(snapshots[0]['id'])+").then(x=>({bytes:x.bytes,size:x.blob.size,sha256:x.sha256}))")
    assert verified=={'bytes':len(raw),'size':len(raw),'sha256':hashlib.sha256(raw).hexdigest()},verified
    # The original export status replaces its description (and backup button).
    # Reopen settings via a normal page reload, verifying data survives first.
    page.reload(wait_until='load')
    page.wait_for_function("window.DHPWAStorage && document.querySelector('#root')?.innerText.trim()")
    wait_counts(page,{'sessions':1,'sessionSummaries':1,'sessionsStaging':0,'filesStaging':0})
    assert app_db(page)==original,'history changed after export and reload'
    assert page.evaluate("DHPWAStorage.verified("+json.dumps(snapshots[0]['id'])+").then(x=>x.sha256)")==hashlib.sha256(raw).hexdigest(),'snapshot lost after reload'
    data_tab(page)
    page.get_by_role('button',name='数据安全与备份',exact=True).click()
    page.locator('#dh-storage-panel').get_by_role('button',name='校验并下载 ZIP',exact=True).first.wait_for(state='visible')
    with page.expect_download(timeout=30000) as local_info:
        page.get_by_role('button',name='校验并下载 ZIP',exact=True).first.click()
    assert pathlib.Path(local_info.value.path()).read_bytes()==raw,'snapshot download differs from original ZIP'
    page.locator('#dh-storage-panel').get_by_role('button',name='关闭',exact=True).click()
    assert page.evaluate("DHPWAStorage.beforeImport().then(x=>x&&x.counts.sessions===1)"),'actual pre-import exporter'
    page.evaluate("DHPWAStorage.setFactory(async()=>{throw Error('injected snapshot failure')})")
    assert page.evaluate("DHPWAStorage.beforeImport().then(()=>false,()=>true)")
    assert app_db(page)==original
    print('PASS',engine.name,'real ZIP export, no API key, snapshot and fail-closed pre-import',flush=True)
    fresh=browser.new_context(viewport={'width':390,'height':844})
    restore=fresh.new_page()
    import_errors=[]
    restore.on('pageerror',lambda e:import_errors.append(str(e)))
    restore.on('console',lambda m:import_errors.append(m.text) if m.type in ('error','warning') else None)
    restore.goto(url)
    restore.wait_for_function("window.DHPWAStorage && document.querySelector('#root')?.innerText.trim()")
    assert restore.evaluate("DHPWAStorage.appCounts().then(x=>x.sessions===0)")
    data_tab(restore)
    restore.locator('input[type=file][accept*=".zip"]').set_input_files({'name':'deepseek_data-test.zip','mimeType':'application/zip','buffer':raw})
    print('IMPORT DIAGNOSTIC before',engine.name,import_diagnostics(restore),flush=True)
    click(restore,['Import','确认导入'])
    try:
        restored=wait_import(restore)
    finally:
        print('IMPORT DIAGNOSTIC after',engine.name,import_diagnostics(restore),flush=True)
        print('IMPORT DIAGNOSTIC UI',restore.locator('body').inner_text()[:2000],flush=True)
        print('IMPORT DIAGNOSTIC errors',import_errors,flush=True)
    restore.reload()
    wait_counts(restore,{'sessions':1,'sessionSummaries':1})
    assert app_db(restore)==restored
    print('PASS',engine.name,'original ZIP importer round trip, fresh storage, reload',flush=True)
    fresh.close();ctx.close();browser.close()
    with tempfile.TemporaryDirectory() as profile:
        first=engine.launch_persistent_context(profile,headless=True,viewport={'width':390,'height':844})
        q=first.pages[0];q.goto(url)
        q.wait_for_function("window.DHReliability && document.querySelector('#root')?.innerText.trim()")
        settings(q);click(q,['自定义'])
        for label,value in [('名称','PERSISTENCE-PROBE'),('Base URL','https://mock.deephub.invalid/v1'),('API Key','TEST-RESTART-ONLY'),('模型 ID','test-model')]:
            q.get_by_label(label,exact=True).fill(value)
        click(q,['保存并启用'])
        assert q.evaluate("JSON.parse(localStorage.getItem('deephub:providers:v1')).providers.some(p=>p.name==='PERSISTENCE-PROBE'&&p.key==='TEST-RESTART-ONLY')")
        q.evaluate("DHReliability.write('chat-demo:api-key','TEST-NATIVE-RESTART')")
        data_tab(q)
        q.locator('input[type=file][accept*=".zip"]').set_input_files({'name':'deepseek_data-test.zip','mimeType':'application/zip','buffer':raw})
        click(q,['Import','确认导入'])
        before=wait_import(q)
        first.close()
        again=engine.launch_persistent_context(profile,headless=True,viewport={'width':390,'height':844})
        q=again.pages[0];q.goto(url)
        q.wait_for_function("window.DHReliability && document.querySelector('#root')?.innerText.trim()")
        assert app_db(q)==before
        assert q.evaluate("localStorage.getItem('chat-demo:api-key')==='TEST-NATIVE-RESTART' && JSON.parse(localStorage.getItem('deephub:providers:v1')).providers.some(p=>p.name==='PERSISTENCE-PROBE'&&p.key==='TEST-RESTART-ONLY')")
        assert q.evaluate("""()=>{const orig=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw new DOMException('injected','QuotaExceededError')};try{try{DHReliability.write('chat-demo:api-key','TEST-FAILED');return false}catch{return localStorage.getItem('chat-demo:api-key')==='TEST-NATIVE-RESTART' && !!document.querySelector('[data-dh-storage-warning]')}}finally{Storage.prototype.setItem=orig}}""")
        print('PASS',engine.name,'process restart retains actual history and provider; failed credential write is visible',flush=True)
        again.close()
server.shutdown()
