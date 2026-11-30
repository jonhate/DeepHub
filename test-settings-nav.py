from pathlib import Path
import zipfile, os
from playwright.sync_api import sync_playwright
D=Path(__file__).resolve().parent
base=Path(os.environ.get('DH_BASE_APK',D.parent/'deephub-1.1.5-preview.apk'))
with zipfile.ZipFile(base) as z:
 css=z.read('assets/demo/static/css/main.27198ffe.css').decode()+'\n'+(D/'settings-nav.css').read_text()
labels=['供应商','用量统计','通用设置','数据管理']
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for width in [280,320,360,390,430,767,800]:
  page=browser.new_page(viewport={'width':width,'height':740})
  tabs=''.join(f'<button class="navItem-_85c1b" role="tab"><svg width="16" height="16"><circle cx="8" cy="8" r="6"/></svg>{label}</button>' for label in labels)
  page.set_content(f'<style>{css}</style><div class="overlay-_83af2"><div class="content-_83af2 dialog-_85c1b"><div>设置</div><div class="main-_83af2 dialogMain-_85c1b"><div role="tablist" class="navigation-_85c1b">{tabs}</div><div class="content-_85c1b" role="tabpanel"><div style="flex:none;height:1600px">长内容</div></div></div></div></div>')
  nav=page.get_by_role('tablist');panel=page.get_by_role('tabpanel');rect=nav.bounding_box();before=[]
  for tab in page.get_by_role('tab').all():
   b=tab.bounding_box();assert b['x']>=-0.5 and b['x']+b['width']<=width+0.5,(width,b);assert b['x']>=rect['x']-0.5 and b['x']+b['width']<=rect['x']+rect['width']+0.5,(width,b,rect);before.append(b)
  assert nav.evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
  panel.evaluate('(e)=>{e.scrollTop=400}');assert panel.evaluate('(e)=>e.scrollTop')>0
  assert [x.bounding_box() for x in page.get_by_role('tab').all()]==before
  print(f'PASS {width}px: all four visible, no horizontal scroll, fixed during content scroll')
  page.close()
 browser.close()
