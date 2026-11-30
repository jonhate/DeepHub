"""Chromium integration harness with real APK CSS and actual gesture JS; not Android WebView."""
from pathlib import Path
import os, zipfile
from playwright.sync_api import sync_playwright
D=Path(__file__).resolve().parent
base=Path(os.environ.get('DH_BASE_APK',D.parent/'deephub-1.1.7.apk'))
with zipfile.ZipFile(base) as z: css=z.read('assets/demo/static/css/main.27198ffe.css').decode()
script=(D/'drawer-bidirectional.js').read_text()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':740},has_touch=True,is_mobile=True,device_scale_factor=1)
    page.set_content('<meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'</style><div style="position:relative;height:100vh" id="main"><button aria-label="打开边栏">打开</button><div id="body" style="height:600px">对话</div></div>')
    page.evaluate('''()=>{window.opened=false;window.clicks=0;window.lH={getState:()=>({open:opened})};window.lV=()=>{if(opened)return;opened=true;const m=document.createElement('div');m.className='drawerMask-ac14ac';m.onclick=lB;const d=document.createElement('div');d.className='drawer-ac14ac';d.innerHTML='<div class="mobile-ac14ac" style="height:100%;background:white"><button id="row">聊天记录</button><div style="height:900px">历史</div></div>';d.querySelector('#row').onclick=()=>clicks++;document.querySelector('#main').append(m,d)};window.lB=()=>{opened=false;document.querySelector('.drawer-ac14ac')?.remove();document.querySelector('.drawerMask-ac14ac')?.remove()};}''')
    page.add_script_tag(content=script)
    page.evaluate('''()=>{window.send=(type,x,y,target)=>{let t=target?document.querySelector(target):window.target; if(type==='touchstart')window.target=t;const touch=new Touch({identifier:1,target:t,clientX:x,clientY:y,pageX:x,pageY:y});t.dispatchEvent(new TouchEvent(type,{bubbles:true,cancelable:true,touches:type==='touchend'?[]:[touch],changedTouches:[touch]}))}}''')
    def send(type,x,target=None): page.evaluate('([t,x,s])=>send(t,x,100,s)',[type,x,target])
    def left(): return page.locator('.drawer-ac14ac').evaluate('(e)=>e.getBoundingClientRect().left')
    send('touchstart',20,'#body');send('touchmove',140);page.wait_for_timeout(35);assert -185<left()<-175,left();send('touchend',140);page.wait_for_timeout(270);assert abs(left())<1;print('PASS real CSS right drag and settle')
    send('touchstart',230,'#row');send('touchmove',170);page.wait_for_timeout(35);assert -65<left()<-55,left();send('touchmove',65);page.wait_for_timeout(35);assert -170<left()<-160,left();send('touchend',65);page.wait_for_timeout(100);assert -300<left()<-165,left();page.wait_for_timeout(160);assert not page.locator('.drawer-ac14ac').count();print('PASS real CSS left drag, animated close, unmount after transition')
    page.evaluate('lV()');send('touchstart',230,'#row');page.wait_for_timeout(150);send('touchmove',205);page.wait_for_timeout(150);send('touchend',205);page.wait_for_timeout(260);assert abs(left())<1;print('PASS real CSS short left drag rebounds')
    browser.close()
