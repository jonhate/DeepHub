#!/usr/bin/env python3
"""Build a static, local-first PWA from the exact v1.2.3 release."""
import hashlib, json, pathlib, shutil, struct, subprocess, sys, zipfile, zlib
import os
if os.environ.get('CF_PAGES') == '1' or os.environ.get('CF_PAGES_BRANCH'):
    raise SystemExit('RELEASE_GATE: Cloudflare Git builds disabled; use verified CI artifacts.')
ROOT=pathlib.Path(__file__).resolve().parents[1]
PWA=ROOT/'pwa'; OUT=PWA/'dist'
meta=json.loads((ROOT/'release-input/release.json').read_text())
assert meta['tag']=='v1.2.3'
subprocess.run([sys.executable,str(ROOT/'release-tools/restore_signed_apk.py')],check=True)
apk=ROOT/'release-input'/meta['apk']
assert hashlib.sha256(apk.read_bytes()).hexdigest()==meta['sha256']
if OUT.exists(): shutil.rmtree(OUT)
OUT.mkdir()
with zipfile.ZipFile(apk) as archive:
    assert archive.testzip() is None
    for name in archive.namelist():
        if not name.startswith('assets/demo/') or name.endswith('/'): continue
        rel=pathlib.PurePosixPath(name.removeprefix('assets/demo/'))
        assert not rel.is_absolute() and '..' not in rel.parts
        file=OUT.joinpath(*rel.parts)
        file.parent.mkdir(parents=True,exist_ok=True)
        file.write_bytes(archive.read(name))
for name in ('adapter.js','install.js','storage.js','reliability.js'): shutil.copyfile(PWA/name,OUT/name)
# Preserve the original dialogs, but remove Android-only automatic APK update checks.
update=OUT/'update.js'
original=update.read_text()
import re
original=re.sub(r'if\(typeof document[^\n]*setTimeout[^\n]*','',original)
update.write_text(original+'''
;window.DHUpdate.check=async function(manual=false){
 if(manual)await window.DHUpdate.dialog("DeepHub 网页版","网页版本随网站更新。iPhone：Safari → 分享 → 添加到主屏幕。\\n聊天及 API Key 保存在当前浏览器；请定期导出备份。",[["关闭",null]]);
};
''')
index=OUT/'index.html'
html=index.read_text()
assert html.count('</head>')==1 and html.count('<script defer src="static/js/main.4fc5bb07.js"></script>')==1
html=html.replace('<script defer src="static/js/main.4fc5bb07.js"></script>','<script defer src="adapter.js"></script><script defer src="storage.js"></script><script defer src="reliability.js"></script><script defer src="static/js/main.4fc5bb07.js"></script><script defer src="install.js"></script>')
html=html.replace('</head>','<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon-192.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="DeepHub"><meta name="apple-mobile-web-app-status-bar-style" content="default"></head>')
index.write_text(html)
# Desktop-only layout: reuse the original responsive sidebar and chat components.
# Touch devices and narrow windows retain the exact original CSS rules.
css=OUT/'static/css/main.27198ffe.css'
original_css=css.read_bytes()
assert b'--message-list-max-width:840px' in original_css
css.write_bytes(original_css+b"""
@media (min-width: 768px) and (hover: hover) and (pointer: fine) {
  :root { --message-list-max-width: clamp(712px, 90vw, 1280px); }
}
""")
# Integrate into the exact original data-management/export/import path.
main=OUT/'static/js/main.4fc5bb07.js'
s=main.read_text()
def patch(old,new):
 global s
 assert s.count(old)==1,(old,s.count(old))
 s=s.replace(old,new,1)
# Reuse the exact original exporter, including its locale argument.
patch('description:r("historyExportDescription"),status:c,action:',
      'description:(window.DHPWAStorage.setFactory(async()=>{const{exportArchive:i}=await Promise.all([n.e(6061),n.e(5856)]).then(n.bind(n,8499));return i(window.DHReliability.exportSessions(eg.getState(),x.L6))}),(0,a.jsxs)("div",{children:[r("historyExportDescription"),(0,a.jsx)("button",{type:"button",style:{display:"block",marginTop:8,padding:"6px 10px",border:"1px solid currentColor",borderRadius:6},onClick:()=>window.DHPWAStorage.openPanel(),children:"数据安全与备份"})]})),status:c,action:')
patch('path=await dhExportFile(e,t);','path=await (window.DHPWAStorage.captureExport(t).then(()=>dhExportFile(e,t)));')
patch('await t(e,setProgress);setProgress({stage:"preparing"});return eU(()=>r(e,setProgress))',
      'await t(e,setProgress);await window.DHPWAStorage.beforeImport();setProgress({stage:"preparing"});return eU(()=>r(e,setProgress))')
