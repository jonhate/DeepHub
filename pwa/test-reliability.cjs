const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const mem=new Map(),elements=[];let writeFail=false,readFail=false,counts={sessions:2,sessionSummaries:2};
const localStorage={getItem(k){if(readFail)throw Error('injected read');return mem.get(k)??null},setItem(k,v){if(writeFail)throw Error('injected quota');mem.set(k,String(v))},removeItem(k){if(writeFail)throw Error('injected quota');mem.delete(k)}};
const element=()=>({dataset:{},style:{},setAttribute(){},append(){},remove(){}});
const document={body:{append(x){elements.push(x)}},createElement:element};
const window={DHPWAStorage:{appCounts:async()=>counts}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'reliability.js'),'utf8'),{window,document,localStorage});
const d=window.DHReliability;
(async()=>{
 d.write('native','OLD');assert.equal(d.read('native'),'OLD');
 writeFail=true;assert.throws(()=>d.write('native','NEW'),/保存失败/);writeFail=false;assert.equal(d.read('native'),'OLD');
 readFail=true;assert.equal(d.read('native'),null);readFail=false;assert.throws(()=>d.write('native','NEW'),/拒绝覆盖/);assert.equal(d.read('native'),'OLD');
 await d.verifyIndex(2);counts={sessions:2,sessionSummaries:0};await assert.rejects(d.verifyIndex(0),/Session index mismatch/);
 const out=[];for await(const item of d.exportSessions({sessions:[{id:'a',title:'A'}],sessionCache:{}},async()=>({id:'a',messages:[{content:'fixture'}]})))out.push(item);
 assert.equal(out[0].messages[0].content,'fixture');
 await assert.rejects(async()=>{for await(const item of d.exportSessions({sessions:[{id:'b'}],sessionCache:{}},async()=>null)){}},/会话读取失败/);
 assert.ok(elements.length>=4);
 console.log('PASS credential readback, quota failure, blocked overwrite, index mismatch, complete snapshot');
})().catch(e=>{console.error(e);process.exitCode=1});
