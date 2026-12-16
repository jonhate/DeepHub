/* =============================================================================
 * ui.js —— 纯渲染层（消息流 / 抽屉 / 标题 / 滚动）
 *
 * 只负责「把 state 画成 DOM」，不直接调 bridge，也不发请求。
 * 交互由 app.js 用事件委托统一接管，便于自动化脚本按 data-testid 点。
 * ============================================================================= */
(function (global) {
  'use strict';

  var DS = global.DS;
  var util = DS.util;
  var dom = DS.dom;
  var esc = util.esc;

  var UI = {};
  var els = {};

  /* 用户在本会话内手动开合过思考块的记录（同一 msgId 不再被自动收起） */
  var thinkOverride = {};

  /* --------------------------------------------------------------- 图标 */
  var ICON = {
    copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h9"/></svg>',
    regen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/></svg>',
    trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/></svg>',
    more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/></svg>',
    chev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>'
  };
  UI.ICON = ICON;

  /* --------------------------------------------------------------- 初始化 */
  UI.init = function () {
    els = {
      app: dom.byId('app'),
      stream: dom.byId('stream'),
      msgs: dom.byId('msgs'),
      welcome: dom.byId('welcome'),
      welcomeCards: dom.byId('welcomeCards'),
      convTitle: dom.byId('convTitle'),
      convTitleText: dom.byId('convTitleText'),
      convSub: dom.byId('convSub'),
      drawer: dom.byId('drawer'),
      drawerMask: dom.byId('drawerMask'),
      drawerList: dom.byId('drawerList'),
      input: dom.byId('input'),
      btnSend: dom.byId('btnSend'),
      btnModel: dom.byId('btnModel'),
      modelLabel: dom.byId('modelLabel'),
      charCount: dom.byId('charCount'),
      composerBox: dom.byId('composerBox'),
      modelMenu: dom.byId('modelMenu'),
      webMode: dom.byId('webMode')
    };
    return els;
  };

  UI.els = function () { return els; };

  /* ----------------------------------------------------------- 标题 / 顶部 */
  UI.renderTopbar = function () {
    if (!els.convTitleText) return;
    var conv = DS.store.current();
    var title = conv ? conv.title : '新对话';
    els.convTitleText.textContent = title;
    if (els.convTitle) els.convTitle.title = title + '（点击重命名）';

    var model = (DS.settings && DS.settings.get().model) || DS.cfg.MODEL_CHAT;
    if (els.convSub) els.convSub.textContent = model;
    if (els.modelLabel) els.modelLabel.textContent = model;
    if (els.btnModel) {
      els.btnModel.classList.toggle('reasoner', model === DS.cfg.MODEL_REASONER);
      els.btnModel.setAttribute('aria-label', '当前模型 ' + model);
    }
  };

  /* --------------------------------------------------------------- 聊天列表 */
  UI.renderDrawer = function () {
    if (!els.drawerList) return;
    var list = DS.store.list();
    var curId = DS.store.currentId();
    els.drawerList.innerHTML = '';

    if (!list.length) {
      els.drawerList.appendChild(dom.create('div', 'drawer-empty', '还没有对话'));
      return;
    }

    list.forEach(function (c) {
      var item = dom.create('div', 'conv-item' + (c.id === curId ? ' active' : ''));
      item.setAttribute('data-conv-id', c.id);
      item.setAttribute('data-testid', 'conv-item');

      var open = dom.create('button', 'conv-open');
      open.type = 'button';
      open.setAttribute('data-act', 'open-conv');
      open.setAttribute('data-testid', 'conv-open');
      var name = dom.create('span', 'conv-name', c.title || '新对话');
      var n = c.messages.length;
      var meta = dom.create('span', 'conv-meta',
        (n ? n + ' 条消息 · ' : '空对话 · ') + util.fmtWhen(c.updatedAt));
      open.appendChild(name);
      open.appendChild(meta);

      var more = dom.create('button', 'conv-more');
      more.type = 'button';
      more.setAttribute('data-act', 'conv-menu');
      more.setAttribute('data-testid', 'conv-more');
      more.setAttribute('aria-label', '会话操作');
      more.innerHTML = ICON.more;

      item.appendChild(open);
      item.appendChild(more);
      els.drawerList.appendChild(item);
    });
  };

  /* ----------------------------------------------------------- 欢迎页开关 */
  UI.updateWelcome = function () {
    var conv = DS.store.current();
    var empty = !conv || !conv.messages.length;
    if (els.welcome) {
      if (empty) els.welcome.removeAttribute('hidden');
      else els.welcome.setAttribute('hidden', '');
    }
    return empty;
  };

  /* ------------------------------------------------------------- 滚动控制 */
  UI.nearBottom = function (slack) {
    if (!els.stream) return true;
    var s = els.stream;
    return (s.scrollHeight - s.scrollTop - s.clientHeight) < (slack || 140);
  };

  UI.scrollToBottom = function (force) {
    if (!els.stream) return;
    if (!force && !UI.nearBottom()) return;
    els.stream.scrollTop = els.stream.scrollHeight;
  };

  /* ------------------------------------------------------------- 消息节点 */
  function thinkTitle(m) {
    if (m.status === 'streaming') {
      if (!m.reasoning) return '正在深度思考…';
      return '正在深度思考… ' + util.fmtDuration(m.reasoningMs || 0);
    }
    return '已深度思考 ' + util.fmtDuration(m.reasoningMs || 0);
  }

  function shouldShowThink(m) {
    if (m.role !== 'assistant') return false;
    if (m.reasoning && m.reasoning.trim()) return true;
    /* reasoner 正在跑、思考内容还没到：先占位，避免界面没反应 */
    return m.status === 'streaming' && m.model === DS.cfg.MODEL_REASONER;
  }

  function thinkOpen(m) {
    if (thinkOverride[m.id] !== undefined) return thinkOverride[m.id];
    return m.status === 'streaming' && shouldShowThink(m);
  }

  function buildThink(m) {
    var box = dom.create('div', 'think' + (thinkOpen(m) ? ' open' : ''));
    box.setAttribute('data-testid', 'think-block');

    var head = dom.create('button', 'think-head');
    head.type = 'button';
    head.setAttribute('data-act', 'toggle-think');
    head.setAttribute('data-testid', 'think-head');
    head.innerHTML = '<span class="think-dot"></span>';
    var label = dom.create('span', 'think-label', thinkTitle(m));
    head.appendChild(label);
    head.insertAdjacentHTML('beforeend', ICON.chev);

    var body = dom.create('div', 'think-body');
    var text = dom.create('div', 'think-text', m.reasoning || '');
    body.appendChild(text);

    box.appendChild(head);
    box.appendChild(body);
    return box;
  }

  function buildErrorBar(m) {
    if (!m.error) return null;
    var bar = dom.create('div', 'msg-error');
    bar.setAttribute('data-testid', 'msg-error');
    bar.setAttribute('role', 'alert');
    var txt = dom.create('div', 'err-text');
    if (m.error.code) {
      var code = dom.create('span', 'err-code', String(m.error.code));
      txt.appendChild(code);
    }
    txt.appendChild(document.createTextNode(m.error.message || '出错了'));
    bar.appendChild(txt);

    var retry = dom.create('button', 'err-retry', '重试');
    retry.type = 'button';
    retry.setAttribute('data-act', 'retry');
    retry.setAttribute('data-testid', 'msg-retry');
    bar.appendChild(retry);
    return bar;
  }

  function buildTools(m) {
    var tools = dom.create('div', 'msg-tools');
    tools.setAttribute('data-testid', 'msg-tools');

    var busy = m.status === 'streaming';

    function mk(act, icon, label, cls, testid) {
      var b = dom.create('button', 'tool' + (cls ? ' ' + cls : ''));
      b.type = 'button';
      b.setAttribute('data-act', act);
      b.setAttribute('data-testid', testid);
      b.innerHTML = icon + '<span>' + label + '</span>';
      return b;
    }

    var copyBtn = mk('copy-msg', ICON.copy, '复制', '', 'tool-copy');
    var regenBtn = mk('regen', ICON.regen, '重新生成', '', 'tool-regen');
    var delBtn = mk('del-turn', ICON.trash, '删除', 'danger', 'tool-delete');

    if (busy) {
      regenBtn.disabled = true;
      delBtn.disabled = true;
    }
    if (!m.content || !m.content.trim()) copyBtn.disabled = true;

    tools.appendChild(copyBtn);
    tools.appendChild(regenBtn);
    tools.appendChild(delBtn);
    return tools;
  }

  function buildUser(m) {
    var art = dom.create('article', 'msg msg-user');
    art.setAttribute('data-msg-id', m.id);
    art.setAttribute('data-testid', 'msg-user');
    var bubble = dom.create('div', 'bubble');
    bubble.textContent = m.content;
    art.appendChild(bubble);
    return art;
  }

  function buildAssistant(m, opts) {
    opts = opts || {};
    var streaming = m.status === 'streaming';
    var art = dom.create('article', 'msg msg-assistant');
    art.setAttribute('data-msg-id', m.id);
    art.setAttribute('data-testid', 'msg-assistant');

    var head = dom.create('div', 'msg-head');
    var av = dom.create('span', 'msg-avatar', 'DS');
    var model = dom.create('span', 'msg-model', m.model || DS.cfg.MODEL_CHAT);
    var time = dom.create('span', 'msg-time', util.fmtTime(m.ts));
    head.appendChild(av);
    head.appendChild(model);
    head.appendChild(time);
    art.appendChild(head);

    if (shouldShowThink(m)) art.appendChild(buildThink(m));

    var body = dom.create('div', 'msg-body md');
    body.setAttribute('data-testid', 'msg-body');
    body.innerHTML = DS.md.render(m.content || '', { streaming: streaming }) +
      (streaming ? '<span class="cursor" data-testid="stream-cursor"></span>' : '');
    DS.md.afterRender(body, { streaming: streaming });
    art.appendChild(body);

    var err = buildErrorBar(m);
    if (err) art.appendChild(err);

    art.appendChild(buildTools(m));
    return art;
  }

  UI.buildMessage = function (m, opts) {
    return m.role === 'user' ? buildUser(m) : buildAssistant(m, opts);
  };

  /* ------------------------------------------------------------- 全量渲染 */
  UI.renderMessages = function (opts) {
    opts = opts || {};
    if (!els.msgs) return;
    var conv = DS.store.current();
    els.msgs.innerHTML = '';
    if (conv && conv.messages.length) {
      var frag = document.createDocumentFragment();
      for (var i = 0; i < conv.messages.length; i += 1) {
        frag.appendChild(UI.buildMessage(conv.messages[i], {}));
      }
      els.msgs.appendChild(frag);
    }
    UI.updateWelcome();
    UI.renderTopbar();
    UI.scrollToBottom(true);
  };

  UI.renderAll = function () {
    UI.renderMessages();
    UI.renderDrawer();
    UI.renderTopbar();
    UI.updateWelcome();
  };

  UI.appendMessage = function (m, opts) {
    if (!els.msgs) return null;
    UI.updateWelcome();
    var node = UI.buildMessage(m, opts || {});
    els.msgs.appendChild(node);
    return node;
  };

  /* 局部更新（流式节流重绘入口）：只改这一条消息，不重建整列 */
  UI.patchMessage = function (convId, msgId, opts) {
    opts = opts || {};
    /* 只画当前会话：切走后不能把别的会话的消息追加进来 */
    var cur = DS.store.current();
    if (!cur || cur.id !== convId) return;
    var m = DS.store.getMessage(convId, msgId);
    if (!m) return;

    var art = els.msgs ? els.msgs.querySelector('[data-msg-id="' + m.id + '"]') : null;
    if (!art) {
      UI.appendMessage(m, opts);
      return;
    }

    var streaming = m.status === 'streaming';

    /* 思考块 */
    var think = art.querySelector('.think');
    if (shouldShowThink(m)) {
      if (!think) {
        /* 思考内容刚到：插到正文前面 */
        var body0 = art.querySelector('.msg-body');
        think = buildThink(m);
        art.insertBefore(think, body0);
      } else {
        var label = think.querySelector('.think-label');
        if (label) label.textContent = thinkTitle(m);
        var txt = think.querySelector('.think-text');
        if (txt) txt.textContent = m.reasoning || '';
        think.classList.toggle('open', thinkOpen(m));
      }
    } else if (think) {
      think.parentNode.removeChild(think);
    }

    /* 正文 */
    var body = art.querySelector('.msg-body');
    if (body) {
      var keepScroll = UI.nearBottom();
      body.innerHTML = DS.md.render(m.content || '', { streaming: streaming }) +
        (streaming ? '<span class="cursor" data-testid="stream-cursor"></span>' : '');
      DS.md.afterRender(body, { streaming: streaming });
      if (keepScroll) UI.scrollToBottom(true);
    }

    /* 错误条 */
    var oldErr = art.querySelector('.msg-error');
    if (oldErr) oldErr.parentNode.removeChild(oldErr);
    var errNode = buildErrorBar(m);
    if (errNode) {
      var tools0 = art.querySelector('.msg-tools');
      if (tools0) art.insertBefore(errNode, tools0);
      else art.appendChild(errNode);
    }

    /* 工具条重画（忙碌态/可用态） */
    var oldTools = art.querySelector('.msg-tools');
    if (oldTools) oldTools.parentNode.removeChild(oldTools);
    art.appendChild(buildTools(m));
  };

  /* 思考块开合（用户手动操作后不再被自动状态覆盖） */
  UI.toggleThink = function (node) {
    var box = node && node.closest ? node.closest('.think') : null;
    if (!box) return;
    var art = box.closest('[data-msg-id]');
    var msgId = art ? art.getAttribute('data-msg-id') : null;
    var open = !box.classList.contains('open');
    box.classList.toggle('open', open);
    if (msgId) thinkOverride[msgId] = open;
  };

  /* ---------------------------------------------------------------- 输入区 */
  UI.updateSendState = function () {
    if (!els.btnSend || !els.input) return;
    var busy = DS.chat && DS.chat.isBusy();
    var text = els.input.value.trim();
    els.btnSend.classList.toggle('is-busy', !!busy);
    els.btnSend.setAttribute('aria-label', busy ? '停止生成' : '发送');
    els.btnSend.disabled = busy ? false : !text;
    if (els.charCount) {
      if (text.length) {
        els.charCount.textContent = text.length + ' 字';
        els.charCount.removeAttribute('hidden');
      } else {
        els.charCount.setAttribute('hidden', '');
      }
    }
  };

  /* textarea 自适应高度：1~8 行 */
  UI.autosize = function () {
    var ta = els.input;
    if (!ta) return;
    ta.style.height = 'auto';
    var line = 24;
    var max = line * 8 + 8;
    var h = Math.min(max, Math.max(line, ta.scrollHeight));
    ta.style.height = h + 'px';
    ta.style.overflowY = ta.scrollHeight > max ? 'auto' : 'hidden';
  };

  /* 代码块复制反馈 */
  UI.flashCopy = function (btn) {
    if (!btn) return;
    var old = btn.getAttribute('data-old') || '复制';
    btn.setAttribute('data-old', old);
    btn.textContent = '已复制';
    btn.classList.add('done');
    setTimeout(function () {
      btn.textContent = btn.getAttribute('data-old') || '复制';
      btn.classList.remove('done');
    }, 1400);
  };

  DS.ui = UI;

})(window);
