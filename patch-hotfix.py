from pathlib import Path
import zipfile,struct,os
root=Path(__file__).resolve().parent
base=Path(os.environ['DH_BASE_APK']); z=zipfile.ZipFile(base)
main='assets/demo/static/js/main.4fc5bb07.js'; idx='assets/demo/index.html'; upd='assets/demo/update.js'; ctx='assets/demo/context.js'
def replace(s,a,b):
 assert s.count(a)==1,(a,s.count(a));return s.replace(a,b,1)
s=z.read(main).decode(); s=replace(s,'if(p.kind==="native")yield*(0,g.u8)(p.key,t,signal);else yield*dhOpenAIStream(p,t,signal)','if(p.kind==="native")yield*window.DHOutputBudget.stream(t,req=>(0,g.u8)(p.key,req,signal),signal,dhContextNotice);else yield*dhOpenAIStream(p,t,signal)')
html=replace(z.read(idx).decode(),'content="1.1.7" name="application-version"','content="1.1.8" name="application-version"'); html=replace(html,'<script defer src="context.js"></script>','<script defer src="context.js"></script><script defer src="output-budget.js"></script>')
update=replace(z.read(upd).decode(),"VERSION='1.1.7'","VERSION='1.1.8'")
context=replace(z.read(ctx).decode(),'当前历史包含附件、工具记录或超长单条消息，自动压缩未执行；请调整预算或另开对话。','复杂历史未自动压缩，原始记录保留；DeepSeek 官方长对话将尝试限制输出预算。')
b=bytearray(z.read('AndroidManifest.xml'));u=lambda o:struct.unpack_from('<I',b,o)[0];h=lambda o:struct.unpack_from('<H',b,o)[0];off=8;pool=[];positions=[];changes=[]
while off<len(b):
 typ=h(off);hs=h(off+2);sz=u(off+4);assert sz>=8
 if typ==1:
  assert not u(off+16)&256;start=u(off+20)
  for i in range(u(off+8)):
   p=off+start+u(off+hs+4*i);l=h(p);pool.append(bytes(b[p+2:p+2+l*2]).decode('utf-16le'));positions.append((p+2,l))
 if typ==0x102 and pool[u(off+20)]=='manifest':
  for j in range(h(off+28)):
   p=off+16+h(off+24)+j*20;name=pool[u(p+4)]
   if name=='versionCode':assert u(p+16)==9;struct.pack_into('<I',b,p+16,10);changes.append(name)
   if name=='versionName':
    n=u(p+16);assert pool[n]=='1.1.7';p2,l=positions[n];v='1.1.8'.encode('utf-16le');assert len(v)==l*2;b[p2:p2+len(v)]=v;changes.append(name)
 off+=sz
assert set(changes)=={'versionCode','versionName'}
updates={main:s.encode(),idx:html.encode(),upd:update.encode(),ctx:context.encode(),'AndroidManifest.xml':bytes(b),'assets/demo/output-budget.js':(root/'output-budget.js').read_bytes()}
(root/'patched-main.js').write_text(s)
with zipfile.ZipFile(root/'unsigned.apk','w') as out:
 for info in z.infolist():
  if info.filename.startswith('META-INF/'):continue
  out.writestr(info,updates.pop(info.filename,z.read(info.filename)))
 for name,data in updates.items():out.writestr(name,data,compress_type=zipfile.ZIP_DEFLATED)
print('Built 1.1.8 / 10')
