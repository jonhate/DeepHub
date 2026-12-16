/* =============================================================================
 * core.js —— 命名空间 / 工具函数 / 事件总线 / DOM 助手 / Toast / 通用弹窗
 * 必须最先加载。所有模块挂到 window.DS 下（经典脚本，不用 ES module）。
 * ============================================================================= */
(function (global) {
  'use strict';

  var DS = global.DS || (global.DS = {});

  DS.version = '1.0.0';

  DS.cfg = {
    MODEL_CHAT: 'deepseek-chat',
    MODEL_REASONER: 'deepseek-reasoner',
    STORE_KEY: 'conversations',
    STORE_VERSION: 1,
    /* 流式重绘节流：16~30ms（约 1~2 帧），绝不逐字符重排 */
    STREAM_RENDER_MS: 24,
    /* 会话写盘节流 800ms */
    PERSIST_MS: 800,
    DEFAULT_BASE_URL: 'https://api.deepseek.com',
    DEFAULT_SETTINGS: {
      hasKey: false,
      keyMasked: '',
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-chat',
      temperature: 1.0,
      systemPrompt: '',
      stream: true,
      theme: 'system',
      mode: 'api',
      reasoningExpanded: true,
      fontScale: 1.0
    }
  };

  /* ------------------------------------------------------------------ 工具 */
  var util = {};

  util.esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  var uidSeq = 0;
  util.uid = function (prefix) {
    uidSeq += 1;
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + uidSeq.toString(36);
  };

  util.clamp = function (n, lo, hi) {
    n = Number(n);
    if (!isFinite(n)) n = lo;
    return Math.min(hi, Math.max(lo, n));
  };

  util.nowIso = function () { return new Date().toISOString(); };

  util.fmtTime = function (ts) {
    var d = ts ? new Date(ts) : new Date();
    if (isNaN(d.getTime())) return '';
    var hh = String(d.getHours()).padStart(2, '0');
    var mm = String(d.getMinutes()).padStart(2, '0');
    return hh + ':' + mm;
  };

  /* 聊天列表里的相对时间 */
  util.fmtWhen = function (ts) {
    if (!ts) return '';
    var diff = Date.now() - ts;
    if (diff < 60e3) return '刚刚';
    if (diff < 3600e3) return Math.floor(diff / 60e3) + ' 分钟前';
    if (diff < 86400e3) return Math.floor(diff / 3600e3) + ' 小时前';
    if (diff < 7 * 86400e3) return Math.floor(diff / 86400e3) + ' 天前';
    var d = new Date(ts);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  };

  util.fmtDuration = function (ms) {
    var s = Math.max(0, Math.round((ms || 0) / 1000));
    if (s < 60) return s + 's';
    var m = Math.floor(s / 60);
    var r = s % 60;
    return r ? m + 'm ' + r + 's' : m + 'm';
  };

  /* 尾沿节流：窗口内多次调用只会在窗口结束时执行一次，读的永远是最新状态 */
  util.throttleTail = function (fn, wait) {
    var timer = null;
    return function () {
      if (timer) return;
      timer = setTimeout(function () {
        timer = null;
        fn();
      }, wait);
    };
  };

  util.debounce = function (fn, wait) {
    var timer = null;
    return function () {
      var args = arguments;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        timer = null;
        fn.apply(null, args);
      }, wait);
    };
  };

  util.isWide = function () {
    return (global.innerWidth || 0) >= 900;
  };

  util.copyFallback = function (text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) {
      return false;
    }
  };

  util.pick = function (obj, key, fallback) {
    if (obj && obj[key] !== undefined && obj[key] !== null) return obj[key];
    return fallback;
  };

  DS.util = util;

  /* --------------------------------------------------------------- 事件总线 */
  var handlers = {};

  DS.bus = {
    on: function (name, fn) {
      (handlers[name] || (handlers[name] = [])).push(fn);
      return fn;
    },
    off: function (name, fn) {
      var list = handlers[name];
      if (!list) return;
      var i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    },
    emit: function (name, payload) {
      var list = handlers[name];
      if (!list) return;
      for (var i = 0; i < list.length; i += 1) {
        try {
          list[i](payload);
        } catch (e) {
          if (global.console) console.error('[bus:' + name + ']', e);
        }
      }
    }
  };

  /* -------------------------------------------------------------- DOM 助手 */
  var dom = {};

  dom.$ = function (sel, root) { return (root || document).querySelector(sel); };
  dom.$$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };
  dom.byId = function (id) { return document.getElementById(id); };

  dom.on = function (node, type, fn, opts) {
    if (!node) return;
    node.addEventListener(type, fn, opts || false);
  };

  /* 事件委托 */
  dom.delegate = function (root, type, selector, fn) {
    if (!root) return;
    root.addEventListener(type, function (ev) {
      var t = ev.target;
      while (t && t !== root) {
        if (t.nodeType === 1 && t.matches && t.matches(selector)) {
          fn.call(t, ev, t);
          return;
        }
        t = t.parentNode;
      }
    }, false);
  };

  dom.create = function (tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };

  dom.show = function (el, visible) {
    if (!el) return;
    if (visible) el.removeAttribute('hidden');
    else el.setAttribute('hidden', '');
  };

  DS.dom = dom;

  /* ------------------------------------------------------------------ Toast */
  var toastTimer = null;

  DS.toast = function (msg, opts) {
    opts = opts || {};
    /* 有原生桥就尽量用原生 Toast（更跟手），同时页面内也给一条，便于桌面预览 */
    if (DS.bridge && DS.bridge.available && DS.bridge.available()) {
      try { DS.bridge.toast(msg); } catch (e) { /* ignore */ }
    }
    var root = dom.byId('toastRoot');
    if (!root) return;
    root.textContent = '';
    var el = dom.create('div', 'toast', String(msg || ''));
    root.appendChild(el);
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
      toastTimer = null;
    }, opts.ms || 2000);
  };

  /* ------------------------------------------------------------- 通用弹窗 */
  var modalState = { open: false, prevFocus: null };

  function clearModal() {
    var root = dom.byId('modalRoot');
    if (root) root.innerHTML = '';
    modalState.open = false;
    if (modalState.prevFocus && modalState.prevFocus.focus) {
      try { modalState.prevFocus.focus(); } catch (e) { /* ignore */ }
    }
    modalState.prevFocus = null;
  }

  /**
   * 打开自定义弹窗（不用 window.confirm/prompt：WebView 里样式不可控，且部分实现被拦截）
   * opts: { title, message, input:{value, placeholder, maxlength}, actions:[{label, value, kind}] }
   * 返回 Promise，resolve 为 action.value（取消为 null）；带 input 时 resolve {value, text}
   */
  DS.modal = function (opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var root = dom.byId('modalRoot');
      if (!root) { resolve(null); return; }

      modalState.prevFocus = document.activeElement;
      root.innerHTML = '';

      var mask = dom.create('div', 'modal-mask');
      var box = dom.create('div', 'modal');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');

      if (opts.title) {
        var h = dom.create('h3', null, opts.title);
        box.appendChild(h);
      }
      if (opts.message) {
        box.appendChild(dom.create('p', null, opts.message));
      }

      var inputEl = null;
      if (opts.input) {
        inputEl = document.createElement('input');
        inputEl.className = 'modal-input';
        inputEl.type = 'text';
        inputEl.value = opts.input.value || '';
        inputEl.placeholder = opts.input.placeholder || '';
        if (opts.input.maxlength) inputEl.maxLength = opts.input.maxlength;
        box.appendChild(inputEl);
      }

      var actions = dom.create('div', 'modal-actions');
      var actionsDef = opts.actions || [
        { label: '取消', value: null, kind: 'ghost' },
        { label: '确定', value: 'ok', kind: 'primary' }
      ];

      function finish(val) {
        var text = inputEl ? inputEl.value : null;
        clearModal();
        resolve(inputEl ? { value: val, text: text } : val);
      }

      actionsDef.forEach(function (a) {
        var b = dom.create('button', 'btn ' + (a.kind || 'ghost'), a.label);
        b.type = 'button';
        b.setAttribute('data-testid', 'modal-' + (a.kind || 'ghost'));
        dom.on(b, 'click', function () { finish(a.value); });
        actions.appendChild(b);
      });
      box.appendChild(actions);

      dom.on(mask, 'click', function () { finish(null); });
      root.appendChild(mask);
      root.appendChild(box);
      modalState.open = true;

      if (inputEl) {
        setTimeout(function () {
          inputEl.focus();
          try { inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length); } catch (e) { /* ignore */ }
        }, 30);
        dom.on(inputEl, 'keydown', function (ev) {
          if (ev.key === 'Enter') { ev.preventDefault(); finish(actionsDef[actionsDef.length - 1].value); }
        });
      }
    });
  };

  DS.confirm = function (message, opts) {
    opts = opts || {};
    return DS.modal({
      title: opts.title || '确认',
      message: message,
      actions: [
        { label: opts.cancelText || '取消', value: null, kind: 'ghost' },
        { label: opts.okText || '确定', value: 'ok', kind: opts.danger ? 'primary' : 'primary' }
      ]
    }).then(function (v) { return v === 'ok'; });
  };

  DS.promptText = function (title, value, opts) {
    opts = opts || {};
    return DS.modal({
      title: title,
      input: { value: value || '', placeholder: opts.placeholder || '', maxlength: opts.maxlength || 60 },
      actions: [
        { label: '取消', value: null, kind: 'ghost' },
        { label: '保存', value: 'ok', kind: 'primary' }
      ]
    }).then(function (r) {
      if (!r || r.value !== 'ok') return null;
      var t = (r.text || '').trim();
      return t ? t : null;
    });
  };

  /* Esc 关闭最上层浮层（抽屉/设置/弹窗），供 app.js 复用 */
  DS.escLayer = function () {
    if (modalState.open) {
      var mask = document.querySelector('#modalRoot .modal-mask');
      if (mask) mask.click();
      return true;
    }
    return false;
  };

})(window);
