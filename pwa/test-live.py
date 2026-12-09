"""Verify the actual deployed HTTPS candidate using synthetic data."""
import hashlib, pathlib, re, sys, time, urllib.request, urllib.parse
from playwright.sync_api import Error as PlaywrightError, sync_playwright
base=sys.argv[1].rstrip('/')+'/'
dist=pathlib.Path(sys.argv[2])
assert base.startswith('https://')
# Pages may acknowledge deployment before its canonical hostname converges.
# Retry the complete exact-hash check on the real URL; never accept stale assets.
def verify_assets():
    for name in ('index.html','sw.js','manifest.webmanifest','adapter.js','storage.js','reliability.js','install.js','update.js','static/css/main.27198ffe.css','static/js/main.4fc5bb07.js'):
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
expected_cache=re.search(r"CACHE=PREFIX\+'([^']+)'",(dist/'sw.js').read_text())
assert expected_cache,'Missing service worker version'
expected_cache='deephub-pwa-static-'+expected_cache.group(1)

def browser_smoke(engine):
    browser=engine.launch()
    ctx=browser.new_context(viewport={'width':390,'height':844})
    page=ctx.new_page()
    errors=[]
    failed=[]
    stage='initial load'
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('requestfailed',lambda r:failed.append((r.url,r.failure)))
    try:
        page.goto(base,wait_until='load',timeout=45000)
        page.wait_for_function("window.DHPWAStorage && document.querySelector('#root')?.innerText.trim()",timeout=45000)
        stage='service worker activation'
        page.wait_for_function("navigator.serviceWorker.controller!==null",timeout=45000)
        assert page.evaluate("""async expected=>{const keys=(await caches.keys()).filter(k=>k.startsWith('deephub-pwa-static-'));if(keys.length!==1||keys[0]!==expected)return false;const c=await caches.open(expected);const v=await c.match(location.href);return !!v&&v.ok&&!v.redirected}""",expected_cache)
        stage='controlled reload'
        page.evaluate("localStorage.setItem('__release_smoke','ok')")
        page.reload(wait_until='load')
        page.wait_for_function("window.DHPWAStorage && localStorage.getItem('__release_smoke')==='ok' && document.querySelector('#root')?.innerText.trim()")
        stage='offline reload'
        ctx.set_offline(True)
        page.reload(wait_until='load')
        page.wait_for_function("window.DHPWAStorage && localStorage.getItem('__release_smoke')==='ok' && document.querySelector('#root')?.innerText.trim()")
        assert not errors,errors
        print('PASS',engine.name,'live controlled reload, storage, offline shell',flush=True)
    except (AssertionError,PlaywrightError):
        print('LIVE BROWSER FAILURE',base,engine.name,stage,'page errors',errors,'failed requests',failed,flush=True)
        try:
            print('LIVE STATE',page.evaluate("""async()=>({url:location.href,root:document.querySelector('#root')?.innerText.slice(0,500),storage:!!window.DHPWAStorage,controller:navigator.serviceWorker?.controller?.scriptURL,caches:await caches.keys()})"""),flush=True)
        except PlaywrightError as exc:
            print('LIVE STATE unavailable',str(exc),flush=True)
        raise
    finally:
        ctx.close()
        browser.close()

with sync_playwright() as p:
    for engine in (p.chromium,p.webkit):
        # A clean browser can still encounter an edge during a rolling update.
        # Repeat the entire smoke test, with a new browser and exact asset hashes.
        # Persistent failure is fatal and triggers the existing rollback.
        for attempt in range(3):
            try:
                browser_smoke(engine)
                break
            except (AssertionError,PlaywrightError):
                if attempt==2:
                    raise
                time.sleep(15)
                verify_assets()
