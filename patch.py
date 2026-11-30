from pathlib import Path
import zipfile,struct,os
root=Path(__file__).resolve().parent; old=Path(os.environ.get('DH_BASE_APK',str(root.parent/'deephub-install-compatible.apk'))); z=zipfile.ZipFile(old)
main='assets/demo/static/js/main.4fc5bb07.js'; index='assets/demo/index.html'
s=z.read(main).decode(); html=z.read(index).decode()
def replace(a,b):
 global s
 assert s.count(a)==1,(a[:100],s.count(a));s=s.replace(a,b,1)
# prepare main request separately, so usage accounting only starts when the request starts.
replace('let f=ec(s.history,s.question,s.prefix,t.thinking??!1,d),dhRecord=dhUsageStart(dhP),p=dhRequest(dhP,{','let f=ec(s.history,s.question,s.prefix,t.thinking??!1,d),dhPrepared=await window.DHContext.prepare(dhP,{')
replace('...em.has(r)?{title:{enabled:!0}}:{}},r.signal),h=new Map;for await(let t of p)', '...em.has(r)?{title:{enabled:!0}}:{}},e,r.signal,dhSummarize,dhContextNotice,(title,body)=>window.DHUpdate.dialog(title,body,[["暂不启用",false],["允许自动摘要",true]])),dhRecord=dhUsageStart(dhP),p=dhRequest(dhP,dhPrepared,r.signal),h=new Map;for await(let t of p)')
# Use the app's existing provider request stream and billing logic. No new API endpoint or key handling.
needle='async function* dhRequest(p,t,signal){'
replace(needle,'''function dhContextNotice(message){try{if(window.AndroidBridge?.toast)window.AndroidBridge.toast(message);else nr(message)}catch{}}
async function dhSummarize(p,t,signal){let record=dhUsageStart(p),out="",stop="",done=false;for await(const event of dhRequest(p,{...t,safety_check:{level:"high"}},signal)){dhUsageEvent(record,event);if(event.type==="content_block_start"&&event.content_block?.type==="text")out+=event.content_block.text||"";if(event.type==="content_block_delta"&&event.delta?.type==="text_delta")out+=event.delta.text||"";if(event.type==="message_delta")stop=event.delta?.stop_reason||stop;if(event.type==="message_stop")done=true;}if(!done||stop==="max_tokens"||stop==="refusal"||!out.trim())throw Error("摘要请求未完整完成，原始历史保留；可重试或调整预算");return out;}
''' + needle)
replace('function dhForgetChat(id){return dhCommit','function dhForgetChat(id){window.DHContext.forget(id);return dhCommit')
replace('await eB(),await x.Le();try{await e(),t=await x.Xz()}','await eB(),await x.Le();window.DHContext.forgetAll();try{await e(),t=await x.Xz()}')
# Settings panel native React fragment. Keep all original settings.
replace('"general"===n?(0,a.jsxs)(a.Fragment,{children:[(0,a.jsx)(sl,{}),(0,a.jsx)(sn,{}),(0,a.jsx)(sr,{}),(0,a.jsx)(st,{})]}','"general"===n?(0,a.jsxs)(a.Fragment,{children:[(0,a.jsx)(sl,{}),(0,a.jsx)(sn,{}),(0,a.jsx)(sr,{}),(0,a.jsx)(st,{}),(0,a.jsx)(dhContextSettings,{})]}')
needle='const dhUsagePanel=()=>'
replace(needle,'''function dhContextSettings(){const [v,setV]=(0,s.useState)(()=>window.DHContext.settings());const [status,setStatus]=(0,s.useState)("");const save=()=>{const ok=window.DHContext.configure({enabled:v.enabled,consented:v.consented,nativeBudget:Math.max(12000,Math.min(800000,Number(v.nativeBudget)||160000)),compatibleBudget:Math.max(12000,Math.min(800000,Number(v.compatibleBudget)||24000))});setV(window.DHContext.settings());setStatus(ok?"已保存":"保存失败，请检查本地存储")};const input=(name,label)=>(0,a.jsxs)("label",{style:{display:"block",margin:"8px 0"},children:[label,(0,a.jsx)("input",{type:"number",min:12000,max:800000,value:v[name],style:{display:"block",width:"100%",padding:8,boxSizing:"border-box",color:"inherit",background:"transparent",border:"1px solid #888",borderRadius:8},onChange:e=>setV({...v,[name]:e.target.value})})]});return (0,a.jsxs)("section",{style:{padding:"16px 0",borderTop:"1px solid #8885",lineHeight:1.6},children:[(0,a.jsx)("strong",{children:"长对话自动摘要"}),(0,a.jsx)("p",{children:"按保守的文本长度估算预算，保留近期原文；首次摘要需授权额外 API 用量。含附件或工具记录的历史不会被自动裁剪。"}),(0,a.jsxs)("label",{children:[(0,a.jsx)("input",{type:"checkbox",checked:v.enabled,onChange:e=>setV({...v,enabled:e.target.checked})})," 启用自动摘要"]}),input("nativeBudget","DeepSeek 官方预算（估算值）"),input("compatibleBudget","其他供应商预算（估算值）"),(0,a.jsx)(nI,{variant:"outlined",size:"m",onClick:save,children:"保存摘要设置"}),(0,a.jsx)("span",{style:{marginLeft:8},children:status}),(0,a.jsx)("p",{children:"可随时关闭摘要。摘要仅用于 API 上下文，不替换原始对话。"}),(0,a.jsx)("strong",{children:"软件更新 · "+window.DHUpdate.version}),(0,a.jsx)("p",{children:"有新正式版本时会提示；可稍后更新或跳过。"}),(0,a.jsx)(nI,{variant:"outlined",size:"m",onClick:()=>window.DHUpdate.check(true),children:"检查更新"})]})}
''' + needle)
html=html.replace('<meta content="0.1.3" name="application-version">','<meta content="1.1.5" name="application-version"><script defer src="context.js"></script><script defer src="update.js"></script>');assert 'context.js' in html
# AXML version code/name patch: original name is same-length string.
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
   if name=='versionCode':assert u(p+16)==6;struct.pack_into('<I',b,p+16,7);changes.append(name)
   if name=='versionName':
    idx=u(p+16);assert pool[idx]=='1.1.4';p2,l=positions[idx];v='1.1.5'.encode('utf-16le');assert len(v)==l*2;b[p2:p2+len(v)]=v;changes.append(name)
 off+=sz
assert set(changes)=={'versionCode','versionName'}
# Repack retaining all original native/assets entries (no original signing metadata).
updates={main:s.encode(),index:html.encode(),'AndroidManifest.xml':bytes(b),'assets/demo/context.js':(root/'context.js').read_bytes(),'assets/demo/update.js':(root/'update.js').read_bytes()}
(root/'patched-main.js').write_text(s)
with zipfile.ZipFile(root/'unsigned.apk','w') as out:
 for info in z.infolist():
  if info.filename.startswith('META-INF/'):continue
  out.writestr(info,updates.pop(info.filename,z.read(info.filename)))
 for name,data in updates.items():out.writestr(name,data,compress_type=zipfile.ZIP_DEFLATED)
print('Patched version 1.1.5 / code 7, existing app shell retained')
