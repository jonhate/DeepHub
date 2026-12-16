/* =============================================================================
 * settings.js —— 设置模型 + 设置面板（底部抽屉）+ 主题
 *
 * 设置本身由 Kotlin 持久化（bridge.settings / saveSettings）；
 * 主题渲染在 Web 层（document.documentElement.dataset.theme）并同步 setSystemBars。
 * ============================================================================= */
(function (global) {
  'use strict';

  var DS = global.DS;
  var util = DS.util;
  var dom = DS.dom;
  var cfg = DS.cfg;

  var ST = {};

  var s = null;                 /* 当前设置（已合并默认值） */
  var bound = false;
  var pendingTestId = null;
  var sheetOpen = false;
  var mql = null;
  var initialKeyMasked = '';

  function defaults() {
    var d = {};
    for (var k in cfg.DEFAULT_SETTINGS) {
      if (Object.prototype.hasOwnProperty.call(cfg.DEFAULT_SETTINGS, k)) d[k] = cfg.DEFAULT_SETTINGS[k];
    }
    return d;
  }

  function merge(raw) {
    var d = defaults();
    if (raw && typeof raw === 'object') {
      for (var k in d) {
        if (!Object.prototype.hasOwnProperty.call(d, k)) continue;
        if (raw[k] === undefined || raw[k] === null) continue;
        if (k === 'temperature') d[k] = util.clamp(raw[k], 0, 2);
        else if (k === 'theme') d[k] = (raw[k] === 'dark' || raw[k] === 'light') ? raw[k] : 'system';
        else if (k === 'model') d[k] = raw[k] === cfg.MODEL_REASONER ? cfg.MODEL_REASONER : cfg.MODEL_CHAT;
        else if (k === 'stream' || k === 'hasKey' || k === 'reasoningExpanded') d[k] = !!raw[k];
        else if (typeof d[k] === 'string') d[k] = String(raw[k]);
        else d[k] = raw[k];
      }
    }
    return d;
  }

  /* ------------------------------------------------------------------ 读写 */
  ST.load = function () {
    var raw = null;
    try { raw = DS.bridge.settings(); } catch (e) { raw = null; }
    s = merge(raw);
    initialKeyMasked = s.keyMasked || '';
    if (!s.baseUrl) s.baseUrl = cfg.DEFAULT_BASE_URL;
    return s;
  };

  ST.get = function () {
    if (!s) ST.load();
    return s;
  };

  /**
   * 局部更新设置并持久化（只把变化的字段交给 saveSettings）
   * @param {object} patch
   * @param {object} opts {silent:boolean}
   */
  ST.patch = function (patch, opts) {
    opts = opts || {};
    if (!s) ST.load();
    var toSave = {};
    var changed = false;
    for (var k in patch) {
      if (!Object.prototype.hasOwnProperty.call(patch, k)) continue;
      if (s[k] === patch[k]) continue;
      s[k] = patch[k];
      if (k !== 'hasKey' && k !== 'keyMasked') toSave[k] = patch[k];
      changed = true;
    }
    if (!changed) return false;
    if (Object.keys(toSave).length) {
      try { DS.bridge.saveSettings(toSave); } catch (e) { /* ignore */ }
    }
    if (!opts.silent) {
      DS.bus.emit('settings:changed', { settings: s, patch: patch });
    }
    return true;
  };

  /* 刷新 hasKey / keyMasked（保存或测试之后） */
  ST.refreshKeyState = function () {
    var raw = null;
    try { raw = DS.bridge.settings(); } catch (e) { raw = null; }
    if (!raw) return;
    s.hasKey = !!raw.hasKey;
    s.keyMasked = raw.keyMasked || '';
    ST.renderKeyHint();
  };

  /* ------------------------------------------------------------------ 主题 */
  function systemDark() {
    if (mql) return !!mql.matches;
    return true;
  }

  ST.resolveTheme = function (pref) {
    var p = pref || (s ? s.theme : 'system');
    if (p === 'dark' || p === 'light') return p;
    return systemDark() ? 'dark' : 'light';
  };

  ST.applyTheme = function (pref) {
    var resolved = ST.resolveTheme(pref);
    document.documentElement.setAttribute('data-theme', resolved);

    var darkLink = dom.byId('hljs-dark');
    var lightLink = dom.byId('hljs-light');
    if (darkLink) darkLink.disabled = (resolved !== 'dark');
    if (lightLink) lightLink.disabled = (resolved !== 'light');

    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'dark' ? '#1A1A1A' : '#FFFFFF');

    try {
      DS.bridge.setSystemBars(resolved === 'dark', resolved === 'dark' ? '#1A1A1A' : '#FFFFFF');
    } catch (e) { /* ignore */ }

    ST.syncThemeSeg();
    DS.bus.emit('theme:applied', { resolved: resolved, pref: s ? s.theme : 'system' });
    return resolved;
  };

  ST.syncThemeSeg = function () {
    var seg = dom.byId('themeSeg');
    if (!seg) return;
    var cur = s ? s.theme : 'system';
    dom.$$('button', seg).forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-theme-val') === cur);
    });
  };

  /* --------------------------------------------------------------- 面板开关 */
  ST.isOpen = function () { return sheetOpen; };

  ST.open = function (opts) {
    opts = opts || {};
    var sheet = dom.byId('settingsSheet');
    var mask = dom.byId('sheetMask');
    if (!sheet) return;
    ST.populate();
    dom.show(sheet, true);
    dom.show(mask, true);
    /* 先上屏再加 class，保证过渡动画生效 */
    global.requestAnimationFrame(function () {
      document.body.classList.add('sheet-open');
    });
    sheetOpen = true;
    if (opts.focusKey) {
      var key = dom.byId('setApiKey');
      if (key) setTimeout(function () { key.focus(); }, 320);
    }
    if (opts.hint) {
      var st = dom.byId('connStatus');
      if (st) {
        st.className = 'conn-status bad';
        st.textContent = opts.hint;
      }
    }
  };

  ST.close = function () {
    var sheet = dom.byId('settingsSheet');
    var mask = dom.byId('sheetMask');
    if (!sheet) return;
    document.body.classList.remove('sheet-open');
    sheetOpen = false;
    setTimeout(function () {
      if (!sheetOpen) {
        dom.show(sheet, false);
        dom.show(mask, false);
      }
    }, 260);
    /* 收起时把没提交的密钥输入清掉，避免明文停在 DOM 里 */
    var key = dom.byId('setApiKey');
    if (key) { key.value = ''; key.type = 'password'; }
  };

  /* ------------------------------------------------------------ 面板字段填充 */
  ST.renderKeyHint = function () {
    var hint = dom.byId('keyHint');
    if (!hint) return;
    if (s && s.hasKey) {
      hint.textContent = '已保存 ' + (s.keyMasked || '••••') + '（留空表示不修改）';
    } else {
      hint.textContent = '尚未设置 API Key，填入后点「保存并测试」';
    }
  };

  ST.populate = function () {
    if (!s) ST.load();

    var keyEl = dom.byId('setApiKey');
    if (keyEl) {
      keyEl.value = '';
      keyEl.type = 'password';
      keyEl.placeholder = s.hasKey ? (s.keyMasked || '已保存，留空不修改') : 'sk-...';
    }
    ST.renderKeyHint();

    var baseEl = dom.byId('setBaseUrl');
    if (baseEl) baseEl.value = s.baseUrl || cfg.DEFAULT_BASE_URL;

    var modelEl = dom.byId('setModel');
    if (modelEl) modelEl.value = s.model;

    var tempEl = dom.byId('setTemp');
    if (tempEl) tempEl.value = String(s.temperature);
    var tempVal = dom.byId('tempVal');
    if (tempVal) tempVal.textContent = Number(s.temperature).toFixed(1);

    var sysEl = dom.byId('setSystem');
    if (sysEl) sysEl.value = s.systemPrompt || '';

    ST.syncStream();
    ST.syncThemeSeg();
    ST.syncTempHint();

    var ver = dom.byId('appVersion');
    if (ver && (!ver.textContent || ver.textContent === '—')) {
      var info = DS.bridge.deviceInfo();
      ver.textContent = (info && info.appVersion) ? info.appVersion : DS.version;
    }

    var st = dom.byId('connStatus');
    if (st && !st.textContent) {
      st.className = 'conn-status';
    }
  };

  function syncStream() {
    var sw = dom.byId('setStream');
    if (sw) sw.setAttribute('aria-checked', s.stream ? 'true' : 'false');
  }
  ST.syncStream = syncStream;

  function syncTempHint() {
    var hint = dom.byId('tempHint');
    if (!hint) return;
    if (s.model === cfg.MODEL_REASONER) hint.removeAttribute('hidden');
    else hint.setAttribute('hidden', '');
  }
  ST.syncTempHint = syncTempHint;

  /* ------------------------------------------------------------- 连接测试 */
  ST.testConnection = function () {
    var keyEl = dom.byId('setApiKey');
    var baseEl = dom.byId('setBaseUrl');
    var modelEl = dom.byId('setModel');
    var statusEl = dom.byId('connStatus');

    var payload = {};
    var keyVal = keyEl ? keyEl.value.trim() : '';
    if (keyVal) payload.apiKey = keyVal;
    if (baseEl && baseEl.value.trim()) payload.baseUrl = baseEl.value.trim();
    if (modelEl && modelEl.value) payload.model = modelEl.value;

    if (baseEl && baseEl.value.trim()) ST.patch({ baseUrl: baseEl.value.trim() });
    if (modelEl && modelEl.value) ST.patch({ model: modelEl.value });

    pendingTestId = 't-' + Date.now();
    if (statusEl) {
      statusEl.className = 'conn-status pending';
      statusEl.textContent = '正在测试连接…';
    }
    var box = dom.byId('modelsBox');
    if (box) { box.innerHTML = ''; dom.show(box, false); }

    var accepted = DS.bridge.testConnection(pendingTestId, payload);
    if (!accepted) {
      if (statusEl) {
        statusEl.className = 'conn-status bad';
        statusEl.textContent = '原生桥不可用，无法测试（桌面预览请用 mock 桥）';
      }
    }
  };

  ST.handleEvent = function (evt) {
    if (!evt || evt.type !== 'testResult') return false;
    if (pendingTestId && evt.requestId !== pendingTestId) return false;
    pendingTestId = null;

    var statusEl = dom.byId('connStatus');
    var box = dom.byId('modelsBox');

    if (evt.ok) {
      if (statusEl) {
        var lat = (typeof evt.latencyMs === 'number') ? ' · ' + evt.latencyMs + 'ms' : '';
        var n = Array.isArray(evt.models) ? evt.models.length : 0;
        statusEl.className = 'conn-status ok';
        statusEl.textContent = (evt.message || '连接成功') + (n ? ' · 可用模型 ' + n + ' 个' : '') + lat;
      }
      if (box && Array.isArray(evt.models) && evt.models.length) {
        box.innerHTML = '';
        evt.models.forEach(function (m) {
          box.appendChild(dom.create('span', 'chip', String(m)));
        });
        dom.show(box, true);
      }
      ST.refreshKeyState();
      DS.toast('连接成功');
    } else {
      if (statusEl) {
        statusEl.className = 'conn-status bad';
        statusEl.textContent = evt.message || '连接失败';
      }
      if (box) { box.innerHTML = ''; dom.show(box, false); }
    }
    return true;
  };

  /* --------------------------------------------------------------- 事件绑定 */
  ST.init = function () {
    if (bound) return;
    bound = true;

    /* 系统主题跟随 */
    if (global.matchMedia) {
      try {
        mql = global.matchMedia('(prefers-color-scheme: dark)');
        var onSys = function () {
          var cur = s ? s.theme : 'system';
          if (cur === 'system') ST.applyTheme('system');
        };
        if (mql.addEventListener) mql.addEventListener('change', onSys);
        else if (mql.addListener) mql.addListener(onSys);
      } catch (e) { /* ignore */ }
    }

    /* 密码可见性 */
    dom.on(dom.byId('btnEye'), 'click', function () {
      var keyEl = dom.byId('setApiKey');
      if (!keyEl) return;
      if (keyEl.type === 'password') {
        keyEl.type = 'text';
        this.setAttribute('aria-label', '隐藏密钥');
      } else {
        keyEl.type = 'password';
        this.setAttribute('aria-label', '显示密钥');
      }
    });

    dom.on(dom.byId('btnTestConn'), 'click', function () {
      ST.testConnection();
    });

    /* 密钥失焦/回车：只在有输入时保存 */
    var keyEl = dom.byId('setApiKey');
    dom.on(keyEl, 'keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        ST.testConnection();
      }
    });

    var baseEl = dom.byId('setBaseUrl');
    var saveBase = util.debounce(function () {
      var v = (baseEl.value || '').trim();
      if (!v) return;
      ST.patch({ baseUrl: v });
    }, 500);
    dom.on(baseEl, 'input', saveBase);
    dom.on(baseEl, 'blur', saveBase);

    var modelEl = dom.byId('setModel');
    dom.on(modelEl, 'change', function () {
      ST.patch({ model: modelEl.value });
      syncTempHint();
      DS.ui.renderTopbar();
    });

    var tempEl = dom.byId('setTemp');
    function onTemp() {
      var v = util.clamp(parseFloat(tempEl.value), 0, 2);
      var lab = dom.byId('tempVal');
      if (lab) lab.textContent = v.toFixed(1);
      ST.patch({ temperature: v });
    }
    dom.on(tempEl, 'input', onTemp);
    dom.on(tempEl, 'change', onTemp);

    var sysEl = dom.byId('setSystem');
    var saveSys = util.debounce(function () {
      ST.patch({ systemPrompt: sysEl.value || '' });
    }, 500);
    dom.on(sysEl, 'input', saveSys);
    dom.on(sysEl, 'blur', saveSys);

    dom.on(dom.byId('setStream'), 'click', function () {
      var next = !ST.get().stream;
      ST.patch({ stream: next });
      syncStream();
    });

    var seg = dom.byId('themeSeg');
    dom.on(seg, 'click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('button[data-theme-val]') : null;
      if (!btn) return;
      var val = btn.getAttribute('data-theme-val');
      ST.patch({ theme: val });
      ST.applyTheme(val);
    });

    dom.on(dom.byId('btnSettingsClose'), 'click', function () { ST.close(); });
    dom.on(dom.byId('sheetMask'), 'click', function () { ST.close(); });
  };

  /* 保存密钥（供面板「保存并测试」与外部 401 流程复用） */
  ST.saveKey = function (rawKey) {
    var key = String(rawKey == null ? '' : rawKey).trim();
    if (!key) return false;
    var ok = DS.bridge.saveSettings({ apiKey: key });
    if (ok) {
      s.hasKey = true;
      ST.renderKeyHint();
    }
    return ok;
  };

  ST.clearKey = function () {
    var ok = DS.bridge.saveSettings({ apiKey: '__CLEAR__' });
    if (ok) {
      s.hasKey = false;
      s.keyMasked = '';
      ST.renderKeyHint();
    }
    return ok;
  };

  DS.settings = ST;

})(window);
