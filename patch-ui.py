"""Apply UI improvements after patch-settings.py (1.1.6 unsigned)."""
from pathlib import Path
import zipfile, os
D=Path(__file__).resolve().parent
src=D/'unsigned.apk'; dst=D/'ui-unsigned.apk'
main='assets/demo/static/js/main.4fc5bb07.js';css='assets/demo/static/css/main.27198ffe.css'
with zipfile.ZipFile(src) as z:
 s=z.read(main).decode()
 def rep(a,b,n=1):
  global s
  assert s.count(a)==n,(a,s.count(a));s=s.replace(a,b)
 rep('appName:"deephub"','appName:"Deephub"',2)
 rep('placeholder:"例如：科研、英语学习"','placeholder:"例如：学习、伴侣、项目"')
 start=s.index('(()=>{let g=null;const reset=()=>{g=null};document.addEventListener("touchstart"')
 end=s.index('const dhKey=',start)
 assert s[start:end].endswith('})();')
 s=s[:start]+(D/'drawer-gesture.js').read_text().strip()+s[end:]
 # Tap opens with a single entry animation; no replay after a drag settles.
 rep('lV=()=>lH.setState({open:!0})','lV=()=>{if(!document.documentElement.classList.contains("dh-drawer-drag")){document.documentElement.classList.add("dh-drawer-tap");setTimeout(()=>document.documentElement.classList.remove("dh-drawer-tap"),250)}lH.setState({open:!0})}')
 c=z.read(css)+b'\n'+(D/'drawer.css').read_bytes()
 with zipfile.ZipFile(dst,'w') as out:
  for info in z.infolist():out.writestr(info,{main:s.encode(),css:c}.get(info.filename,z.read(info.filename)))
(D/'patched-main.js').write_text(s)
with zipfile.ZipFile(src) as a,zipfile.ZipFile(dst) as b:
 assert b.testzip() is None
 assert a.namelist()==b.namelist()
 assert {n for n in a.namelist() if a.read(n)!=b.read(n)}=={main,css}
os.replace(dst,src)
print('UI patch verified: only JS/CSS modified')
