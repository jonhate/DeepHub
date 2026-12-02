"""Promote the CI-tested artifact, never rebuild or change the customer origin."""
import json, os, pathlib, subprocess, sys, urllib.request
root=pathlib.Path(__file__).resolve().parent
dist=root/'dist'
project='deephub'
branch='pwa-v1.2.3'
account=os.environ['CLOUDFLARE_ACCOUNT_ID']
token=os.environ['CLOUDFLARE_API_TOKEN']
commit=os.environ['GITHUB_SHA']
assert account and token and commit,'Missing credentials or SHA'
api=f'https://api.cloudflare.com/client/v4/accounts/{account}/pages/projects/{project}'
def request(path='',method='GET'):
    req=urllib.request.Request(api+path,method=method,headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'})
    with urllib.request.urlopen(req,timeout=30) as r:
        payload=json.load(r)
    if not payload.get('success'):
        raise RuntimeError('Cloudflare request failed: '+method+' '+path)
    return payload['result']
def current():
    return request().get('canonical_deployment') or {}
def deploy(target):
    subprocess.run([os.environ['WRANGLER'],'pages','deploy',str(dist),'--project-name',project,'--branch',target,'--commit-hash',commit],check=True,cwd=root)
def smoke(url):
    subprocess.run([sys.executable,str(root/'test-live.py'),url,str(dist)],check=True)
def own(deployment):
    return (deployment.get('deployment_trigger') or {}).get('metadata',{}).get('commit_hash')==commit
state=request()
assert state.get('production_branch')==branch and state.get('subdomain')==project+'.pages.dev','Wrong production project'
config=(state.get('source') or {}).get('config') or {}
if state.get('source') and config.get('deployments_enabled') is not False and config.get('production_deployments_enabled') is not False:
    raise SystemExit('RELEASE_GATE: disable Cloudflare Git production deployments first')
previous=state.get('canonical_deployment') or {}
assert previous.get('id'),'No rollback target'
qa='qa-'+commit[:12]
deploy(qa)
smoke(f'https://{qa}.{project}.pages.dev/')
assert current().get('id')==previous['id'],'Production changed during preview'
try:
    deploy(branch)
    smoke(f'https://{project}.pages.dev/')
except Exception:
    active=current()
    if active.get('id')!=previous['id'] and own(active):
        request('/deployments/'+previous['id']+'/rollback','POST')
        assert current().get('id')==previous['id'],'Rollback not verified; inspect dashboard'
        print('Rollback verified',previous['id'],flush=True)
    else:
        print('No safe automatic rollback for this run; inspect dashboard',flush=True)
    raise
print('PASS preview and production verification',commit,flush=True)
