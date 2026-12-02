(()=>{
  'use strict';
  if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(e=>console.warn('DeepHub offline cache unavailable',e.message));
  // Request storage persistence only when supported, never clear existing chat databases.
  window.DHPWA={async storageStatus(){
    return {persistent:await navigator.storage?.persisted?.()??false,estimate:await navigator.storage?.estimate?.()};
  },async requestPersistence(){return await navigator.storage?.persist?.()??false;}};
})();