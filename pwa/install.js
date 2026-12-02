(()=>{
  'use strict';
  if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(e=>console.warn('DeepHub offline cache unavailable',e.message));
  if(location.hostname.endsWith('.github.io') && location.pathname.split('/').filter(Boolean).length){
    setTimeout(()=>{if(window.DHUpdate?.dialog)window.DHUpdate.dialog('开发测试站点','此 GitHub Pages 预览与同账户其他网站共享浏览器来源。只使用临时测试 API Key 和虚构对话；不要导入客户数据或长期使用真实密钥。正式版应使用独立域名。',[['了解',null]]);},1000);
  }
  // Request storage persistence only when supported, never clear existing chat databases.
  window.DHPWA={async storageStatus(){
    return {persistent:await navigator.storage?.persisted?.()??false,estimate:await navigator.storage?.estimate?.()};
  },async requestPersistence(){return await navigator.storage?.persist?.()??false;}};
})();