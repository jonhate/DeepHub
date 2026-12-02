#!/usr/bin/env python3
"""Extract the exact released web UI, without repacking or changing Android."""
import hashlib, json, pathlib, re, subprocess, sys, zipfile, shutil
ROOT=pathlib.Path(__file__).resolve().parents[1]
META=json.loads((ROOT/'release-input/release.json').read_text())
assert META['tag']=='v1.2.3', 'Review new baseline before porting'
subprocess.run([sys.executable,str(ROOT/'release-tools/restore_signed_apk.py')],check=True)
apk=ROOT/'release-input'/META['apk']
assert hashlib.sha256(apk.read_bytes()).hexdigest()==META['sha256']
out=ROOT/'ios/App/Web'
if out.exists(): shutil.rmtree(out)
out.mkdir(parents=True)
with zipfile.ZipFile(apk) as z:
    assert z.testzip() is None
    for n in z.namelist():
        if not n.startswith('assets/demo/') or n.endswith('/'): continue
        rel=pathlib.PurePosixPath(n.removeprefix('assets/demo/'))
        assert not rel.is_absolute() and '..' not in rel.parts
        dest=out.joinpath(*rel.parts)
        dest.parent.mkdir(parents=True,exist_ok=True)
        dest.write_bytes(z.read(n))
assert (out/'index.html').is_file()
main=out/'static/js/main.4fc5bb07.js'
s=main.read_text()
assert 'DHContext' in s and 'dhProviderPanel' in s
# Await the iOS chunked export acknowledgement instead of reporting an anchor click as success.
anchor='async function dhExportFile(name,blob){'
assert s.count(anchor)==1
s=s.replace(anchor,anchor+'if(window.DHExportFile)return await window.DHExportFile(name,blob);',1)
main.write_text(s)
# Keep all business and UI code; substitute the Android-specific release updater.
update=out/'update.js'
assert update.exists()
original=update.read_text()
# Preserve the original dialog implementation used by the summary consent UI.
original=re.sub(r'if\(typeof document[^\n]*setTimeout[^\n]*', '', original)
update.write_text(original+'''
;window.DHUpdate.check=async function(manual=false){
 if(manual) await window.DHUpdate.dialog("软件更新","iOS 版本通过 TestFlight 或 App Store 更新。当前为移植预览版。",[["关闭",null]]);
};
''')
# Document the bridge surface rather than guessing its native semantics.
for f in out.rglob('*.js'):
    t=f.read_text(errors='replace')
    methods=sorted(set(re.findall(r'AndroidBridge(?:\?\.|\.)([A-Za-z_$][\w$]*)',t)))
    if methods: print(str(f.relative_to(out)), 'AndroidBridge methods:', ', '.join(methods))
    if f==main:
        for m in list(re.finditer(r'AndroidBridge',t))[:50]:
            print('BRIDGE CONTEXT',t[max(0,m.start()-110):m.start()+180].replace('\n',' '))
# Full original bridge contract for implementing a compatible iOS adapter.
for anchor, count in [('function dhBridgeInstall',2200),('async function* dhOpenAIStream',6500),('AndroidBridge.testConnection',1700),('typeof bridge.saveBase64File',1400),('async function* dhRequest',1800)]:
    i=s.find(anchor)
    if i>=0:
        print('CONTRACT',anchor, s[max(0,i-200):i+count].replace('\n',' '))
print('INDEX HEAD', (out/'index.html').read_text()[:2600])
print('Extracted exact v1.2.3 web UI; iOS update override applied')
