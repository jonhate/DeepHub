/* DeepHub: symmetrical touch drawer, with axis lock and cancellable settling. */
(()=>{
  const root=document.documentElement;
  const drawer='.drawer-ac14ac', mask='.drawerMask-ac14ac';
  const header='[aria-label="打开边栏"],[aria-label="Open sidebar"]';
  let g=null, frame=0, timer=0, settling=false, suppressUntil=0;
  const width=()=>document.querySelector(drawer)?.offsetWidth||Math.min(300,Math.max(1,innerWidth-48));
  const clamp=(x,w)=>Math.max(-w,Math.min(0,x));
  const paint=(x,w)=>{x=clamp(x,w);root.style.setProperty('--dh-drawer-x',`${x}px`);root.style.setProperty('--dh-drawer-mask',String(.24*(1+x/w)));root.style.setProperty('--dh-drawer-opacity',String(1+x/w))};
  const clear=()=>{root.classList.remove('dh-drawer-drag','dh-drawer-settle','dh-drawer-tap');root.style.removeProperty('--dh-drawer-x');root.style.removeProperty('--dh-drawer-mask');root.style.removeProperty('--dh-drawer-opacity')};
  const cancelFrame=()=>{if(frame){cancelAnimationFrame(frame);frame=0}};
  const flush=()=>{frame=0;if(g?.active)paint(g.pos,g.w)};
  function settle(open,w){
    cancelFrame();clearTimeout(timer);settling=true;
    root.classList.remove('dh-drawer-drag','dh-drawer-tap');root.classList.add('dh-drawer-settle');
    paint(open?0:-w,w);
    const done=()=>{if(!open&&lH.getState().open)lB();settling=false;clear()};
    if(typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches)done();else timer=setTimeout(done,220);
  }
  function finish(p,cancel=false){
    if(!g)return;const s=g;g=null;cancelFrame();
    if(!s.active)return;
    if(!lH.getState().open){clear();return}
    // Keep final dragged position even if the last animation frame has not run yet.
    if(p)s.pos=clamp((s.open?0:-s.w)+p.clientX-s.x,s.w);
    paint(s.pos,s.w);
    // Flush the current pose before starting the transition (important for quick flicks).
    document.querySelector(drawer)?.getBoundingClientRect();
    const delta=p?p.clientX-s.x:s.dx, directed=s.open?-delta:delta;
    const speed=(s.open?-1:1)*s.v;
    const recent=performance.now()-s.lastT<100;
    const moved=directed>=s.w*.35 || (directed>=32&&speed>.38&&recent);
    const dest=cancel?s.open:(moved?!s.open:s.open);
    suppressUntil=performance.now()+400;settle(dest,s.w);
  }
  document.addEventListener('touchstart',e=>{
    if(g){finish(null,true);return}
    if(settling||e.touches.length!==1)return;
    suppressUntil=0;
    const open=!!lH.getState().open,t=e.target;
    if(t?.closest?.('textarea,input,select,[contenteditable="true"],pre,code,[role="dialog"],[role="slider"]'))return;
    if(open){if(!t?.closest?.(drawer+','+mask))return;}
    else{if(!document.querySelector(header)||t?.closest?.('button,a,'+drawer))return;}
    const p=e.touches[0];g={open,w:width(),x:p.clientX,y:p.clientY,id:p.identifier,dx:0,pos:open?0:-width(),lastX:p.clientX,lastT:performance.now(),v:0,active:false};
  },{passive:true});
  document.addEventListener('touchmove',e=>{
    if(!g)return;if(e.touches.length!==1){finish(null,true);return}
    const p=e.touches[0];if(p.identifier!==g.id){finish(null,true);return}
    const dx=p.clientX-g.x,dy=p.clientY-g.y,directed=(g.open?-1:1)*dx;
    if(!g.active){
      if(directed< -12 || (Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)*.8)){g=null;return}
      if(directed<12||directed<Math.abs(dy)*1.6)return;
      clear();root.classList.add('dh-drawer-drag');g.active=true;
      g.pos=clamp((g.open?0:-g.w)+dx,g.w);paint(g.pos,g.w);
      if(!g.open)lV();
    }
    if(e.cancelable)e.preventDefault();
    const now=performance.now();g.v=(p.clientX-g.lastX)/Math.max(1,now-g.lastT);g.lastX=p.clientX;g.lastT=now;g.dx=dx;
    g.pos=clamp((g.open?0:-g.w)+dx,g.w);if(!frame)frame=requestAnimationFrame(flush);
  },{passive:false});
  document.addEventListener('touchend',e=>{if(!g)return;const p=Array.from(e.changedTouches).find(p=>p.identifier===g.id);if(p)finish(p)},{passive:true});
  document.addEventListener('touchcancel',()=>finish(null,true),{passive:true});
  // An actual swipe must not activate the chat row or underlying mask on release.
  document.addEventListener('click',e=>{if(e.detail!==0&&performance.now()<suppressUntil){e.preventDefault();e.stopImmediatePropagation();suppressUntil=0}},true);
})();