# Native credential writes must succeed before publishing the new in-memory state.
patch('k=e=>{h(a,e),g.setState({apiKey:e})}', 'k=e=>{window.DHReliability.write(a,e),g.setState({apiKey:e})}')
patch('p=e=>{try{return localStorage.getItem(e)}catch{return null}}', 'p=e=>{if(e===a)return window.DHReliability.read(a);try{return localStorage.getItem(e)}catch{return null}}')
patch('JSON.parse(localStorage.getItem(dhProviderKey)||"null")','JSON.parse(window.DHReliability.read(dhProviderKey)||"null")')
patch('}}catch{}return {providers:[dhDefaultProvider()],active:dhNativeID}}','};if(v){window.DHReliability.block(dhProviderKey);window.DHReliability.warn("供应商配置格式异常，原始数据未删除。请先检查本地存储。")}}catch{window.DHReliability.block(dhProviderKey);window.DHReliability.warn("供应商配置读取失败，原始数据未删除。")}return {providers:[dhDefaultProvider()],active:dhNativeID}}')
patch('localStorage.setItem(dhProviderKey,JSON.stringify(next));dhProviders.setState(next)', 'window.DHReliability.write(dhProviderKey,JSON.stringify(next));dhProviders.setState(next)')
# Validate summary index before reporting successful initial data loading.
patch('let t=await x.jd();e===eM&&ey({ready:!0,sessions:ex(t)})','let t=await x.jd();await window.DHReliability.verifyIndex(t.length);e===eM&&ey({ready:!0,sessions:ex(t)})')
patch('ey({initError:!0}),x.Ec("read local sessions")(t)','ey({initError:!0}),window.DHReliability.warn("本地会话读取失败。请勿重新导入或删除数据，先检查数据安全与备份。"),x.Ec("read local sessions")(t)')
from managed_gateway import apply_preset
s=apply_preset(s,os.environ.get('DH_GATEWAY_ORIGIN',''),os.environ.get('DH_GATEWAY_MODEL','deepseek-flash'))
main.write_text(s)
# Original app icon if available in web assets; otherwise deterministic neutral DH mark.
def png(n):
    def chunk(t,b):return struct.pack('!I',len(b))+t+b+struct.pack('!I',zlib.crc32(t+b)&0xffffffff)
    rows=[]
    for y in range(n):
        row=bytearray([0])
        for x in range(n):
            u=x/n;v=y/n
            mark=(.25<u<.34 and .28<v<.72) or (.34<u<.51 and (.28<v<.36 or .64<v<.72)) or (.49<u<.56 and .34<v<.66) or (.61<u<.68 and .28<v<.72) or (.76<u<.83 and .28<v<.72) or (.68<u<.76 and .46<v<.54)
            row.extend((255,255,255) if mark else (40,91,190))
        rows.append(row)
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('!2I5B',n,n,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(b''.join(rows)))+chunk(b'IEND',b'')
for n in (192,512):(OUT/f'icon-{n}.png').write_bytes(png(n))
manifest={'id':'./','name':'DeepHub','short_name':'DeepHub','lang':'zh-CN','start_url':'./','scope':'./','display':'standalone','background_color':'#ffffff','theme_color':'#ffffff','icons':[{'src':f'icon-{n}.png','sizes':f'{n}x{n}','type':'image/png'} for n in (192,512)]}
(OUT/'manifest.webmanifest').write_text(json.dumps(manifest,ensure_ascii=False))
(OUT/'.nojekyll').touch()
assets=sorted(str(p.relative_to(OUT)).replace('\\','/') for p in OUT.rglob('*') if p.is_file() and p.name!='.nojekyll')
digest=hashlib.sha256()
# Worker-only fixes must invalidate the old static cache as well.
digest.update((PWA/'sw-template.js').read_bytes())
for a in assets:digest.update(a.encode());digest.update((OUT/a).read_bytes())
sw=(PWA/'sw-template.js').read_text().replace('__VERSION__',digest.hexdigest()[:16]).replace('__ASSETS__',json.dumps(['./'+a for a in assets]))
(OUT/'sw.js').write_text(sw)
# Cloudflare Pages consumes this static response policy, not part of the offline cache.
# All script names can stay identical across DeepHub releases; revalidate rather than mark immutable.
(OUT/'_headers').write_text("""/*
  Cache-Control: no-cache
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), geolocation=()
/sw.js
  Service-Worker-Allowed: /
""")
print('Prepared static PWA',len(assets),'files, build',digest.hexdigest()[:16])
