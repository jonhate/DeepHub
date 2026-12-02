(()=>{'use strict';
const notices=new Set(),blocked=new Set();
function warn(message){
  if(notices.has(message))return;
  notices.add(message);
  const show=()=>{
    const el=document.createElement('div');
    el.setAttribute('role','alert');el.dataset.dhStorageWarning='1';
    el.style.cssText='position:fixed;top:env(safe-area-inset-top,0px);left:8px;right:8px;z-index:2147483647;background:#fff3cd;color:#5e3900;padding:12px;border:1px solid #b68a31;border-radius:8px;font:14px/1.5 system-ui';
    const msg=document.createElement('span');msg.textContent=message;el.append(msg);
    const close=document.createElement('button');close.textContent='知道了';close.style.cssText='margin-left:8px';close.onclick=()=>el.remove();el.append(close);document.body.append(el);
  };
  if(document.body)show();else document.addEventListener('DOMContentLoaded',show,{once:true});
}
function read(key){
  try{return localStorage.getItem(key)}
  catch{blocked.add(key);warn('账号配置读取失败，未删除原数据。请检查浏览器存储权限。');return null}
}
function write(key,value){
  if(blocked.has(key)){warn('配置读取异常，已阻止覆盖原数据。请先恢复存储访问后重新打开。');throw Error('本地配置读取异常，拒绝覆盖')}
  try{
    if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);
    if(localStorage.getItem(key)!==(value===null?null:String(value)))throw Error('readback failed');
  }catch{warn('账号配置未确认保存。请检查浏览器存储空间或权限，保留原有数据。');throw Error('本地配置保存失败，请勿关闭当前页面')}
}
async function verifyIndex(expected){
 const counts=await window.DHPWAStorage.appCounts();
 if(counts.sessions!==counts.sessionSummaries||counts.sessionSummaries!==expected){
   warn('会话与索引数量不一致。原数据未删除，请先检查数据安全与备份，不要重新导入。');
   throw Error('Session index mismatch');
 }
}
async function* exportSessions(state,load){
  for(const row of state.sessions){
    const full=Object.hasOwn(state.sessionCache,row.id)?state.sessionCache[row.id]:await load(row.id);
    if(!full)throw Error('会话读取失败，拒绝生成不完整备份');
    yield {...full,...row};
  }
}
window.DHReliability={read,write,warn,verifyIndex,exportSessions,block:key=>blocked.add(key)};
})();