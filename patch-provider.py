"""DeepHub 1.2.2 -> 1.2.3, provider form React void-element hotfix."""
from pathlib import Path
import os, struct, zipfile
D=Path(__file__).resolve().parent
base=Path(os.environ.get('DH_BASE_APK',D/'release-input/deephub-1.2.2.apk'))
main='assets/demo/static/js/main.4fc5bb07.js'; idx='assets/demo/index.html'; update='assets/demo/update.js'
with zipfile.ZipFile(base) as z:
    s=z.read(main).decode()
    old='const dhEl=(type,props,...children)=>(0,a.jsx)(type,{...props,children:children.length===1?children[0]:children});'
    new='const dhEl=(type,props,...children)=>(0,a.jsx)(type,children.length?{...props,children:children.length===1?children[0]:children}:props);'
    assert s.count(old)==1; s=s.replace(old,new)
    b=bytearray(z.read('AndroidManifest.xml')); u=lambda o:struct.unpack_from('<I',b,o)[0]; h=lambda o:struct.unpack_from('<H',b,o)[0]
    off=8; pool=[]; pos=[]; changed=[]
    while off<len(b):
        typ=h(off); hs=h(off+2); size=u(off+4); assert size>=8 and off+size<=len(b)
        if typ==1:
            assert not u(off+16)&256; start=u(off+20)
            for i in range(u(off+8)):
                p=off+start+u(off+hs+i*4); n=h(p); pool.append(bytes(b[p+2:p+2+n*2]).decode('utf-16le')); pos.append((p+2,n))
        if typ==0x102 and pool[u(off+20)]=='manifest':
            for i in range(h(off+28)):
                p=off+16+h(off+24)+i*20; name=pool[u(p+4)]
                if name=='versionCode':
                    assert u(p+16)==14; struct.pack_into('<I',b,p+16,15); changed.append(name)
                elif name=='versionName':
                    k=u(p+16); assert pool[k]=='1.2.2'; q,n=pos[k]; v='1.2.3'.encode('utf-16le'); assert len(v)==n*2; b[q:q+len(v)]=v; changed.append(name)
        off+=size
    assert set(changed)=={'versionCode','versionName'}
    html=z.read(idx); js=z.read(update)
    assert html.count(b'content="1.2.2" name="application-version"')==1 and js.count(b"VERSION='1.2.2'")==1
    changes={main:s.encode(),idx:html.replace(b'content="1.2.2" name="application-version"',b'content="1.2.3" name="application-version"'),update:js.replace(b"VERSION='1.2.2'",b"VERSION='1.2.3'"),'AndroidManifest.xml':bytes(b)}
    with zipfile.ZipFile(D/'unsigned.apk','w') as out:
        for entry in z.infolist():
            if not entry.filename.startswith('META-INF/'): out.writestr(entry,changes.get(entry.filename,z.read(entry.filename)))
    (D/'patched-main.js').write_text(s)
with zipfile.ZipFile(base) as old,zipfile.ZipFile(D/'unsigned.apk') as new:
    assert new.testzip() is None
    assert set(new.namelist())=={n for n in old.namelist() if not n.startswith('META-INF/')}
    assert {n for n in new.namelist() if new.read(n)!=old.read(n)}==set(changes)
print('1.2.3 / code 15: provider fix and version metadata; all other APK entries unchanged.')
