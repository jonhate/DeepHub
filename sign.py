import os,struct,hashlib,zipfile,subprocess,pathlib
from cryptography.hazmat.primitives.serialization import pkcs12,Encoding,PublicFormat
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives import hashes
from cryptography import x509
D=pathlib.Path(__file__).resolve().parent; base=pathlib.Path(os.environ.get('DH_BASE_APK',str(D.parent/'deephub-install-compatible.apk'))); keypath=os.environ['DH_KEYSTORE'];pw=os.environ['DH_SIGN_PASS']
key,cert,_=pkcs12.load_key_and_certificates(pathlib.Path(keypath).read_bytes(),pw.encode()); certbytes=cert.public_bytes(Encoding.DER); pub=key.public_key().public_bytes(Encoding.DER,PublicFormat.SubjectPublicKeyInfo)
u32=lambda x:struct.pack('<I',x);u64=lambda x:struct.pack('<Q',x);lp=lambda b:u32(len(b))+b
read32=lambda b,p:struct.unpack_from('<I',b,p)[0];read64=lambda b,p:struct.unpack_from('<Q',b,p)[0]
def take(b,p=0):
 n=read32(b,p);assert p+4+n<=len(b);return b[p+4:p+4+n],p+4+n
def sections(b):
 e=b.rfind(b'PK\x05\x06');assert e>=0 and e+22+struct.unpack_from('<H',b,e+20)[0]==len(b);c=read32(b,e+16);return e,c

def digest(b1,b2,b3):
 parts=[]
 for s in (b1,b2,b3):
  for off in range(0,len(s),1048576):
   chunk=s[off:off+1048576];parts.append(hashlib.sha256(b'\xa5'+u32(len(chunk))+chunk).digest())
 return hashlib.sha256(b'\x5a'+u32(len(parts))+b''.join(parts)).digest()

def parse_verify(b):
 e,c=sections(b);assert b[c-16:c]==b'APK Sig Block 42';sz=read64(b,c-24);start=c-sz-8;assert read64(b,start)==sz
 eo=bytearray(b[e:]);eo[16:20]=u32(start);dg=digest(b[:start],b[c:e],bytes(eo)); p=start+8;found=[]
 while p<c-24:
  n=read64(b,p);typ=read32(b,p+8);data=b[p+12:p+8+n];p+=8+n
  if typ not in (0x7109871a,0xf05368c0):continue
  signers,_=take(data); signer,_=take(signers);sd,i=take(signer);digests,j=take(sd);certs,j=take(sd,j);der,_=take(certs);assert der==certbytes,'Signer differs'
  if typ==0xf05368c0:
   lo,hi=struct.unpack_from('<II',signer,i);assert (lo,hi)==struct.unpack_from('<II',sd,j);i+=8
  sigs,i=take(signer,i);pk,i=take(signer,i);assert i==len(signer) and pk==pub
  dr,_=take(digests);alg=read32(dr,0);d,_=take(dr,4);assert d==dg, (hex(typ),'digest mismatch');sr,_=take(sigs);assert read32(sr,0)==alg;sig,_=take(sr,4);assert alg==0x0103,hex(alg);cert.public_key().verify(sig,sd,padding.PKCS1v15(),hashes.SHA256());found.append(hex(typ))
 assert len(found)==2;return found
print('Original signer and content signatures verified:',parse_verify(base.read_bytes()))
# jarsigner signs the original content with the same signing certificate. Do not put password into files or output.
cmd=['keytool','-list','-keystore',keypath,'-storetype','PKCS12','-storepass:env','DH_SIGN_PASS'];r=subprocess.run(cmd,capture_output=True,text=True,check=True);alias=next(x.split(',')[0] for x in r.stdout.splitlines() if 'PrivateKeyEntry' in x);print('Original signing key decrypted')
subprocess.run(['jarsigner','-keystore',keypath,'-storetype','PKCS12','-storepass:env','DH_SIGN_PASS','-sigfile','DEEPHUB','-digestalg','SHA-256','-sigalg','SHA256withRSA','-signedjar',str(D/'v1.apk'),str(D/'unsigned.apk'),alias],check=True)
# Align all uncompressed entries; V1 signs file contents, not local ZIP headers.
with zipfile.ZipFile(D/'v1.apk') as src, zipfile.ZipFile(D/'aligned.apk','w') as dst:
 for info in src.infolist():
  data=src.read(info.filename);info.extra=b''
  if info.compress_type==zipfile.ZIP_STORED:
   pos=dst.fp.tell()+30+len(info.filename.encode('utf-8'));need=(-pos)%4
   if need:info.extra=struct.pack('<HH',0xD935,need)+b'\0'*need
  dst.writestr(info,data)
# Build APK v2 + v3 signatures with same key, SHA256/RSA PKCS1, and signing-block padding to 4096 bytes.
b=(D/'aligned.apk').read_bytes();e,c=sections(b);dg=digest(b[:c],b[c:e],b[e:]);alg=u32(0x0103);dr=lp(lp(alg+lp(dg)));cr=lp(lp(certbytes));attrs=lp(b'');sdk=u32(28)+u32(0x7fffffff)
def scheme(v3):
 sd=dr+cr+(sdk if v3 else b'')+attrs;signature=key.sign(sd,padding.PKCS1v15(),hashes.SHA256());signer=lp(sd)+(sdk if v3 else b'')+lp(lp(alg+lp(signature)))+lp(pub);return lp(lp(signer))
def pair(typ,payload):return u64(4+len(payload))+u32(typ)+payload
pairs=pair(0x7109871a,scheme(False))+pair(0xf05368c0,scheme(True));pad=(-(len(pairs)+32+12))%4096;pairs+=pair(0x42726577,b'\0'*pad);sz=len(pairs)+24;block=u64(sz)+pairs+u64(sz)+b'APK Sig Block 42';assert len(block)%4096==0
end=bytearray(b[e:]);end[16:20]=u32(c+len(block));out=b[:c]+block+b[c:e]+bytes(end);dest=pathlib.Path(os.environ.get('DH_OUTPUT_APK',str(D.parent/'deephub-1.1.5-preview.apk')));dest.write_bytes(out);print('New v2/v3 verified:',parse_verify(out));
with zipfile.ZipFile(dest) as z:
 assert z.testzip() is None
 for info in z.infolist():
  if info.compress_type==zipfile.ZIP_STORED:
   p=info.header_offset;nl,xl=struct.unpack_from('<HH',out,p+26);assert (p+30+nl+xl)%4==0,info.filename
 print('ZIP integrity and stored-entry alignment verified:',len(z.infolist()))
print('Signer SHA256',cert.fingerprint(hashes.SHA256()).hex())
