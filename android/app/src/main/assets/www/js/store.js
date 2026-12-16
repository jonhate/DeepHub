/* =============================================================================
 * store.js —— 会话数据模型 + 持久化
 *
 * 持久化通过 bridge.storeGet/storePut('conversations')；写盘节流 800ms，
 * 页面对隐藏/卸载时强制 flush，避免丢消息。
 * ============================================================================= */
(function (global) {
  'use strict';

  var DS = global.DS;
  var util = DS.util;
  var cfg = DS.cfg;

  var S = {};

  var state = {
    version: cfg.STORE_VERSION,
    currentId: null,
    convs: []
  };

  var persisted = false;   /* 是否已从磁盘读过一次 */
  var lastWriteOk = null;

  /* ------------------------------------------------------------- 工具函数 */
  function nowTs() { return Date.now(); }

  function normalizeMessage(m) {
    if (!m || typeof m !== 'object') return null;
    var role = m.role === 'assistant' ? 'assistant' : (m.role === 'user' ? 'user' : null);
    if (!role) return null;
    var status = m.status || 'ok';
    /* 进程被杀时残留的 streaming 状态，恢复为 aborted */
    if (status === 'streaming') status = 'aborted';
    return {
      id: m.id || util.uid(role === 'user' ? 'u' : 'a'),
      role: role,
      content: typeof m.content === 'string' ? m.content : '',
      reasoning: typeof m.reasoning === 'string' ? m.reasoning : '',
      reasoningMs: typeof m.reasoningMs === 'number' ? m.reasoningMs : 0,
      model: m.model || '',
      ts: m.ts || nowTs(),
      status: status,
      error: m.error && typeof m.error === 'object' ? m.error : null,
      usage: m.usage && typeof m.usage === 'object' ? m.usage : null,
      ttftMs: typeof m.ttftMs === 'number' ? m.ttftMs : null,
      finishReason: m.finishReason || ''
    };
  }

  function normalizeConv(c) {
    if (!c || typeof c !== 'object') return null;
    var msgs = Array.isArray(c.messages) ? c.messages.map(normalizeMessage).filter(Boolean) : [];
    var id = c.id || util.uid('c');
    return {
      id: id,
      title: typeof c.title === 'string' && c.title.trim() ? c.title.trim() : '新对话',
      createdAt: c.createdAt || nowTs(),
      updatedAt: c.updatedAt || c.createdAt || nowTs(),
      messages: msgs
    };
  }

  function touch(conv) {
    if (conv) conv.updatedAt = nowTs();
  }

  /* ------------------------------------------------------------- 持久化 */
  var persist = util.throttleTail(function () {
    /* 节流期间可能连续变更，这里读的是最新 state */
    flushNow();
  }, cfg.PERSIST_MS);

  function flushNow() {
    try {
      var payload = JSON.stringify({
        version: cfg.STORE_VERSION,
        currentId: state.currentId,
        convs: state.convs.map(function (c) {
          return {
            id: c.id,
            title: c.title,
            createdAt: c.createdAt,
            updatedAt: c.updatedAt,
            messages: c.messages.map(function (m) {
              return {
                id: m.id,
                role: m.role,
                content: m.content,
                reasoning: m.reasoning,
                reasoningMs: m.reasoningMs,
                model: m.model,
                ts: m.ts,
                status: m.status,
                error: m.error,
                usage: m.usage,
                ttftMs: m.ttftMs,
                finishReason: m.finishReason
              };
            })
          };
        })
      });
      lastWriteOk = DS.bridge.storePut(cfg.STORE_KEY, payload);
      DS.bus.emit('store:persisted', { ok: lastWriteOk, bytes: payload.length });
    } catch (e) {
      lastWriteOk = false;
      if (global.console) console.error('[store] 写盘失败', e);
    }
  }

  S.persistSoon = function () { persist(); };
  S.persistNow = flushNow;
  S.lastWriteOk = function () { return lastWriteOk; };

  /* ------------------------------------------------------------------ 读取 */
  S.load = function () {
    var raw = null;
    try {
      raw = DS.bridge.storeGet(cfg.STORE_KEY);
    } catch (e) {
      raw = null;
    }
    var parsed = null;
    if (raw) {
      try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
    }
    state.convs = [];
    state.currentId = null;

    if (parsed && Array.isArray(parsed.convs)) {
      state.convs = parsed.convs.map(normalizeConv).filter(Boolean);
      if (parsed.currentId && S.get(parsed.currentId)) state.currentId = parsed.currentId;
    }

    if (!state.convs.length) {
      var c = S.newConversation({ silent: true });
      state.currentId = c.id;
    }
    if (!state.currentId) state.currentId = state.convs[0].id;

    persisted = true;
    DS.bus.emit('store:loaded', { convs: state.convs.length });
    return state;
  };

  S.loaded = function () { return persisted; };
  S.state = function () { return state; };
  S.list = function () {
    /* 最近更新的排前面 */
    return state.convs.slice().sort(function (a, b) {
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
  };

  S.get = function (id) {
    for (var i = 0; i < state.convs.length; i += 1) {
      if (state.convs[i].id === id) return state.convs[i];
    }
    return null;
  };

  S.current = function () {
    return S.get(state.currentId) || state.convs[0] || null;
  };

  S.currentId = function () { return state.currentId; };

  S.setCurrent = function (id) {
    if (!S.get(id)) return false;
    state.currentId = id;
    S.persistSoon();
    DS.bus.emit('conv:changed', { conv: S.current() });
    return true;
  };

  /* ------------------------------------------------------------- 会话操作 */
  S.newConversation = function (opts) {
    opts = opts || {};
    var c = {
      id: util.uid('c'),
      title: opts.title || '新对话',
      createdAt: nowTs(),
      updatedAt: nowTs(),
      messages: []
    };
    state.convs.push(c);
    if (!opts.silent) {
      state.currentId = c.id;
      S.persistSoon();
      DS.bus.emit('conv:changed', { conv: c });
    }
    return c;
  };

  S.remove = function (id) {
    var idx = -1;
    for (var i = 0; i < state.convs.length; i += 1) {
      if (state.convs[i].id === id) { idx = i; break; }
    }
    if (idx < 0) return false;
    state.convs.splice(idx, 1);
    if (state.currentId === id) {
      var next = S.list()[0] || null;
      if (next) state.currentId = next.id;
      else state.currentId = S.newConversation({ silent: true }).id;
      DS.bus.emit('conv:changed', { conv: S.current() });
    }
    S.persistSoon();
    DS.bus.emit('conv:removed', { id: id });
    return true;
  };

  S.rename = function (id, title) {
    var c = S.get(id);
    if (!c) return false;
    var t = String(title || '').trim();
    if (!t) return false;
    c.title = t.slice(0, 60);
    touch(c);
    S.persistSoon();
    DS.bus.emit('conv:renamed', { id: id, title: c.title });
    return true;
  };

  S.clearAll = function () {
    state.convs = [];
    var c = S.newConversation({ silent: true });
    state.currentId = c.id;
    S.persistNow();
    DS.bus.emit('conv:changed', { conv: c });
    DS.bus.emit('store:cleared', {});
    return true;
  };

  /* ------------------------------------------------------------- 消息操作 */
  S.titleFrom = function (text) {
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t) return '新对话';
    if (t.length <= 20) return t;
    return t.slice(0, 20) + '…';
  };

  /**
   * 追加一条消息到指定会话
   * @return {object} message
   */
  S.addMessage = function (convId, msg) {
    var c = S.get(convId) || S.current();
    if (!c) return null;
    var m = normalizeMessage(msg);
    if (!m) return null;
    c.messages.push(m);
    touch(c);
    /* 首条用户消息自动起标题 */
    if (m.role === 'user' && (!c.title || c.title === '新对话')) {
      c.title = S.titleFrom(m.content);
    }
    S.persistSoon();
    return m;
  };

  S.updateMessage = function (convId, msgId, patch) {
    var c = S.get(convId);
    if (!c) return null;
    for (var i = 0; i < c.messages.length; i += 1) {
      if (c.messages[i].id === msgId) {
        var m = c.messages[i];
        for (var k in patch) {
          if (Object.prototype.hasOwnProperty.call(patch, k)) m[k] = patch[k];
        }
        touch(c);
        S.persistSoon();
        return m;
      }
    }
    return null;
  };

  S.getMessage = function (convId, msgId) {
    var c = S.get(convId);
    if (!c) return null;
    for (var i = 0; i < c.messages.length; i += 1) {
      if (c.messages[i].id === msgId) return c.messages[i];
    }
    return null;
  };

  S.indexOfMessage = function (convId, msgId) {
    var c = S.get(convId);
    if (!c) return -1;
    for (var i = 0; i < c.messages.length; i += 1) {
      if (c.messages[i].id === msgId) return i;
    }
    return -1;
  };

  /* 删除「该轮」：助手消息 + 它前面那条用户消息 */
  S.removeTurn = function (convId, msgId) {
    var c = S.get(convId);
    if (!c) return false;
    var idx = S.indexOfMessage(convId, msgId);
    if (idx < 0) return false;
    var from = idx;
    var count = 1;
    if (c.messages[idx].role === 'assistant' && idx > 0 && c.messages[idx - 1].role === 'user') {
      /* 助手消息：整轮一起删（用户提问 + 该回复） */
      from = idx - 1;
      count = 2;
    } else if (c.messages[idx].role === 'user' && idx + 1 < c.messages.length &&
               c.messages[idx + 1].role === 'assistant') {
      /* 用户消息：把紧随的回复也删掉 */
      count = 2;
    }
    c.messages.splice(from, count);
    touch(c);
    S.persistSoon();
    return true;
  };

  S.dropFrom = function (convId, index) {
    var c = S.get(convId);
    if (!c || index < 0) return false;
    c.messages.length = index;
    touch(c);
    S.persistSoon();
    return true;
  };

  /* 组装发给 Kotlin 的 messages（过滤空/失败/半截消息） */
  S.historyFor = function (convId, uptoIndex) {
    var c = S.get(convId);
    if (!c) return [];
    var limit = typeof uptoIndex === 'number' ? uptoIndex : c.messages.length;
    var out = [];
    for (var i = 0; i < limit && i < c.messages.length; i += 1) {
      var m = c.messages[i];
      if (m.role !== 'user' && m.role !== 'assistant') continue;
      if (!m.content || !m.content.trim()) continue;
      if (m.status === 'error') continue;
      out.push({ role: m.role, content: m.content });
    }
    return out;
  };

  S.stats = function () {
    var n = 0;
    state.convs.forEach(function (c) { n += c.messages.length; });
    return { convs: state.convs.length, messages: n };
  };

  DS.store = S;

  /* 页面隐藏/卸载时立即落盘 */
  global.addEventListener('pagehide', function () { flushNow(); }, false);
  global.addEventListener('beforeunload', function () { flushNow(); }, false);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flushNow();
  }, false);

})(window);
