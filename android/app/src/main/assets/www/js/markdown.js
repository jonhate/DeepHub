/* =============================================================================
 * markdown.js —— Markdown 渲染 + 净化 + 代码块装饰 + 语法高亮
 *
 * 策略：
 *   · vendor/marked.min.js 存在 → 用 marked（GFM）
 *   · 缺失 → 内置极简渲染器（标题/列表/表格/引用/行内代码/代码块/加粗/链接…）
 *   · vendor/purify.min.js 存在 → DOMPurify 净化；缺失 → 自带的保守清洗
 *   · vendor/highlight.min.js 存在 → 高亮（流式期间对超长代码跳过，避免卡顿）
 *   任何一环失败都不会白屏，只会退化成纯文本展示。
 * ============================================================================= */
(function (global) {
  'use strict';

  var DS = global.DS;
  var util = DS.util;
  var esc = util.esc;

  var MD = {};

  /* --------------------------------------------------------------- 能力探测 */
  MD.hasMarked = function () {
    var m = global.marked;
    return !!(m && (typeof m.parse === 'function' || typeof m === 'function'));
  };

  MD.hasPurify = function () {
    var p = global.DOMPurify;
    return !!(p && typeof p.sanitize === 'function');
  };

  MD.hasHighlight = function () {
    var h = global.hljs;
    return !!(h && (typeof h.highlightElement === 'function' || typeof h.highlightBlock === 'function'));
  };

  MD.caps = function () {
    return { marked: MD.hasMarked(), purify: MD.hasPurify(), highlight: MD.hasHighlight() };
  };

  /* ------------------------------------------------------------- 行内语法 */
  function inline(text) {
    var src = String(text == null ? '' : text);
    /* 先把行内代码切出来，避免代码里的 * _ [ ] 被当成标记 */
    var parts = src.split(/(`+[^`]*`+)/g);
    var out = '';
    for (var i = 0; i < parts.length; i += 1) {
      var p = parts[i];
      if (i % 2 === 1) {
        var ticks = /^`+/.exec(p)[0];
        var body = p.slice(ticks.length, p.length - ticks.length);
        out += '<code>' + esc(body) + '</code>';
        continue;
      }
      var t = esc(p);
      /* 链接（先于裸 URL，避免 URL 正则撕碎 markdown 链接） */
      t = t.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
      /* 裸 URL */
      t = t.replace(/(^|[\s(（])(https?:\/\/[^\s<>)）]+)/g,
        '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
      /* 加粗 / 斜体 / 删除线 */
      t = t.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
      t = t.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
      t = t.replace(/(^|[^*\w])\*([^*\n]+)\*/g, '$1<em>$2</em>');
      t = t.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
      /* 单个换行 → <br> */
      t = t.replace(/\n/g, '<br>');
      out += t;
    }
    return out;
  }

  /* ---------------------------------------------------------------- 代码块 */
  function codeBlock(code, lang) {
    var l = String(lang || '').trim().toLowerCase();
    var cls = l ? ' class="language-' + esc(l) + '"' : '';
    return '<pre data-lang="' + esc(l) + '"><code' + cls + '>' + esc(code) + '</code></pre>';
  }

  /* ------------------------------------------------------------------ 列表 */
  function renderList(items) {
    var html = '';
    var stack = [];

    function open(level, tag) {
      stack.push({ level: level, tag: tag });
      html += '<' + tag + '>';
    }
    function close() {
      var n = stack.pop();
      html += '</' + n.tag + '>';
    }

    for (var i = 0; i < items.length; i += 1) {
      var it = items[i];
      var lv = it.level;
      while (stack.length && stack[stack.length - 1].level > lv) {
        html += '</li>';
        close();
      }
      if (!stack.length) {
        open(lv, it.ordered ? 'ol' : 'ul');
      } else if (stack[stack.length - 1].level < lv) {
        open(lv, it.ordered ? 'ol' : 'ul');
      } else {
        html += '</li>';
      }
      html += '<li>' + inline(it.text);
    }
    while (stack.length) {
      html += '</li>';
      close();
    }
    return html;
  }

  /* ------------------------------------------------------------------ 表格 */
  function splitRow(line) {
    var s = String(line).trim();
    if (s.charAt(0) === '|') s = s.slice(1);
    if (s.charAt(s.length - 1) === '|') s = s.slice(0, -1);
    return s.split('|').map(function (c) { return c.trim(); });
  }

  function renderTable(head, aligns, rows) {
    var html = '<div class="table-wrap"><table><thead><tr>';
    head.forEach(function (c, i) {
      html += '<th' + (aligns[i] ? ' style="text-align:' + aligns[i] + '"' : '') + '>' + inline(c) + '</th>';
    });
    html += '</tr></thead><tbody>';
    rows.forEach(function (r) {
      html += '<tr>';
      for (var i = 0; i < head.length; i += 1) {
        html += '<td' + (aligns[i] ? ' style="text-align:' + aligns[i] + '"' : '') + '>' +
          inline(r[i] == null ? '' : r[i]) + '</td>';
      }
      html += '</tr>';
    });
    html += '</tbody></table></div>';
    return html;
  }

  /* -------------------------------------------------------- 内置块级渲染器 */
  function miniRender(src) {
    var text = String(src == null ? '' : src).replace(/\r\n?/g, '\n');
    var lines = text.split('\n');
    var out = [];
    var i = 0;

    while (i < lines.length) {
      var line = lines[i];

      if (/^\s*$/.test(line)) { i += 1; continue; }

      /* 围栏代码块（流式未闭合时按已到达内容渲染） */
      var fm = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)/.exec(line);
      if (fm) {
        var marker = fm[1].charAt(0);
        var lang = fm[2] || '';
        var buf = [];
        i += 1;
        var closer = new RegExp('^ {0,3}' + (marker === '`' ? '`' : '~') + '{' + fm[1].length + ',}\\s*$');
        while (i < lines.length && !closer.test(lines[i])) {
          buf.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1; /* 吃掉闭合行 */
        out.push(codeBlock(buf.join('\n'), lang));
        continue;
      }

      /* 标题 */
      var hm = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
      if (hm) {
        var lvl = hm[1].length;
        out.push('<h' + lvl + '>' + inline(hm[2]) + '</h' + lvl + '>');
        i += 1;
        continue;
      }

      /* 分隔线 */
      if (/^ {0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) {
        out.push('<hr>');
        i += 1;
        continue;
      }

      /* 表格：表头 + 对齐行 */
      if (/\|/.test(line) && i + 1 < lines.length &&
          /^ {0,3}\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1]) && /-/.test(lines[i + 1])) {
        var head = splitRow(line);
        var aligns = splitRow(lines[i + 1]).map(function (c) {
          var l = c.charAt(0) === ':';
          var r = c.charAt(c.length - 1) === ':';
          if (l && r) return 'center';
          if (r) return 'right';
          if (l) return 'left';
          return '';
        });
        i += 2;
        var rows = [];
        while (i < lines.length && /\|/.test(lines[i]) && !/^\s*$/.test(lines[i])) {
          rows.push(splitRow(lines[i]));
          i += 1;
        }
        out.push(renderTable(head, aligns, rows));
        continue;
      }

      /* 引用 */
      if (/^ {0,3}>/.test(line)) {
        var q = [];
        while (i < lines.length && /^ {0,3}>/.test(lines[i])) {
          q.push(lines[i].replace(/^ {0,3}>\s?/, ''));
          i += 1;
        }
        out.push('<blockquote>' + inline(q.join('\n')) + '</blockquote>');
        continue;
      }

      /* 列表 */
      var lm = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/.exec(line);
      if (lm) {
        var items = [];
        while (i < lines.length) {
          var m2 = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/.exec(lines[i]);
          if (m2) {
            var indent = m2[1].replace(/\t/g, '    ').length;
            items.push({
              level: Math.min(2, Math.floor(indent / 2)),
              ordered: /^\d/.test(m2[2]),
              text: m2[3]
            });
            i += 1;
            continue;
          }
          /* 缩进续行并入上一条 */
          if (items.length && /^\s{2,}\S/.test(lines[i])) {
            items[items.length - 1].text += '\n' + lines[i].trim();
            i += 1;
            continue;
          }
          break;
        }
        out.push(renderList(items));
        continue;
      }

      /* 段落 */
      var para = [];
      while (i < lines.length && !/^\s*$/.test(lines[i]) &&
             !/^ {0,3}(`{3,}|~{3,})/.test(lines[i]) &&
             !/^ {0,3}#{1,6}\s+/.test(lines[i]) &&
             !/^ {0,3}>/.test(lines[i]) &&
             !/^(\s*)([-*+]|\d{1,9}[.)])\s+/.test(lines[i])) {
        para.push(lines[i]);
        i += 1;
        /* 防止死循环：极端行不匹配任何规则时也要前进 */
        if (para.length > 4000) break;
      }
      if (!para.length) { para.push(lines[i]); i += 1; }
      out.push('<p>' + inline(para.join('\n')) + '</p>');
    }

    return out.join('');
  }

  /* ------------------------------------------------------------------ 净化 */
  var DROP_TAGS = 'script|style|iframe|object|embed|link|meta|form|input|textarea|select|base|button';

  function scrub(html) {
    var s = String(html);
    s = s.replace(new RegExp('<\\s*(' + DROP_TAGS + ')\\b[\\s\\S]*?<\\s*\\/\\s*\\1\\s*>', 'gi'), '');
    s = s.replace(new RegExp('<\\s*\\/?\\s*(' + DROP_TAGS + ')\\b[^>]*>', 'gi'), '');
    s = s.replace(/\son[a-z]+\s*=\s*"[^"]*"/gi, '');
    s = s.replace(/\son[a-z]+\s*=\s*'[^']*'/gi, '');
    s = s.replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, '');
    s = s.replace(/(href|src)\s*=\s*("|')\s*(javascript|data|vbscript):[^"']*\2/gi, '$1="#"');
    s = s.replace(/(href|src)\s*=\s*(javascript|data|vbscript):[^\s>]+/gi, '$1="#"');
    return s;
  }

  function sanitize(html) {
    if (MD.hasPurify()) {
      try {
        return global.DOMPurify.sanitize(html, {
          USE_PROFILES: { html: true },
          ADD_ATTR: ['target', 'rel', 'data-lang'],
          FORBID_TAGS: ['style', 'form', 'input', 'textarea', 'select', 'button', 'iframe', 'object', 'embed'],
          FORBID_ATTR: ['style', 'onerror', 'onload', 'onclick']
        });
      } catch (e) {
        /* 落到自己的清洗 */
      }
    }
    return scrub(html);
  }

  /* ------------------------------------------------------------------ 渲染 */
  /**
   * @param {string} text  原始 markdown
   * @param {object} opts  {streaming:boolean}
   * @return {string} 已净化的 HTML
   */
  MD.render = function (text, opts) {
    opts = opts || {};
    var src = String(text == null ? '' : text);
    if (!src) return '';

    if (MD.hasMarked()) {
      try {
        var m = global.marked;
        var fn = typeof m.parse === 'function' ? m.parse : m;
        var html = fn.call(m, src, { gfm: true, breaks: true, async: false });
        if (typeof html === 'string' && html) return sanitize(html);
        if (html && typeof html.then === 'function') {
          /* 万一拿到 Promise（async 配置），先给出纯文本，随后异步替换由上层重绘兜底 */
          return '<p>' + inline(src) + '</p>';
        }
      } catch (e) {
        if (global.console) console.warn('[md] marked 渲染失败，回退内置渲染器', e);
      }
    }
    return sanitize(miniRender(src));
  };

  /* --------------------------------------------------- 渲染后 DOM 后处理 */
  /**
   * 把 <pre><code> 包成带语言标签与复制按钮的代码块、包装表格、处理外链、高亮。
   * 幂等：已处理过的节点不会重复包装。
   * @param {Element} root
   * @param {object} opts {streaming:boolean, highlight:boolean}
   */
  MD.afterRender = function (root, opts) {
    if (!root) return;
    opts = opts || {};

    /* 1) 表格外层滚动容器 */
    var tables = root.querySelectorAll('table');
    for (var t = 0; t < tables.length; t += 1) {
      var tb = tables[t];
      var p = tb.parentNode;
      if (p && p.classList && p.classList.contains('table-wrap')) continue;
      var wrap = document.createElement('div');
      wrap.className = 'table-wrap';
      if (p) {
        p.insertBefore(wrap, tb);
        wrap.appendChild(tb);
      }
    }

    /* 2) 代码块装饰 */
    var pres = root.querySelectorAll('pre');
    for (var k = 0; k < pres.length; k += 1) {
      var pre = pres[k];
      var parent = pre.parentNode;
      if (parent && parent.classList && parent.classList.contains('codeblock')) continue;

      var codeEl = pre.querySelector('code') || pre;
      var lang = '';
      var cls = (codeEl.getAttribute && codeEl.getAttribute('class')) || '';
      var cm = /language-([\w+#.-]+)/.exec(cls);
      if (cm) lang = cm[1];
      if (!lang) lang = pre.getAttribute('data-lang') || '';

      var box = document.createElement('div');
      box.className = 'codeblock';
      box.setAttribute('data-testid', 'codeblock');

      var head = document.createElement('div');
      head.className = 'codeblock-head';

      var label = document.createElement('span');
      label.className = 'codeblock-lang';
      label.textContent = lang || 'text';

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'codeblock-copy';
      btn.setAttribute('data-act', 'copy-code');
      btn.setAttribute('data-testid', 'code-copy');
      btn.textContent = '复制';

      head.appendChild(label);
      head.appendChild(btn);

      if (parent) {
        parent.insertBefore(box, pre);
        box.appendChild(head);
        box.appendChild(pre);
      }

      /* 3) 高亮（流式期间对超长代码跳过，避免每帧重排） */
      var src = codeEl.textContent || '';
      var allow = opts.highlight !== false;
      if (opts.streaming && src.length > 4000) allow = false;
      if (allow && MD.hasHighlight() && !codeEl.getAttribute('data-hl')) {
        try {
          codeEl.setAttribute('data-hl', '1');
          if (typeof global.hljs.highlightElement === 'function') {
            global.hljs.highlightElement(codeEl);
          } else {
            global.hljs.highlightBlock(codeEl);
          }
        } catch (e) {
          /* 语言不支持等，忽略 */
        }
      }
    }

    /* 4) 链接：外链走系统浏览器，其它协议一律摘掉 */
    var as = root.querySelectorAll('a');
    for (var a = 0; a < as.length; a += 1) {
      var link = as[a];
      var href = link.getAttribute('href') || '';
      if (/^https?:\/\//i.test(href)) {
        link.setAttribute('target', '_blank');
        link.setAttribute('rel', 'noopener noreferrer');
        link.setAttribute('data-ext', '1');
      } else {
        link.removeAttribute('href');
      }
    }
  };

  /* 供其他模块复用：把纯文本安全地塞进气泡 */
  MD.text = function (s) { return esc(s); };

  DS.md = MD;

})(window);
