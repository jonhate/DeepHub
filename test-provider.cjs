const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
function suite(path,expectFailure){
 const src=fs.readFileSync(path,'utf8');const chunk=src.slice(src.indexOf('const dhEl='),src.indexOf('const dhProviderBadge='));
 // Execute the original React DOM validation function and actual provider component, not a replacement form.
 const v=src.slice(src.indexOf('var eb=U({menuitem:'),src.indexOf('function ew(e,t)'));assert.match(v,/Error\(d\(137,e\)\)/);
 const hooks=[];let i=0;const state={providers:[{id:'native',name:'DeepSeek 官方',kind:'native',base:'https://api.deepseek.com',selected:'deepseek-flash',models:[{id:'deepseek-flash',currency:'CNY',auto:true}]}],active:'native'};
 const ctx={a:{jsx:(type,props)=>({type,props})},s:{useState:init=>{let j=i++;if(!(j in hooks))hooks[j]=init;return [hooks[j],v=>hooks[j]=typeof v==='function'?v(hooks[j]):v]}},u:{t0:fn=>fn({apiKey:''})},eg:fn=>fn({streaming:{}}),dhProviders:fn=>fn(state),dhNativeID:'native',dhBase:x=>x,dhProviderCommit:p=>Object.assign(state,p),U:Object.assign,d:(code,tag)=>'React '+code+': '+tag};
 vm.createContext(ctx);vm.runInContext(v+';'+chunk+'\n globalThis.render=dhProviderPanel;globalThis.validate=ek;',ctx);
 function walk(node,fn){if(!node||typeof node!=='object')return;if(Array.isArray(node))return node.forEach(n=>walk(n,fn));fn(node);walk(node.props.children,fn)}
 function render(){i=0;const tree=ctx.render();walk(tree,n=>ctx.validate(n.type,n.props));return tree}
 function button(label){let n;walk(render(),x=>{if(x.type==='button'&&x.props.children===label)n=x});assert.ok(n,label);n.props.onClick()}
 function input(label,value){let n;walk(render(),x=>{if(x.type==='label'&&Array.isArray(x.props.children)&&x.props.children[0]===label)n=x.props.children[1]});assert.ok(n,label);n.props.onChange({target:{value}})}
 if(expectFailure){button('自定义');assert.throws(render,/React 137: input/);console.log('PASS original white screen reproduced: React 137');return}
 for(const label of ['自定义','OpenAI','Gemini','硅基流动','DeepSeek 备用账号','编辑 / 费率']){button(label);render();button('取消');render();console.log('PASS open/cancel '+label)}
 button('自定义');input('名称','测试供应商');input('Base URL','https://example.com/v1');input('API Key','test-not-real');input('模型 ID','test-model');button('显示 Key');render();button('隐藏 Key');button('＋ 添加模型');render();button('移除此模型');render();button('保存并启用');render();assert.equal(state.providers.at(-1).name,'测试供应商');assert.equal(state.active,state.providers.at(-1).id);console.log('PASS form editing, key visibility, add/remove model, save and activate (mock storage)');
}
if(process.argv[2]==='--fixed-only')suite(process.argv[3],false);
else {suite(process.argv[2],true);suite(process.argv[3],false);}
