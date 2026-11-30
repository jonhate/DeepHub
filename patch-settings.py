"""Rebuild unsigned 1.1.6 from the signed 1.1.5 preview; only CSS/version change."""
from pathlib import Path
import os, struct, zipfile
D = Path(__file__).resolve().parent
base = Path(os.environ.get('DH_BASE_APK', D.parent / 'deephub-1.1.5-preview.apk'))
css = 'assets/demo/static/css/main.27198ffe.css'
idx = 'assets/demo/index.html'
update = 'assets/demo/update.js'
with zipfile.ZipFile(base) as z:
    b = bytearray(z.read('AndroidManifest.xml'))
    u = lambda o: struct.unpack_from('<I', b, o)[0]
    h = lambda o: struct.unpack_from('<H', b, o)[0]
    off = 8; pool = []; positions = []; changes = []
    while off < len(b):
        typ = h(off); hs = h(off + 2); size = u(off + 4)
        assert size >= 8 and off + size <= len(b)
        if typ == 1:
            assert not u(off + 16) & 256
            start = u(off + 20)
            for i in range(u(off + 8)):
                p = off + start + u(off + hs + 4*i); length = h(p)
                pool.append(bytes(b[p+2:p+2+length*2]).decode('utf-16le'))
                positions.append((p+2, length))
        if typ == 0x102 and pool[u(off+20)] == 'manifest':
            for i in range(h(off+28)):
                p = off + 16 + h(off+24) + i*20; name = pool[u(p+4)]
                if name == 'versionCode':
                    assert u(p+16) == 7; struct.pack_into('<I', b, p+16, 8); changes.append(name)
                elif name == 'versionName':
                    i = u(p+16); assert pool[i] == '1.1.5'; pos, n = positions[i]
                    v = '1.1.6'.encode('utf-16le'); assert len(v) == n*2; b[pos:pos+len(v)] = v; changes.append(name)
        off += size
    assert set(changes) == {'versionCode', 'versionName'}
    html = z.read(idx); js = z.read(update)
    assert html.count(b'content="1.1.5" name="application-version"') == 1
    assert js.count(b"VERSION='1.1.5'") == 1
    changes = {css: z.read(css) + b'\n' + (D/'settings-nav.css').read_bytes(), idx: html.replace(b'content="1.1.5" name="application-version"', b'content="1.1.6" name="application-version"'), update: js.replace(b"VERSION='1.1.5'", b"VERSION='1.1.6'"), 'AndroidManifest.xml': bytes(b)}
    with zipfile.ZipFile(D/'unsigned.apk', 'w') as out:
        for item in z.infolist():
            if item.filename.startswith('META-INF/'): continue
            out.writestr(item, changes.get(item.filename, z.read(item.filename)))
with zipfile.ZipFile(base) as old, zipfile.ZipFile(D/'unsigned.apk') as new:
    assert new.testzip() is None
    assert set(new.namelist()) == {n for n in old.namelist() if not n.startswith('META-INF/')}
    assert {n for n in new.namelist() if old.read(n) != new.read(n)} == set(changes)
print('1.1.6 / code 8: unsigned build, exactly four entries changed; original native code and context compression preserved.')
