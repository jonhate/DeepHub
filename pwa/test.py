import functools,http.server,json,pathlib,threading,tempfile
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parent/'dist'
mount=tempfile.TemporaryDirectory(); (pathlib.Path(mount.name)/'DeepHub').symlink_to(ROOT,target_is_directory=True)
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=mount.name))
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
    context.set_offline(True);page.reload(wait_until='load');page.wait_for_function("document.querySelector('#root')?.innerText.trim()",timeout=30000)
    print('PASS',engine.name,'offline application shell')
    context.set_offline(False);page.screenshot(path=str(ROOT.parent/f'pwa-{engine.name}.png'))
    browser.close()
server.shutdown()
