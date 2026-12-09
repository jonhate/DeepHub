(()=>{
'use strict';
const DB='chat-demo',VERSION=11, STORES=['sessions','files','sessionSummaries','sessionsStaging','filesStaging'], BACKUP='deephub-pwa-snapshots-v1', MAX=100*1024*1024;
const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error('数据库请求失败'));});
const done=t=>new Promise((resolve,reject)=>{t.oncomplete=resolve;t.onabort=()=>reject(t.error||Error('事务中断'));t.onerror=()=>{};});
function open(name,version,upgrade){
 return new Promise((resolve,reject)=>{
  const r=indexedDB.open(name,version);
  r.onupgradeneeded=e=>{if(upgrade)upgrade(r.result,e);else{r.transaction.abort();}};
  r.onerror=()=>reject(r.error||Error('数据库打开失败'));
  r.onblocked=()=>reject(Error('数据库被其他窗口占用，请关闭其他 DeepHub 页面'));
  r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();resolve(r.result);};
 });
}
async function appCounts(){
 const db=await open(DB,VERSION);
 try{
  if(!STORES.every(n=>db.objectStoreNames.contains(n)))throw Error('原始数据库结构不匹配');
  const t=db.transaction(STORES,'readonly'),p=done(t);
  const counts=await Promise.all(STORES.map(s=>req(t.objectStore(s).count())));await p;
  return Object.fromEntries(STORES.map((s,i)=>[s,counts[i]]));
 }finally{db.close();}
}
const backupDB=()=>open(BACKUP,1,(d)=>d.createObjectStore('archives',{keyPath:'id'}));
async function hash(blob){
 if(!crypto.subtle)throw Error('需要安全 HTTPS 环境');
 if(blob.size>MAX)throw Error('快照超过 100 MiB；请使用原版外部 ZIP 导出');
 const h=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
 return Array.from(new Uint8Array(h),x=>x.toString(16).padStart(2,'0')).join('');
}
// Keep the public Blob interface and legacy records; only the failed WebKit
// write uses a tagged ArrayBuffer in the same database and ZIP format.
function archiveBlob(row){
 if(row.encoding==='arraybuffer-v1'){
  if(!(row.payload instanceof ArrayBuffer))return null;
  return new Blob([row.payload],{type:'application/zip'});
 }
 return row.blob instanceof Blob?row.blob:null;
}
async function rawRows(){
 const db=await backupDB();
 try{const t=db.transaction('archives','readonly'),p=done(t),rows=await req(t.objectStore('archives').getAll());await p;return rows.sort((a,b)=>b.created-a.created);}
 finally{db.close();}
}
async function list(){
 return (await rawRows()).map(row=>{const {payload,...meta}=row;return {...meta,blob:archiveBlob(row)};});
}
async function persist(row){
 const db=await backupDB();
 try{
  const t=db.transaction('archives','readwrite'),p=done(t),s=t.objectStore('archives');
  let failure=null;
  // Abort notifications from queued deletes must not overwrite the root error.
  const track=r=>{r.onerror=()=>{if(!failure)failure=r.error;};return r;};
  // Capture synchronous as well as asynchronous write failures; an aborted
  // transaction must roll back both insertion and pruning.
  const get=track(s.getAll());
  get.onsuccess=()=>{
   try{
    const old=get.result.sort((a,b)=>b.created-a.created);
    for(const x of old.slice(1))track(s.delete(x.id));
    track(s.put(row));
   }catch(e){failure=e;t.abort();}
  };
  try{await p;}catch(e){throw failure||e;}
 }finally{db.close();}
}
async function save(blob,reason='manual'){
 if(!(blob instanceof Blob)||!blob.size)throw Error('备份文件为空');
 const counts=await appCounts();
 if(!counts.sessions)throw Error('没有会话可创建快照');
 const sha256=await hash(blob),row={id:crypto.randomUUID(),created:Date.now(),reason,counts,sha256,bytes:blob.size};
 try{await persist({...row,blob});}
 catch(e){
  // Do not retry quota, permissions, or unrelated transaction errors.
  if(!/Error preparing Blob\/File data to be stored in object store/i.test(e?.message||''))throw e;
  const payload=await blob.arrayBuffer();
  if(payload.byteLength!==row.bytes)throw Error('备份文件长度异常');
  await persist({...row,encoding:'arraybuffer-v1',payload});
 }
 return {id:row.id,sha256,bytes:row.bytes,counts};
}
async function verified(id){
 const db=await backupDB();
 let row;
 try{const t=db.transaction('archives','readonly'),p=done(t);row=await req(t.objectStore('archives').get(id));await p;}
 finally{db.close();}
 if(!row)throw Error('快照不存在');
 const blob=archiveBlob(row);
 if(!blob||blob.size!==row.bytes||await hash(blob)!==row.sha256)throw Error('快照完整性校验失败，拒绝恢复');
 const {payload,...meta}=row;
 return {...meta,blob};
}
function download(blob,name){
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function filename(row){return 'DeepHub-backup-'+new Date(row.created).toISOString().replace(/[:.]/g,'-')+'.zip';}
function text(n){return n==null?'未知':(n/(1024*1024)).toFixed(1)+' MiB';}
let factory=null,busy=false;
async function status(){
 const [counts,estimate,persistent,rows]=await Promise.all([appCounts(),navigator.storage?.estimate?.().catch(()=>null)??null,navigator.storage?.persisted?.().catch(()=>false)??false,rawRows()]);
 return {counts,estimate,persistent,snapshots:rows.map(({blob,payload,...r})=>r),standalone:!!(navigator.standalone||matchMedia('(display-mode: standalone)').matches)};
}
async function beforeImport(){
 const counts=await appCounts();
 if(counts.sessions!==counts.sessionSummaries)throw Error('会话与索引不一致，已停止导入。请先备份并检查现有数据。');
 if(!counts.sessions)return null;
 if(!factory)throw Error('备份入口尚未初始化，请先打开数据管理并创建快照');
 if(busy)throw Error('正在创建备份，请稍后再导入');
 busy=true;
 try{return await save(await factory(),'before-import');}
 catch(e){alert('导入已停止：无法创建导入前快照。原会话未修改。请先导出独立 ZIP 备份。原因：'+e.message);throw e;}
 finally{busy=false;}
}
async function captureExport(blob){
 // External export must still work when local snapshot is unavailable.
 try{if((await appCounts()).sessions)await save(blob,'export');}
 catch(e){console.warn('DeepHub local snapshot unavailable:',e.message);alert('本地快照未创建：'+e.message+'。仍将发起独立文件下载，请确认文件已保存。');}
}
function openPanel(){
 if(document.getElementById('dh-storage-panel'))return;
 const shade=document.createElement('div');shade.id='dh-storage-panel';shade.style.cssText='position:fixed;inset:0;background:#0009;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:16px;';
 const box=document.createElement('section');box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.style.cssText='background:#fff;color:#161616;width:min(100%,460px);max-height:82vh;overflow:auto;padding:16px;border-radius:14px;box-sizing:border-box;font:14px/1.5 system-ui';
 shade.append(box);document.body.append(shade);
 const heading=document.createElement('h3');heading.textContent='数据安全与备份';box.append(heading);
 const details=document.createElement('p');details.textContent='正在读取实际数据库…';box.append(details);
 const notice=document.createElement('p');notice.style.cssText='color:#555;white-space:pre-wrap';notice.textContent='本地快照仍可能随浏览器数据一起删除。独立 ZIP 请保存至「文件」或 iCloud Drive，再用原有数据管理中的导入功能恢复。原版备份包含会话和本地图片，但其他附件只有文件信息，不包含 API Key。';box.append(notice);
 const controls=document.createElement('div');controls.style.cssText='display:flex;flex-wrap:wrap;gap:8px;';box.append(controls);
 const rows=document.createElement('div');box.append(rows);
 const message=document.createElement('p');message.setAttribute('role','status');message.style.whiteSpace='pre-wrap';box.append(message);
 function button(label,fn,parent=controls){
  const b=document.createElement('button');b.type='button';b.textContent=label;b.style.cssText='border:1px solid #999;background:#f6f6f6;color:#222;border-radius:7px;padding:9px;cursor:pointer';parent.append(b);
  b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){message.textContent='操作失败：'+e.message;}finally{b.disabled=false;}};return b;
 }
 async function refresh(){
  const s=await status(),e=s.estimate;
  details.textContent='会话 '+s.counts.sessions+' 条；摘要索引 '+s.counts.sessionSummaries+' 条；附件记录 '+s.counts.files+' 条。'+(s.counts.sessions!==s.counts.sessionSummaries?' 会话与索引数量不一致，请立即备份并检查。':'')+' 持久化：'+(s.persistent?'已获授权':'未获授权或不支持')+'；主屏幕运行：'+(s.standalone?'是':'否')+'；来源存储 '+text(e?.usage)+' / '+text(e?.quota)+'。';
  rows.replaceChildren();
  for(const x of s.snapshots){
   const line=document.createElement('div');line.style.cssText='border-top:1px solid #ddd;margin-top:10px;padding-top:8px';
   const d=document.createElement('p');d.textContent=new Date(x.created).toLocaleString()+' · '+x.counts.sessions+' 会话 · '+text(x.bytes)+' · '+(x.reason==='before-import'?'导入前':'手动/导出');line.append(d);rows.append(line);
   button('校验并下载 ZIP',async()=>{const row=await verified(x.id);download(row.blob,filename(row));message.textContent='已通过 SHA-256 校验并发起下载。请在系统「文件」中确认。';},line);
   button('下载校验码',async()=>{const row=await verified(x.id);download(new Blob([row.sha256+'  '+filename(row)+'\n'],{type:'text/plain'}),filename(row)+'.sha256');message.textContent='校验码文件已发起下载。';},line);
  }
  if(!s.snapshots.length)rows.textContent='尚无本地快照。';
 }
 button('申请持久化',async()=>{const ok=await navigator.storage?.persist?.();message.textContent=ok?'已获得持久化权限（仍需独立备份）':'系统未授予权限；请添加到主屏幕，并保存独立备份。';await refresh();});
 button('创建本地快照',async()=>{if(busy||!factory)throw Error('备份功能尚未就绪或正在运行');busy=true;try{message.textContent='正在生成原格式 ZIP…';await save(await factory());message.textContent='本地快照已事务提交。请下载独立 ZIP。';await refresh();}finally{busy=false;}});
 button('刷新',refresh);button('关闭',()=>shade.remove());
 refresh().catch(e=>{details.textContent='读取失败：'+e.message;});
}
window.DHPWAStorage={status,appCounts,save,verified,list,beforeImport,captureExport,openPanel,setFactory(f){factory=f;},hash};
})();
