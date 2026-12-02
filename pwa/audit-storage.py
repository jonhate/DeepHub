import pathlib,re
root=pathlib.Path(__file__).resolve().parent/'dist'
for f in root.rglob('*.js'):
 s=f.read_text(errors='replace')
 patterns=[r'indexedDB\.open',r'createObjectStore\(',r'F=\(\)=>_\?\?=',r'dhExportFile\(',r'exportAllLabel',r'importAllLabel',r'createArchive[:=]',r'function createArchive',r'importArchive',r'chat-demo:[\w-]+',r'deephub:[\w:-]+']
 for pat in patterns:
  hits=list(re.finditer(pat,s))
  if hits:
   print(f.relative_to(root),pat,len(hits))
   for m in hits[:(4 if 'Label' in pat or 'demo:' in pat else 8)]:
    print(s[max(0,m.start()-100):m.start()+650].replace('\n',' '))
