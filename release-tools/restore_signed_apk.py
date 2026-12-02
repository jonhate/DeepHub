"""Restore a byte-identical, already-signed APK without transporting private keys."""
import hashlib, json, pathlib, struct, zlib
root = pathlib.Path(__file__).resolve().parents[1] / 'release-input'
m = json.loads((root/'release.json').read_text())
def local(name):
    assert pathlib.Path(name).name == name
    return root/name
def sha(b): return hashlib.sha256(b).hexdigest()
target = local(m['apk'])
if target.is_file():
    assert sha(target.read_bytes()) == m['sha256']
elif 'delta' in m:
    base = local(m['base']).read_bytes()
    delta = local(m['delta']).read_bytes()
    assert sha(base) == m['base_sha256']
    assert sha(delta) == m['delta_sha256']
    assert 0 < m['size'] <= 100_000_000
    d = zlib.decompressobj()
    data = d.decompress(delta, 2*m['size']+100_000)
    assert d.eof and not d.unused_data and not d.unconsumed_tail
    out = bytearray()
    i = 0
    while i < len(data):
        op = data[i:i+1]; i += 1
        if op == b'L':
            n, = struct.unpack_from('<I', data, i); i += 4
            assert n > 0 and i+n <= len(data) and len(out)+n <= m['size']
            out.extend(data[i:i+n]); i += n
        elif op == b'C':
            start,n = struct.unpack_from('<II', data,i); i += 8
            assert n > 0 and start+n <= len(base) and len(out)+n <= m['size']
            out.extend(base[start:start+n])
        else: raise ValueError('Invalid delta opcode')
    assert len(out) == m['size'] and sha(out) == m['sha256'], 'Restored APK differs'
    target.write_bytes(out)
    print('Restored exact signed APK:', target.name, sha(out))
else:
    print('No APK or delta staged')
