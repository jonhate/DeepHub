#!/usr/bin/env python3
"""Opt-in bounded real API check. Uses only a disposable customer token."""
import argparse,getpass,json,urllib.request,urllib.error
from urllib.parse import urlsplit
p=argparse.ArgumentParser()
p.add_argument('origin')
p.add_argument('model')
p.add_argument('--live',action='store_true',help='Allow one potentially billed completion')
a=p.parse_args()
u=urlsplit(a.origin)
if u.scheme!='https' or not u.hostname or u.username or u.password or u.path not in ('','/') or u.query or u.fragment:
    p.error('Expected a public HTTPS origin')
base=a.origin.rstrip('/')
token=getpass.getpass('Disposable limited New API token: ').strip()
if not token: p.error('Missing token')
def request(path,method='GET',payload=None,auth=True):
    headers={'Origin':'https://deephub.pages.dev'}
    if auth: headers['Authorization']='Bearer '+token
    if payload is not None: headers['Content-Type']='application/json'
    r=urllib.request.Request(base+path,data=None if payload is None else json.dumps(payload).encode(),headers=headers,method=method)
    return urllib.request.urlopen(r,timeout=60)
with request('/v1/models') as r:
    assert r.headers.get('Access-Control-Allow-Origin')=='https://deephub.pages.dev','CORS mismatch'
    ids={m['id'] for m in json.load(r)['data']}
    assert a.model in ids,'Requested model missing from permitted list'
print('PASS model list + CORS')
try:
    with request('/v1/models',auth=False): raise AssertionError('Unauthenticated model list accepted')
except urllib.error.HTTPError as e:
    assert e.code in (401,403),f'Unexpected unauthenticated status {e.code}'
print('PASS authentication required')
if a.live:
    with request('/v1/chat/completions','POST',{'model':a.model,'messages':[{'role':'user','content':'Reply only OK'}],'max_tokens':16,'stream':True,'stream_options':{'include_usage':True}}) as r:
        events=[line.decode() for line in r if line.startswith(b'data:')]
    assert any('[DONE]' in line for line in events),'Missing SSE completion'
    assert any('choices' in line for line in events),'Missing choices'
    print('PASS bounded streaming completion; verify deducted customer balance in admin console separately')
else: print('SKIP billable request (use --live to opt in)')
