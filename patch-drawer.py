"""Build unsigned 1.1.7 from the signed 1.1.6 APK; preserve all unrelated entries."""
from pathlib import Path
import os, struct, zipfile
D=Path(__file__).resolve().parent
base=Path(os.environ.get('DH_BASE_APK',D.parent/'deephub-1.1.6.apk'))
main='assets/demo/static/js/main.4fc5bb07.js'; css='assets/demo/static/css/main.27198ffe.css'; idx='assets/demo/index.html'; update='assets/demo/update.js'
with zipfile.ZipFile(base) as z:
    b=bytearray(z.read('AndroidManifest.xml')); u=lambda o:struct.unpack_from('<I',b,o)[0]; h=lambda o:struct.unpack_from('<H',b,o)[0]
    off=8; pool=[]; positions=[]; manifest_changes=[]
    while off<len(b):
        typ=h(off); hs=h(off+2); size=u(off+4); assert size>=8 and off+size<=len(b)
        if typ==1:
            assert not u(off+16)&256; start=u(off+20)
            for i in range(u(off+8)):
                p=off+start+u(off+hs+4*i); length=h(p); pool.append(bytes(b[p+2:p+2+length*2]).decode('utf-16le')); positions.append((p+2,length))
        if typ==0x102 and pool[u(off+20)]=='manifest':
            for i in range(h(off+28)):
                p=off+16+h(off+24)+i*20; name=pool[u(p+4)]
                if name=='versionCode':
                    assert u(p+16)==8; struct.pack_into('<I',b,p+16,9); manifest_changes.append(name)
                elif name=='versionName':
                    i=u(p+16); assert pool[i]=='1.1.6'; pos,n=positions[i]; v='1.1.7'.encode('utf-16le'); assert len(v)==n*2; b[pos:pos+len(v)]=v; manifest_changes.append(name)
        off+=size
    assert set(manifest_changes)=={'versionCode','versionName'}
    s=z.read(main).decode(); start=s.index('(()=>{let g=null,frame=0,timer=0,closing=false;'); end=s.index('const dhKey=',start); assert s[start:end].endswith('})();')
    s=s[:start]+(D/'drawer-bidirectional.js').read_text().strip()+s[end:]
    html=z.read(idx); js=z.read(update)
    assert html.count(b'content="1.1.6" name="application-version"')==1; assert js.count(b"VERSION='1.1.6'")==1
    changes={main:s.encode(),css:z.read(css)+b'\n'+(D/'drawer-bidirectional.css').read_bytes(),idx:html.replace(b'content="1.1.6" name="application-version"',b'content="1.1.7" name="application-version"'),update:js.replace(b"VERSION='1.1.6'",b"VERSION='1.1.7'"),'AndroidManifest.xml':bytes(b)}
    (D/'patched-main.js').write_text(s)
    with zipfile.ZipFile(D/'unsigned.apk','w') as out:
        for item in z.infolist():
            if not item.filename.startswith('META-INF/'): out.writestr(item,changes.get(item.filename,z.read(item.filename)))
with zipfile.ZipFile(base) as old,zipfile.ZipFile(D/'unsigned.apk') as new:
    assert new.testzip() is None
    assert set(new.namelist())=={n for n in old.namelist() if not n.startswith('META-INF/')}
    assert {n for n in new.namelist() if old.read(n)!=new.read(n)}==set(changes)
print('1.1.7 / code 9: exactly five entries changed, native layer and all unrelated assets preserved.')
