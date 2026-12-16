/* =============================================================================
 * app.js —— 启动与交互总装
 *
 * 只做三件事：
 *   1) 启动顺序：设置 → 主题 → 会话恢复 → 渲染 → 桥事件订阅 → 抽干原生队列
 *   2) 把界面上的点击/输入接到 store / chat / settings
 *   3) 兜住边缘情况：无 Key、401、官网模式、Esc、滚到底、离线降级
 * 渲染逻辑全在 ui.js / markdown.js，这里不拼 HTML。
 * ============================================================================= */
(function (global) {
  'use strict';

  var DS = global.DS;
  var cfg = DS.cfg;
  var dom = DS.dom;
  var util = DS.util;

  var booted = false;
  var drawerOpen = false;
  var menuOpen = false;
  var composing = false;
  var webModeActive = false;

  function E() { return DS.ui.els(); }

  /* =========================================================================
   * 一、抽屉
   * ====================================================================== */
  function openDrawer() {
    if (drawerOpen) return;
    DS.ui.renderDrawer();
    dom.show(dom.byId('drawerMask'), true);
    document.body.classList.add('drawer-open');
    drawerOpen = true;
  }

  function closeDrawer() {
    if (!drawerOpen) return;
    document.body.classList.remove('drawer-open');
    drawerOpen = false;
    setTimeout(function () {
      if (!drawerOpen) dom.show(dom.byId('drawerMask'), false);
    }, 260);
  }

  function toggleDrawer() { drawerOpen ? closeDrawer() : openDrawer(); }

  /* =========================================================================
   * 二、模型选择气泡
   * ====================================================================== */
  function syncMenuChecked() {
    var menu = dom.byId('modelMenu');
    if (!menu) return;
    var cur = DS.settings.get().model;
    dom.$$('.pop-item', menu).forEach(function (b) {
      var on = b.getAttribute('data-model') === cur;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  function positionMenu() {
    var menu = dom.byId('modelMenu');
    var btn = dom.byId('btnModel');
    if (!menu || !btn) return;
    var r = btn.getBoundingClientRect();
    var mw = menu.offsetWidth || 232;
    var mh = menu.offsetHeight || 120;
    var gap = 8;
    var left = Math.min(r.left, global.innerWidth - mw - gap);
    if (left < gap) left = gap;
    var top = r.top - mh - gap;
    if (top < gap) top = Math.min(global.innerHeight - mh - gap, r.bottom + gap);
    if (top < gap) top = gap;
    menu.style.left = Math.round(left) + 'px';
    menu.style.top = Math.round(top) + 'px';
  }

  function openMenu() {
    var menu = dom.byId('modelMenu');
    var btn = dom.byId('btnModel');
    if (!menu) return;
    syncMenuChecked();
    dom.show(menu, true);
    menuOpen = true;
    if (btn) btn.setAttribute('aria-expanded', 'true');
    positionMenu();
  }

  function closeMenu() {
    var menu = dom.byId('modelMenu');
    var btn = dom.byId('btnModel');
    if (menu) dom.show(menu, false);
    menuOpen = false;
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function setModel(model) {
    var m = model === cfg.MODEL_REASONER ? cfg.MODEL_REASONER : cfg.MODEL_CHAT;
    DS.settings.patch({ model: m });
    if (DS.settings.syncTempHint) DS.settings.syncTempHint();
    DS.ui.renderTopbar();
    DS.toast('已切换到 ' + m);
  }

  /* =========================================================================
   * 三、发送 / 停止
   * ====================================================================== */
  function needKey() {
    var s = DS.settings.get();
    if (s.hasKey) return false;
    DS.toast('请先在设置里填写 API Key');
    DS.settings.open({ focusKey: true, hint: '未检测到 API Key，填入后点「保存并测试」' });
    return true;
  }

  function doSend() {
    if (DS.chat.isBusy()) { DS.chat.abort(); return; }
    var input = dom.byId('input');
    if (!input) return;
    var text = String(input.value || '');
    if (!text.trim()) { input.focus(); return; }
    if (needKey()) return;

    closeMenu();
    input.value = '';
    DS.ui.autosize();
    DS.ui.updateSendState();

    var conv = DS.store.current();
    var emptyBefore = !conv || !conv.messages.length;
    DS.chat.submit(text);
    if (emptyBefore) DS.ui.updateWelcome();
  }

  function fillInput(text, autoSend) {
    var input = dom.byId('input');
    if (!input) return;
    input.value = text || '';
    DS.ui.autosize();
    DS.ui.updateSendState();
    if (autoSend) { doSend(); return; }
    input.focus();
    try {
      var n = input.value.length;
      input.setSelectionRange(n, n);
    } catch (e) { /* ignore */ }
  }

  /* =========================================================================
   * 四、会话操作
   * ====================================================================== */
  function newChat() {
    closeDrawer();
    closeMenu();
    if (DS.chat.isBusy()) DS.chat.abort();
    DS.store.newConversation();
    DS.ui.renderAll();
    var input = dom.byId('input');
    if (input) input.focus();
  }

  function openConv(id) {
    if (!id) return;
    if (DS.chat.isBusy() && DS.chat.activeInfo && DS.chat.activeInfo().convId !== id) {
      DS.chat.abort();
    }
    DS.store.setCurrent(id);
    DS.ui.renderAll();
    closeDrawer();
  }

  function renameConv(id) {
    var c = DS.store.get(id) || DS.store.current();
    if (!c) return;
    DS.promptText('重命名对话', c.title || '', { maxlength: 60 }).then(function (t) {
      if (!t) return;
      DS.store.rename(c.id, t);
      DS.ui.renderTopbar();
      DS.ui.renderDrawer();
    });
  }

  function removeConv(id) {
    var c = DS.store.get(id);
    if (!c) return;
    var n = c.messages.length;
    DS.confirm('删除对话「' + (c.title || '新对话') + '」' + (n ? '（' + n + ' 条消息）' : '') + '？此操作不可恢复。',
      { title: '删除对话', okText: '删除', danger: true }).then(function (ok) {
      if (!ok) return;
      if (DS.chat.isBusy() && DS.chat.activeInfo && DS.chat.activeInfo().convId === id) DS.chat.abort();
      DS.store.remove(id);
      DS.ui.renderAll();
      DS.toast('已删除');
    });
  }

  function convMenu(id) {
    var c = DS.store.get(id);
    if (!c) return;
    DS.modal({
      title: c.title || '新对话',
      message: '共 ' + c.messages.length + ' 条消息 · ' + util.fmtWhen(c.updatedAt),
      actions: [
        { label: '重命名', value: 'rename', kind: 'ghost' },
        { label: '删除', value: 'delete', kind: 'danger' },
        { label: '取消', value: null, kind: 'ghost' }
      ]
    }).then(function (r) {
      if (!r) return;
      if (r.value === 'rename') renameConv(id);
      else if (r.value === 'delete') removeConv(id);
    });
  }

  function clearAll() {
    DS.confirm('清空全部对话？所有本地记录都会被删除。', {
      title: '清空全部对话', okText: '继续', danger: true
    }).then(function (ok) {
      if (!ok) return;
      return DS.confirm('最后确认：删除后无法恢复，确定继续吗？', {
        title: '二次确认', okText: '确定清空', danger: true
      });
    }).then(function (ok2) {
      if (!ok2) return;
      if (DS.chat.isBusy()) DS.chat.abort();
      DS.store.clearAll();
      DS.ui.renderAll();
      DS.toast('已清空');
    });
  }

  /* =========================================================================
   * 五、官网模式
   * ====================================================================== */
  function showWebMode(on) {
    webModeActive = !!on;
    var el = dom.byId('webMode');
    if (!el) return;
    dom.show(el, !!on);
    if (on) closeDrawer();
  }

  function goWeb() {
    DS.bridge.setMode('web');
    showWebMode(true);
  }

  function goLocal() {
    DS.bridge.setMode('api');
    showWebMode(false);
    DS.ui.renderAll();
  }

  /* =========================================================================
   * 六、消息流事件委托
   * ====================================================================== */
  function msgIdOf(node) {
    var art = node && node.closest ? node.closest('[data-msg-id]') : null;
    return art ? art.getAttribute('data-msg-id') : null;
  }

  function onMsgsClick(ev) {
    var target = ev.target;
    if (!target || !target.closest) return;

    /* 外链：交给系统浏览器 */
    var a = target.closest('a[data-ext]');
    if (a) {
      ev.preventDefault();
      DS.bridge.openExternal(a.getAttribute('href') || '');
      return;
    }

    var btn = target.closest('[data-act]');
    if (!btn || !this.contains(btn)) return;
    var act = btn.getAttribute('data-act');

    if (act === 'copy-code') {
      var box = btn.closest('.codeblock');
      var code = box ? box.querySelector('pre code') || box.querySelector('pre') : null;
      var src = code ? (code.textContent || '') : '';
      if (DS.bridge.copyText(src)) DS.ui.flashCopy(btn);
      else DS.toast('复制失败');
      return;
    }

    var msgId = msgIdOf(btn);
    var conv = DS.store.current();
    if (!conv || !msgId) return;

    if (act === 'toggle-think') {
      DS.ui.toggleThink(btn);
      return;
    }

    if (act === 'copy-msg') {
      var m = DS.store.getMessage(conv.id, msgId);
      if (!m) return;
      var okCopy = DS.bridge.copyText(m.content || '');
      DS.toast(okCopy ? '已复制全文' : '复制失败');
      if (okCopy) {
        btn.classList.add('done');
        setTimeout(function () { btn.classList.remove('done'); }, 1200);
      }
      return;
    }

    if (act === 'regen') {
      DS.chat.regenerate(msgId);
      DS.ui.updateWelcome();
      return;
    }

    if (act === 'del-turn') {
      DS.confirm('删除这一轮对话？', { title: '删除', okText: '删除', danger: true }).then(function (ok) {
        if (!ok) return;
        DS.store.removeTurn(conv.id, msgId);
        DS.ui.renderAll();
      });
      return;
    }

    if (act === 'retry') {
      DS.chat.regenerate(msgId);
      return;
    }
  }

  function onDrawerClick(ev) {
    var target = ev.target;
    if (!target || !target.closest) return;
    var btn = target.closest('[data-act]');
    if (!btn || !this.contains(btn)) return;
    var act = btn.getAttribute('data-act');
    var item = btn.closest('[data-conv-id]');
    var id = item ? item.getAttribute('data-conv-id') : null;

    if (act === 'open-conv') openConv(id);
    else if (act === 'conv-menu') convMenu(id);
  }

  /* =========================================================================
   * 七、原生事件
   * ====================================================================== */
  function onNative(evt) {
    if (!evt || !evt.type) return;

    /* 聊天事件 */
    if (DS.chat.handleEvent(evt)) return;

    /* 连接测试结果 */
    if (DS.settings.handleEvent(evt)) return;

    if (evt.type === 'ready') {
      DS.settings.refreshKeyState();
      return;
    }
  }

  function bindBus() {
    DS.bus.on('conv:changed', function () {
      DS.ui.renderDrawer();
      DS.ui.renderTopbar();
    });
    DS.bus.on('conv:removed', function () { DS.ui.renderDrawer(); });
    DS.bus.on('conv:renamed', function () {
      DS.ui.renderDrawer();
      DS.ui.renderTopbar();
    });
    DS.bus.on('store:cleared', function () {
      DS.ui.renderDrawer();
      DS.ui.renderTopbar();
    });

    DS.bus.on('chat:settled', function (p) {
      DS.ui.renderTopbar();
      DS.ui.updateWelcome();
      if (p && p.status === 'error' && p.error) {
        /* 401 / 402 这类是配置问题，直接把设置面板递到手上 */
        if (p.error.code === '401') {
          DS.settings.open({ focusKey: true, hint: 'API Key 无效或已失效，请重新填写后测试' });
        } else if (p.error.code === '402') {
          DS.toast('账户余额不足');
        }
      }
    });

    DS.bus.on('chat:error', function (p) {
      if (!p || !p.error) return;
      if (p.error.code === '401') return;                 /* 由 chat:settled 统一处理 */
      if (p.error.retryable === false) return;
    });

    DS.bus.on('settings:changed', function (p) {
      if (p && p.patch && p.patch.model) DS.ui.renderTopbar();
    });
  }

  /* =========================================================================
   * 八、绑定
   * ====================================================================== */
  function bind() {
    /* 顶栏 */
    dom.on(dom.byId('btnDrawer'), 'click', toggleDrawer);
    dom.on(dom.byId('btnDrawerClose'), 'click', closeDrawer);
    dom.on(dom.byId('drawerMask'), 'click', closeDrawer);
    dom.on(dom.byId('btnNew'), 'click', newChat);
    dom.on(dom.byId('btnNewChatDrawer'), 'click', newChat);
    dom.on(dom.byId('btnSettings'), 'click', function () { DS.settings.open(); });
    dom.on(dom.byId('btnSettingsDrawer'), 'click', function () {
      closeDrawer();
      DS.settings.open();
    });
    dom.on(dom.byId('convTitle'), 'click', function () { renameConv(DS.store.currentId()); });

    /* 抽屉列表 */
    dom.on(dom.byId('drawerList'), 'click', onDrawerClick);

    /* 消息流 */
    dom.on(dom.byId('msgs'), 'click', onMsgsClick);

    /* 欢迎页建议卡片 */
    dom.on(dom.byId('welcomeCards'), 'click', function (ev) {
      var card = ev.target && ev.target.closest ? ev.target.closest('[data-fill]') : null;
      if (!card || !this.contains(card)) return;
      fillInput(card.getAttribute('data-fill') || '', false);
    });

    /* 输入区 */
    var input = dom.byId('input');
    dom.on(input, 'input', function () {
      DS.ui.autosize();
      DS.ui.updateSendState();
    });
    dom.on(input, 'compositionstart', function () { composing = true; });
    dom.on(input, 'compositionend', function () {
      composing = false;
      DS.ui.autosize();
      DS.ui.updateSendState();
    });
    dom.on(input, 'keydown', function (ev) {
      if (ev.key !== 'Enter') return;
      if (ev.shiftKey) return;                    /* Shift+Enter 换行 */
      if (composing || ev.isComposing || ev.keyCode === 229) return;  /* 输入法候选 */
      ev.preventDefault();
      doSend();
    });

    dom.on(dom.byId('btnSend'), 'click', function () {
      doSend();
    });

    /* 模型切换 */
    dom.on(dom.byId('btnModel'), 'click', function (ev) {
      ev.stopPropagation();
      if (menuOpen) closeMenu(); else openMenu();
    });
    dom.on(dom.byId('modelMenu'), 'click', function (ev) {
      var item = ev.target && ev.target.closest ? ev.target.closest('[data-model]') : null;
      if (!item) return;
      setModel(item.getAttribute('data-model'));
      closeMenu();
    });

    /* 点空白关气泡（用 pointerdown，避免与按钮 click 抢） */
    document.addEventListener('pointerdown', function (ev) {
      if (!menuOpen) return;
      var menu = dom.byId('modelMenu');
      var btn = dom.byId('btnModel');
      if (menu && menu.contains(ev.target)) return;
      if (btn && btn.contains(ev.target)) return;
      closeMenu();
    }, true);

    /* 让模型气泡跟随滚动/旋转 */
    global.addEventListener('resize', function () { if (menuOpen) positionMenu(); });
    dom.on(dom.byId('stream'), 'scroll', function () {
      if (menuOpen) closeMenu();
    }, { passive: true });

    /* 官网模式 */
    dom.on(dom.byId('btnOpenWeb'), 'click', goWeb);
    dom.on(dom.byId('btnWebMode'), 'click', function () {
      closeDrawer();
      goWeb();
    });
    dom.on(dom.byId('btnBackLocal'), 'click', goLocal);

    /* 设置面板里的危险操作 */
    dom.on(dom.byId('btnClearAll'), 'click', clearAll);

    /* Esc：按层级关闭 */
    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape') return;
      if (DS.escLayer()) return;
      if (menuOpen) { closeMenu(); return; }
      if (DS.settings.isOpen()) { DS.settings.close(); return; }
      if (drawerOpen) { closeDrawer(); return; }
    });
  }

  /* =========================================================================
   * 九、启动
   * ====================================================================== */
  function boot() {
    if (booted) return;
    booted = true;

    DS.ui.init();

    /* 1) 设置 + 主题（先上主题，避免白屏闪一下） */
    var s = DS.settings.load();
    DS.settings.applyTheme(s.theme);
    DS.settings.init();

    /* 2) 会话恢复 */
    DS.store.load();
    if (!DS.store.current()) DS.store.newConversation();

    /* 3) 首屏渲染 */
    DS.ui.renderAll();
    DS.ui.autosize();
    DS.ui.updateSendState();
    DS.settings.renderKeyHint();

    /* 4) 订阅原生事件并抽干队列 */
    bindBus();
    DS.bridge.on(onNative);
    DS.bridge.start();

    /* 5) 交互 */
    bind();

    /* 6) 官网模式（原生可能已经切过去了） */
    var mode = DS.bridge.getMode();
    if (mode === 'web') showWebMode(true);

    /* 7) 设备信息（版本号进设置面板「关于」） */
    var info = DS.bridge.deviceInfo();
    if (info && info.appVersion) {
      var ver = dom.byId('appVersion');
      if (ver) ver.textContent = info.appVersion;
    }

    /* 8) 就绪 */
    global.__DS_READY__ = true;

    var bootEl = dom.byId('boot');
    if (bootEl) {
      bootEl.classList.add('hide');
      setTimeout(function () { dom.show(bootEl, false); }, 240);
    }

    DS.bus.emit('app:ready', {
      convs: DS.store.state().convs.length,
      bridge: DS.bridge.available(),
      hasKey: !!DS.settings.get().hasKey
    });
  }

  DS.app = {
    boot: boot,
    newChat: newChat,
    openConv: openConv,
    renameConv: renameConv,
    removeConv: removeConv,
    clearAll: clearAll,
    setModel: setModel,
    fillInput: fillInput,
    doSend: doSend,
    showWebMode: showWebMode,
    openDrawer: openDrawer,
    closeDrawer: closeDrawer
  };

  /* 脚本在 body 末尾，DOM 已就绪；仍保留 DOMContentLoaded 兜底 */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

})(window);
