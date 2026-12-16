/* =============================================================================
 * bridge.js —— window.AndroidBridge 的薄封装
 *
 * 契约见 docs/BRIDGE.md：
 *   · Web → Kotlin：同步方法，返回 JSON 字符串
 *   · Kotlin → Web：window.__nativeEvent(json) 单一入口（index.html 内联定义）
 *
 * 这一层负责三件事：
 *   1. 把「返回 JSON 字符串」的方法包成返回对象，并且永不抛异常（桌面预览时桥不存在）
 *   2. 把原生事件派发到 DS.bus（所有 requestId 的配对逻辑交给 chat.js / settings.js）
 *   3. 提供一小组语义化包装，避免上层到处 JSON.parse
 * ============================================================================= */
(function (global) {
  'use strict';

  var DS = global.DS;
  var util = DS.util;

  var B = {};

  var listeners = [];
  var pending = [];

  function rawBridge() { return global.AndroidBridge || null; }

  B.available = function () {
    var b = rawBridge();
    return !!(b && typeof b === 'object');
  };

  function parse(str) {
    if (str == null) return null;
    if (typeof str === 'object') return str;
    try {
      return JSON.parse(String(str));
    } catch (e) {
      return null;
    }
  }

  /* 调用一个桥方法；桥不存在或抛错时返回 null（调用方需容忍） */
  function call(name, args) {
    var b = rawBridge();
    if (!b) return null;
    var fn = b[name];
    if (typeof fn !== 'function') return null;
    try {
      return parse(fn.apply(b, args || []));
    } catch (e) {
      if (global.console) console.warn('[bridge] ' + name + ' 调用失败：', e && e.message);
      return null;
    }
  }

  B.call = call;
  B.has = function (name) {
    var b = rawBridge();
    return !!(b && typeof b[name] === 'function');
  };

  /* ------------------------------------------------------------ 事件派发 */
  B.on = function (fn) {
    if (typeof fn !== 'function') return;
    listeners.push(fn);
    if (pending.length) {
      var p = pending.slice();
      pending.length = 0;
      p.forEach(function (evt) { safeCall(fn, evt); });
    }
  };

  function safeCall(fn, evt) {
    try { fn(evt); } catch (e) { if (global.console) console.error('[bridge handler]', e); }
  }

  B.dispatch = function (evt) {
    if (!evt || !evt.type) return;
    if (!listeners.length) {
      /* 还没有订阅者（脚本尚在加载）→ 先暂存，最多 200 条 */
      if (pending.length < 200) pending.push(evt);
      return;
    }
    for (var i = 0; i < listeners.length; i += 1) safeCall(listeners[i], evt);
    DS.bus.emit('native', evt);
    DS.bus.emit('native:' + evt.type, evt);
  };

  /* app.js 注册完监听后调用，抽干 index.html 里早到的队列 */
  B.start = function () {
    var q = global.__DS_EVENT_QUEUE__;
    global.__DS_EVENT_QUEUE__ = [];
    if (q && q.length) {
      for (var i = 0; i < q.length; i += 1) B.dispatch(q[i]);
    }
  };

  /* ---------------------------------------------------------------- 设置 */
  B.settings = function () {
    var r = call('settings');
    return r && typeof r === 'object' ? r : null;
  };

  B.saveSettings = function (patch) {
    var r = call('saveSettings', [JSON.stringify(patch || {})]);
    return !!(r && r.ok);
  };

  B.testConnection = function (requestId, payload) {
    var r = call('testConnection', [String(requestId), JSON.stringify(payload || {})]);
    return !!(r && r.ok);
  };

  /* ---------------------------------------------------------------- 聊天 */
  B.sendChat = function (req) {
    var r = call('sendChat', [JSON.stringify(req)]);
    return !!(r && r.ok);
  };

  B.abortChat = function (requestId) {
    var r = call('abortChat', [String(requestId)]);
    return !!(r && r.ok);
  };

  /* -------------------------------------------------------------- KV 存储 */
  /* 契约：[A-Za-z0-9_.-]{1,64}；单值 ≤ 8MB */
  B.storeGet = function (key) {
    var r = call('storeGet', [String(key)]);
    if (!r) return null;
    return r.value == null ? null : String(r.value);
  };

  B.storePut = function (key, value) {
    var r = call('storePut', [String(key), String(value == null ? '' : value)]);
    return !!(r && r.ok);
  };

  /* -------------------------------------------------------------- 系统能力 */
  B.copyText = function (text) {
    text = String(text == null ? '' : text);
    var r = call('copyText', [text]);
    if (r && r.ok) return true;
    return util.copyFallback(text);
  };

  B.shareText = function (text) {
    var r = call('shareText', [String(text == null ? '' : text)]);
    if (r && r.ok) return true;
    if (global.navigator && global.navigator.share) {
      try {
        global.navigator.share({ text: String(text) });
        return true;
      } catch (e) { /* ignore */ }
    }
    return B.copyText(text);
  };

  B.openExternal = function (url) {
    var u = String(url || '');
    if (!/^https?:\/\//i.test(u)) return false;
    var r = call('openExternal', [u]);
    if (r && r.ok) return true;
    try {
      global.open(u, '_blank', 'noopener');
      return true;
    } catch (e) { return false; }
  };

  B.setMode = function (mode) {
    var m = mode === 'web' ? 'web' : 'api';
    var r = call('setMode', [m]);
    return !!(r && r.ok);
  };

  B.getMode = function () {
    var r = call('getMode');
    var m = r && r.mode === 'web' ? 'web' : 'api';
    return m;
  };

  B.reloadWeb = function () { return !!(call('reloadWeb') || {}).ok; };
  B.clearWebCache = function () { return !!(call('clearWebCache') || {}).ok; };

  B.setSystemBars = function (dark, color) {
    return !!(call('setSystemBars', [JSON.stringify({ dark: !!dark, color: String(color || '#000000') })]) || {}).ok;
  };

  B.toast = function (msg) {
    return !!(call('toast', [String(msg == null ? '' : msg)]) || {}).ok;
  };

  B.vibrate = function (ms) {
    var d = util.clamp(ms || 12, 1, 50);
    return !!(call('vibrate', [Math.round(d)]) || {}).ok;
  };

  B.deviceInfo = function () {
    var r = call('deviceInfo');
    return r && typeof r === 'object' ? r : { sdk: 0, model: '', brand: '', appVersion: '' };
  };

  B.keepScreenOn = function (on) {
    return !!(call('keepScreenOn', [!!on]) || {}).ok;
  };

  B.exitApp = function () { try { call('exitApp'); } catch (e) { /* ignore */ } };

  DS.bridge = B;

})(window);
