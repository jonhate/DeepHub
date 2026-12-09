"""Verify the actual deployed HTTPS candidate using synthetic data."""
import hashlib, pathlib, sys, time, urllib.request, urllib.parse
from playwright.sync_api import sync_playwright
base=sys.argv[1].rstrip('/')+'/'
dist=pathlib.Path(sys.argv[2])
assert base.startswith('https://')
# Pages may acknowledge deployment before its canonical hostname converges.
# Retry the complete exact-hash check on the real URL; never accept stale assets.
def verify_assets():
    for name in ('index.html','sw.js','manifest.webmanifest','adapter.js','storage.js','static/js/main.4fc5bb07.js'):
        req=urllib.request.Request(urllib.parse.urljoin(base,name),headers={'Cache-Control':'no-cache','User-Agent':'Mozilla/5.0 DeepHubReleaseCheck'})
        with urllib.request.urlopen(req,timeout=30) as r:
            assert r.status==200
            actual=hashlib.sha256(r.read()).hexdigest()
            expected=hashlib.sha256((dist/name).read_bytes()).hexdigest()
            assert actual==expected,(name,actual,expected)
            if name=='index.html':
                assert r.geturl()==base,(r.geturl(),base)
for attempt in range(7):
    try:
        verify_assets()
        break
    except (AssertionError, OSError) as exc:
        print('DEPLOYED ASSET CHECK',attempt+1,base,str(exc),flush=True)
        if attempt==6:
            raise
        time.sleep(10)
print('PASS deployed asset hashes',flush=True)
with sync_playwright() as p:
    for engine in (p.chromium,p.webkit):
        browser=engine.launch()
        ctx=browser.new_context(viewport={'width':390,'height':844})
        page=ctx.new_page()
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base,wait_until='load',timeout=45000)
        page.wait_for_function("window.DHPWAStorage && document.querySelector('#root')?.innerText.trim()",timeout=45000)
        page.wait_for_function("navigator.serviceWorker.controller!==null",timeout=45000)
        assert page.evaluate("""async()=>{const keys=(await caches.keys()).filter(k=>k.startsWith('deephub-pwa-static-'));if(keys.length!==1)return false;const c=await caches.open(keys[0]);const v=await c.match(location.href);return !!v&&v.ok&&!v.redirected}""")
        page.evaluate("localStorage.setItem('__release_smoke','ok')")
        page.reload(wait_until='load')
        page.wait_for_function("window.DHPWAStorage && localStorage.getItem('__release_smoke')==='ok' && document.querySelector('#root')?.innerText.trim()")
        ctx.set_offline(True)
        page.reload(wait_until='load')
        page.wait_for_function("window.DHPWAStorage && document.querySelector('#root')?.innerText.trim()")
        assert not errors,errors
        print('PASS',engine.name,'live controlled reload, storage, offline shell',flush=True)
        ctx.close()
        browser.close()
