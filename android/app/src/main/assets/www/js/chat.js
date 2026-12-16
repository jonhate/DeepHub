/* =============================================================================
 * chat.js —— 会话请求生命周期
 *
 * 职责：
 *   · 组装 ChatRequest（★ 不传 API Key，密钥在 Kotlin 层）
 *   · 按 requestId 消费 start/reasoning/delta/done/error/aborted
 *   · 流式增量先落到 store，再以 16~30ms 节流重绘，绝不逐字符重排
 *   · done/error/aborted 时做一次完整渲染（含代码高亮）并落盘
 * ============================================================================= */
(function (global) {
  'use strict';

  var DS = global.DS;
  var util = DS.util;
  var cfg = DS.cfg;

  var C = {};

  var active = null;     /* 当前在跑的请求 */
  var seq = 0;

  function newRequestId() {
    seq += 1;
    return 'r-' + Date.now() + '-' + seq;
  }

  C.isBusy = function () { return !!active; };
  C.activeInfo = function () { return active; };

  /* ------------------------------------------------------------ 节流重绘 */
  /* 每次请求一个节流器：窗口内多次 delta 只重绘一次，读的永远是最新文本 */
  function makePatcher() {
    var tick = util.throttleTail(function () {
      if (!active) return;
      if (DS.store.currentId() !== active.convId) return;   /* 已切到别的会话，不画 */
      var m = DS.store.getMessage(active.convId, active.msgId);
      if (!m) return;
      if (m.status === 'streaming' && active.startedAt) {
        m.reasoningMs = Math.max(m.reasoningMs || 0, Date.now() - active.startedAt);
      }
      DS.ui.patchMessage(active.convId, active.msgId, { streaming: m.status === 'streaming' });
    }, cfg.STREAM_RENDER_MS);
    return tick;
  }

  /* -------------------------------------------------------------- 发送入口 */
  C.submit = function (text) {
    var content = String(text == null ? '' : text).trim();
    if (!content) return false;
    if (active) {
      DS.toast('正在生成中，先停止再发送');
      return false;
    }

    var conv = DS.store.current();
    if (!conv) conv = DS.store.newConversation();

    var s = DS.settings.get();
    var model = s.model === cfg.MODEL_REASONER ? cfg.MODEL_REASONER : cfg.MODEL_CHAT;

    var userMsg = DS.store.addMessage(conv.id, {
      role: 'user',
      content: content,
      ts: Date.now()
    });

    var assistant = DS.store.addMessage(conv.id, {
      role: 'assistant',
      content: '',
      reasoning: '',
      reasoningMs: 0,
      model: model,
      ts: Date.now(),
      status: 'streaming'
    });

    DS.ui.updateWelcome();
    DS.ui.renderDrawer();
    DS.ui.renderTopbar();
    DS.ui.appendMessage(userMsg, {});
    DS.ui.appendMessage(assistant, {});
    DS.ui.scrollToBottom(true);

    var history = DS.store.historyFor(conv.id);
    C._start(conv.id, assistant.id, history);
    return true;
  };

  /* 重新生成 / 错误重试：从该条助手消息处截断，用同一段上下文重发 */
  C.regenerate = function (msgId) {
    if (active) {
      DS.toast('正在生成中，先停止再重新生成');
      return false;
    }
    var conv = DS.store.current();
    if (!conv) return false;

    var idx = DS.store.indexOfMessage(conv.id, msgId);
    if (idx < 0) return false;
    if (conv.messages[idx].role !== 'assistant') return false;
    if (idx === 0) return false;

    var prev = conv.messages[idx - 1];
    if (!prev || prev.role !== 'user') return false;

    /* 丢掉这条助手消息及其后的所有内容 */
    DS.store.dropFrom(conv.id, idx);

    var s = DS.settings.get();
    var model = s.model === cfg.MODEL_REASONER ? cfg.MODEL_REASONER : cfg.MODEL_CHAT;

    var assistant = DS.store.addMessage(conv.id, {
      role: 'assistant',
      content: '',
      reasoning: '',
      reasoningMs: 0,
      model: model,
      ts: Date.now(),
      status: 'streaming'
    });

    DS.ui.renderMessages();
    DS.ui.renderDrawer();

    C._start(conv.id, assistant.id, DS.store.historyFor(conv.id));
    return true;
  };

  /* ------------------------------------------------------------ 真正发请求 */
  C._start = function (convId, msgId, history) {
    var s = DS.settings.get();
    var requestId = newRequestId();

    active = {
      requestId: requestId,
      convId: convId,
      msgId: msgId,
      model: s.model === cfg.MODEL_REASONER ? cfg.MODEL_REASONER : cfg.MODEL_CHAT,
      startedAt: Date.now(),
      firstDeltaAt: 0,
      aborted: false,
      patcher: makePatcher()
    };

    var req = {
      requestId: requestId,
      model: active.model,
      temperature: util.clamp(s.temperature, 0, 2),
      stream: s.stream !== false,
      systemPrompt: s.systemPrompt || '',
      messages: history || []
    };

    DS.ui.updateSendState();
    try { DS.bridge.keepScreenOn(true); } catch (e) { /* ignore */ }

    var ok = DS.bridge.sendChat(req);
    if (!ok) {
      C._finish(convId, msgId, 'error', {
        code: 'unknown',
        message: '无法发起请求：原生桥不可用（桌面预览请使用 tools/mock-bridge.html）',
        retryable: true
      });
      return;
    }

    /* 超时兜底：正常情况一定会有 done/error/aborted，这里只是防御 */
    active.orphanTimer = setTimeout(function () {
      if (active && active.requestId === requestId) {
        C._finish(convId, msgId, 'error', {
          code: 'timeout',
          message: '请求超时，未收到任何响应',
          retryable: true
        });
      }
    }, 320000);
  };

  /* ------------------------------------------------------------------ 中止 */
  C.abort = function () {
    if (!active) return false;
    var a = active;
    a.aborted = true;
    DS.bridge.abortChat(a.requestId);
    /* 原生层可能已经在收尾，给一个兜底 */
    setTimeout(function () {
      if (active && active.requestId === a.requestId) {
        C._finish(a.convId, a.msgId, 'aborted', null);
      }
    }, 1600);
    return true;
  };

  /* ------------------------------------------------------------- 收尾处理 */
  C._finish = function (convId, msgId, status, errorInfo, extra) {
    extra = extra || {};
    var m = DS.store.getMessage(convId, msgId);
    if (!m) {
      if (active) active = null;
      DS.ui.updateSendState();
      return;
    }

    var a = active && active.requestId ? active : null;
    if (a && a.orphanTimer) clearTimeout(a.orphanTimer);

    var now = Date.now();
    var reasoningMs = m.reasoningMs || 0;
    if (a && a.startedAt) {
      var span = (a.firstDeltaAt || now) - a.startedAt;
      reasoningMs = Math.max(reasoningMs, span > 0 ? span : 0);
    }

    var patch = {
      status: status,
      reasoningMs: reasoningMs,
      error: errorInfo || null
    };
    if (status === 'aborted' && !m.content) {
      patch.content = m.content || '';
    }
    if (extra.usage) patch.usage = extra.usage;
    if (extra.finishReason) patch.finishReason = extra.finishReason;
    if (typeof extra.ttftMs === 'number') patch.ttftMs = extra.ttftMs;

    DS.store.updateMessage(convId, msgId, patch);
    DS.store.persistNow();

    active = null;
    try { DS.bridge.keepScreenOn(false); } catch (e) { /* ignore */ }

    /* 结束后做一次完整渲染（代码高亮 / 表格等） */
    if (DS.store.currentId() === convId) {
      DS.ui.patchMessage(convId, msgId, { streaming: false });
      DS.ui.scrollToBottom(false);
    }
    DS.ui.updateSendState();
    DS.ui.renderDrawer();

    DS.bus.emit('chat:settled', {
      convId: convId,
      msgId: msgId,
      status: status,
      error: errorInfo || null
    });
    if (status === 'error' && errorInfo) {
      DS.bus.emit('chat:error', { convId: convId, msgId: msgId, error: errorInfo });
    }
  };

  /* --------------------------------------------------------------- 事件消费 */
  C.handleEvent = function (evt) {
    if (!evt || !evt.type) return false;
    var a = active;
    if (!a || evt.requestId !== a.requestId) {
      /* 不是当前请求的事件：直接忽略（防止串台） */
      return false;
    }

    var convId = a.convId;
    var msgId = a.msgId;

    switch (evt.type) {
      case 'start':
        if (!a.startedAt) a.startedAt = Date.now();
        return true;

      case 'reasoning': {
        var m1 = DS.store.getMessage(convId, msgId);
        if (!m1) return true;
        if (evt.content) {
          m1.reasoning = (m1.reasoning || '') + evt.content;
          DS.store.persistSoon();
        }
        if (DS.store.currentId() === convId) a.patcher();
        return true;
      }

      case 'delta': {
        var m2 = DS.store.getMessage(convId, msgId);
        if (!m2) return true;
        if (evt.content) {
          m2.content = (m2.content || '') + evt.content;
          if (!a.firstDeltaAt) a.firstDeltaAt = Date.now();
          DS.store.persistSoon();
          if (DS.store.currentId() === convId) a.patcher();
        }
        return true;
      }

      case 'done':
        C._finish(convId, msgId, 'ok', null, {
          usage: evt.usage || null,
          finishReason: evt.finishReason || '',
          ttftMs: typeof evt.ttftMs === 'number' ? evt.ttftMs : null
        });
        return true;

      case 'error':
        C._finish(convId, msgId, 'error', {
          code: evt.code || 'unknown',
          message: evt.message || '请求失败',
          retryable: evt.retryable !== false
        });
        return true;

      case 'aborted':
        C._finish(convId, msgId, 'aborted', null);
        return true;

      default:
        return false;
    }
  };

  DS.chat = C;

})(window);
