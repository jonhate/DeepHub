import pathlib,zipfile,tempfile,threading,http.server,functools
from playwright.sync_api import sync_playwright
D=pathlib.Path(__file__).parent
with tempfile.TemporaryDirectory() as td:
 with zipfile.ZipFile(D/'unsigned.apk') as z:z.extractall(td)
 server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=td));threading.Thread(target=server.serve_forever,daemon=True).start()
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']); page=browser.new_page(viewport={'width':390,'height':844}); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  tag={'value':'v1.1.6'}; count={'value':0};
  def respond(route):
   count['value']+=1;route.fulfill(json={'tag_name':tag['value'],'body':'Test release','draft':False,'prerelease':False,'assets':[{'name':'deephub-1.1.6.apk','browser_download_url':'https://github.com/jonhate/DeepHub/releases/download/v1.1.6/deephub-1.1.6.apk'}]})
  page.route('https://api.github.com/repos/jonhate/DeepHub/releases/latest',respond)
  page.add_init_script('window.AndroidBridge={openExternal:u=>{window.__download=u;return JSON.stringify({ok:true})},toast:()=>{}};')
  page.goto(f'http://127.0.0.1:{server.server_port}/assets/demo/index.html');page.wait_for_function('window.DHUpdate && window.DHContext');page.wait_for_timeout(1000)
  print('BODY',page.locator('body').inner_text()[:600]);assert not errors,errors;assert page.locator('#root').inner_text().strip(); print('PASS original application rendered, no runtime error')
  assert page.evaluate('DHUpdate.newer("v1.2.0") && !DHUpdate.newer("v1.1.5") && !DHUpdate.newer("v1.1.4") && !DHUpdate.newer("v1.1.6-beta")');print('PASS strict release version comparison')
  page.evaluate('void DHUpdate.check(true)');page.get_by_text('发现新版本 v1.1.6').wait_for();page.get_by_role('button',name='稍后更新').click();assert page.evaluate('!window.__download');print('PASS later does not download')
  page.evaluate('void DHUpdate.check(true)');page.get_by_role('button',name='跳过此版本').click();assert page.evaluate('localStorage.getItem("deephub:update:skip")')=='v1.1.6';page.evaluate('DHUpdate.check(false)');assert not page.get_by_text('发现新版本 v1.1.6').count();print('PASS skip suppresses same automatic update')
  page.evaluate('void DHUpdate.check(true)');page.get_by_role('button',name='下载更新').click();assert page.evaluate('window.__download').endswith('/deephub-1.1.6.apk');print('PASS explicit download opens release asset')
  tag['value']='v1.1.5';page.evaluate('void DHUpdate.check(true)');page.get_by_text('当前已是最新正式版本（1.1.5）。').wait_for();page.get_by_role('button',name='关闭').click();print('PASS current version does not offer update')
  # Verify existing settings panel and additions. UI button may use aria-label depending on locale.
  print('buttons',page.get_by_role('button').all_text_contents()[:20]);print('settings buttons',page.locator('button').evaluate_all('(xs)=>xs.map(x=>({t:x.innerText,a:x.getAttribute("aria-label"),title:x.title})).slice(0,30)'))
  assert not errors,errors;browser.close()
 server.shutdown()
