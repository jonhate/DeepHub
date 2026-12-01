(function(w){'use strict';
// Replace both placeholders with JSON-quoted strings during the signed APK build.
const VERSION=__DH_VERSION__,MIRROR=__DH_MIRROR_BASE__,REPO='https://github.com/jonhate/DeepHub',API='https://api.github.com/repos/jonhate/DeepHub/releases/latest';
function read(k){try{return localStorage.getItem(k)}catch{return null}}
function write(k,v){try{localStorage.setItem(k,v)}catch{}}
function version(s){const m=/^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(s));return m?m.slice(1).map(Number):null}
function newer(a,b=VERSION){a=version(a);b=version(b);if(!a||!b)return false;for(let i=0;i<3;i++){if(a[i]!==b[i])return a[i]>b[i]}return false}
function external(url){if(w.AndroidBridge?.openExternal)w.AndroidBridge.openExternal(url);else w.open(url,'_blank','noopener,noreferrer')}
function dialog(title,body,actions){return new Promise(resolve=>{const d=document.createElement('div');d.style.cssText='position:fixed;inset:0;z-index:2147483647;background:#0008;display:grid;place-items:center;padding:24px';const box=document.createElement('div');box.style.cssText='width:min(100%,420px);max-height:85vh;overflow:auto;background:#fff;color:#222;padding:20px;border-radius:16px;box-sizing:border-box;font:15px system-ui';const h=document.createElement('h3');h.textContent=title;box.append(h);const p=document.createElement('p');p.style.whiteSpace='pre-wrap';p.textContent=body;box.append(p);const buttons=document.createElement('div');buttons.style.cssText='display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px';for(const [label,value]of actions){const b=document.createElement('button');b.textContent=label;b.style.cssText='padding:10px;border:1px solid #ccc;border-radius:8px;background:#f5f5f5;color:#222';b.onclick=()=>{d.remove();resolve(value)};buttons.append(b)}box.append(buttons);d.append(box);document.body.append(d)})}

function trusted(j,mirror){
  if(!j||j.draft!==false||j.prerelease!==false||!version(j.tag_name))throw Error('Invalid stable release');
  const tag='v'+version(j.tag_name).join('.'),name='deephub-'+tag.slice(1)+'.apk';
  const expected=(mirror?MIRROR:REPO+'/releases/download/'+tag)+'/'+name;
  const asset=Array.isArray(j.assets)&&j.assets.find(a=>a.name===name&&a.browser_download_url===expected&&(!mirror||/^[a-f0-9]{64}$/.test(a.sha256)&&Number.isSafeInteger(a.size)&&a.size>0));
  if(!asset)throw Error('Invalid APK asset');
  return {tag,asset,body:String(j.body||''),mirror};
}
async function request(url,ms){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),ms);
  try{
    const r=await fetch(url,{cache:'no-store',credentials:'omit',signal:controller.signal});
    if(!r.ok)throw Error('HTTP '+r.status);
    return await r.json();
  }finally{clearTimeout(timer)}
}
async function release(){
  if(MIRROR){try{return trusted(await request(MIRROR+'/latest.json',6000),true)}catch{}}
  return trusted(await request(API,10000),false);
}
let checking=false;
async function check(manual=false){
  if(checking)return;checking=true;
  try{
    const j=await release();
    if(!newer(j.tag)){if(manual)await dialog('软件更新','当前已是最新正式版本（'+VERSION+'）。',[['关闭',null]]);return}
    if(!manual&&read('deephub:update:skip')===j.tag)return;
    const actions=[['跳过此版本','skip'],['稍后更新','later'],['下载更新','download']];
    if(j.mirror)actions.push(['备用下载（GitHub）','backup']);
    const action=await dialog('发现新版本 '+j.tag,'当前 '+VERSION+'\\n'+j.body.slice(0,4000)+'\\n\\n'+(j.mirror?'国内下载渠道':'GitHub 备用渠道')+'。覆盖安装，勿卸载旧版。',actions);
    if(action==='skip')write('deephub:update:skip',j.tag);
    if(action==='download')external(j.asset.browser_download_url);
    if(action==='backup')external(REPO+'/releases/download/'+j.tag+'/'+j.asset.name);
  }catch(e){if(manual)await dialog('无法检查更新','国内与备用渠道暂时不可用。请检查网络，或联系发行方获取签名安装包。',[['关闭',null]])}
  finally{checking=false}
}
w.DHUpdate={check,newer,version:VERSION,dialog};
if(typeof document!=='undefined')setTimeout(()=>check(false),5000);
})(window);
