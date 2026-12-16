#!/usr/bin/env node
/* =============================================================================
 * tools/dom-smoke.mjs —— 纯静态 DOM/契约检查（不装 jsdom，只用 Node 内置能力）
 *
 * 检查项：
 *   1. index.html 引用的每个本地 js/css 文件是否存在、非空
 *   2. HTML 里的每个 id 是否在 js 里被引用（另一方向：js 引用了不存在的 id → FAIL）
 *   3. js 里所有 AndroidBridge.call('xxx')（以及 bridge.call/裸 call）的方法名是否都在
 *      docs/BRIDGE.md 的清单里
 *   4. 附加：
 *      · HTML 内 id 重复
 *      · 脚本加载顺序（core.js 必须最先，因为其它模块在 IIFE 里就读 DS.util）
 *      · window.__nativeEvent 是否在第一个外链脚本之前就地定义（BRIDGE.md §2 要求）
 *      · DS.<ns> 跨模块引用是否都有定义（命名空间缺失算 FAIL，成员缺失算 WARN）
 *      · 除 bridge.js 之外是否有人直接摸 window.AndroidBridge（分层违规）
 *      · data-testid 清单与数量（给后续自动化用）
 *
 * 用法：node tools/dom-smoke.mjs [--verbose]
 * 退出码：0 = 无 FAIL（可能有 WARN）；1 = 有 FAIL
 * ============================================================================= */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const WWW = path.join(ROOT, 'app', 'src', 'main', 'assets', 'www');
const INDEX = path.join(WWW, 'index.html');
const BRIDGE_MD = path.join(ROOT, 'docs', 'BRIDGE.md');
const VERBOSE = process.argv.includes('--verbose');

let pass = 0, fail = 0, warn = 0, skip = 0;
const failed = [];
const OK = (m) => { pass++; console.log(`  PASS  ${m}`); };
const NG = (m) => { fail++; failed.push(m); console.log(`  FAIL  ${m}`); };
const WN = (m) => { warn++; console.log(`  WARN  ${m}`); };
const SK = (m) => { skip++; console.log(`  SKIP  ${m}`); };
const sec = (t) => console.log(`\n[${t}]`);

if (!fs.existsSync(INDEX)) {
  console.log(`FAIL  找不到 ${INDEX}`);
  process.exit(1);
}
const html = fs.readFileSync(INDEX, 'utf8');

/* ---------------------------------------------------------------- 工具 */
const lineOf = (text, idx) => text.slice(0, idx).split('\n').length;
const readIf = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null);

console.log('='.repeat(74));
console.log('dom-smoke.mjs —— Web UI 静态冒烟检查');
console.log('='.repeat(74));
console.log(`工程根 : ${ROOT}`);
console.log(`页面   : ${INDEX}`);
console.log(`时间   : ${new Date().toISOString()}`);

/* ============================================================ 1. 资源存在性 */
sec('1. index.html 引用的本地资源');

const refs = [];   // {kind, url, index}
for (const m of html.matchAll(/<script\b([^>]*)>/gi)) {
  const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(m[1]);
  if (src) refs.push({ kind: 'script', url: src[1], index: m.index });
}
for (const m of html.matchAll(/<link\b([^>]*)>/gi)) {
  const rel = /\brel\s*=\s*["']([^"']+)["']/i.exec(m[1]);
  const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(m[1]);
  if (href && rel && /stylesheet/i.test(rel[1])) refs.push({ kind: 'css', url: href[1], index: m.index });
}

const jsEntries = [];  // 需要做 JS 分析的（排除 vendor）
let resBad = 0;
for (const r of refs) {
  if (/^(https?:|data:|mailto:|javascript:|#)/i.test(r.url)) {
    SK(`${r.kind} ${r.url}（远程/内联，跳过）`);
    continue;
  }
  const abs = path.join(WWW, r.url);
  const exists = fs.existsSync(abs);
  const size = exists ? fs.statSync(abs).size : 0;
  if (!exists) { NG(`${r.kind} ${r.url} 不存在（index.html:${lineOf(html, r.index)}）`); resBad++; continue; }
  if (!size) { NG(`${r.kind} ${r.url} 是空文件`); resBad++; continue; }
  OK(`${r.kind.padEnd(6)} ${r.url}  (${(size / 1024).toFixed(1)} KB)`);
  if (r.kind === 'script' && !/^vendor\//.test(r.url)) {
    jsEntries.push({ url: r.url, abs, text: fs.readFileSync(abs, 'utf8'), index: r.index });
  }
}
if (!resBad) console.log(`        共 ${refs.length} 个本地引用，全部就绪；其中应用脚本 ${jsEntries.length} 个`);

/* ============================================================ 2. HTML id 清单 */
sec('2. HTML 中的 id');

const htmlIds = [];
for (const m of html.matchAll(/\sid\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
  const id = (m[1] ?? m[2] ?? '').trim();
  if (id) htmlIds.push({ id, line: lineOf(html, m.index) });
}
const idCount = new Map();
for (const { id } of htmlIds) idCount.set(id, (idCount.get(id) || 0) + 1);
const dupIds = [...idCount.entries()].filter(([, n]) => n > 1);
if (dupIds.length === 0) OK(`HTML 里 ${htmlIds.length} 个 id 无重复`);
else NG(`HTML 有重复 id：${dupIds.map(([id, n]) => `${id}×${n}`).join(', ')}`);

const idSet = new Set(htmlIds.map((x) => x.id));

/* ============================================================ 3. JS 引用 id */
sec('3. JS 里引用的 id 是否都在 HTML 中存在');

const jsIdRefs = [];   // {id, file, line}
const RE_BYID = /\b(?:byId|getElementById)\(\s*["']([A-Za-z0-9_-]+)["']\s*\)/g;
const RE_QS = /querySelector(?:All)?\(\s*["']#([A-Za-z0-9_-]+)/g;
for (const js of jsEntries) {
  for (const m of js.text.matchAll(RE_BYID)) jsIdRefs.push({ id: m[1], file: js.url, line: lineOf(js.text, m.index) });
  for (const m of js.text.matchAll(RE_QS)) jsIdRefs.push({ id: m[1], file: js.url, line: lineOf(js.text, m.index) });
}
const missingInHtml = [...new Map(jsIdRefs.filter((r) => !idSet.has(r.id)).map((r) => [r.id, r])).values()];
if (missingInHtml.length === 0) {
  OK(`JS 引用 ${new Set(jsIdRefs.map((r) => r.id)).size} 个 id，全部存在于 HTML`);
} else {
  for (const r of missingInHtml) NG(`JS 引用了 HTML 里不存在的 #${r.id}（${r.file}:${r.line}）→ 运行时拿到 null`);
}
const referencedIds = new Set(jsIdRefs.map((r) => r.id));

/* ============================================================ 4. HTML id 是否都被 JS 用到 */
sec('4. HTML 的每个 id 是否在 JS 中被引用');

const unusedIds = htmlIds.filter(({ id }) => !referencedIds.has(id));
if (unusedIds.length === 0) {
  OK(`HTML 的 ${htmlIds.length} 个 id 全部被 JS 引用`);
} else {
  // 纯样式/语义锚点（CSS 用）属正常，降级为 WARN 但列清楚
  WN(`有 ${unusedIds.length} 个 id 未被任何 JS 引用（若仅用于 CSS/语义可忽略）：`
    + unusedIds.map((u) => `#${u.id}@${u.line}`).join(', '));
}

/* ============================================================ 5. 脚本顺序 / 原生入口 */
sec('5. 脚本加载顺序与原生入口');

const jsOrder = jsEntries.map((j) => j.url);
if (jsOrder[0] === 'js/core.js') OK(`首个应用脚本是 js/core.js（其余模块在 IIFE 里直接读 DS.util）`);
else NG(`首个应用脚本是 ${jsOrder[0] ?? '(无)'}，应为 js/core.js`);
console.log(`        加载顺序：${jsOrder.join(' → ')}`);

const inlineNative = html.search(/window\.__nativeEvent\s*=/);
const firstExternalScript = refs.filter((r) => r.kind === 'script').map((r) => r.index)[0] ?? Infinity;
if (inlineNative < 0) NG('index.html 里没有定义 window.__nativeEvent（BRIDGE.md §2 要求）');
else if (inlineNative < firstExternalScript) OK('window.__nativeEvent 在第一个外链脚本之前就地定义（符合 §2）');
else NG('window.__nativeEvent 定义晚于外链脚本，原生事件会丢失');

/* ============================================================ 6. 桥方法名 vs BRIDGE.md */
sec('6. JS 调用的桥方法名 vs docs/BRIDGE.md');

const md = readIf(BRIDGE_MD);
let docMethods = new Set();
if (!md) {
  NG(`读不到 ${BRIDGE_MD}，无法校验桥方法名`);
} else {
  for (const m of md.matchAll(/^\|\s*`([A-Za-z_][A-Za-z0-9_]*)\s*\(([^`]*)`\s*\|/gm)) docMethods.add(m[1]);
  if (docMethods.size) OK(`从 BRIDGE.md 解析出 ${docMethods.size} 个桥方法：${[...docMethods].join(', ')}`);
  else NG('BRIDGE.md 里没解析出任何桥方法（表格格式变了？）');
}

const RE_CALL = /\bcall\(\s*["']([A-Za-z_][A-Za-z0-9_]*)["']/g;
const RE_RAW = /AndroidBridge\s*(?:\.|\[\s*["'])([A-Za-z_][A-Za-z0-9_]*)/g;
const callSites = [];   // {name, file, line, via}
for (const js of jsEntries) {
  for (const m of js.text.matchAll(RE_CALL)) callSites.push({ name: m[1], file: js.url, line: lineOf(js.text, m.index), via: 'call()' });
  for (const m of js.text.matchAll(RE_RAW)) callSites.push({ name: m[1], file: js.url, line: lineOf(js.text, m.index), via: 'AndroidBridge.' });
}
const usedNames = new Set(callSites.map((c) => c.name));
const unknown = callSites.filter((c) => docMethods.size && !docMethods.has(c.name));
if (callSites.length === 0) {
  SK('JS 里没有找到任何 call(\'xxx\') 字面量调用');
} else if (unknown.length === 0) {
  OK(`${callSites.length} 处桥调用，方法名全部在 BRIDGE.md 清单内（去重后 ${usedNames.size} 个）`);
} else {
  for (const u of unknown) NG(`桥方法 "${u.name}" 不在 BRIDGE.md 清单里（${u.file}:${u.line}, ${u.via}）`);
}
if (VERBOSE) {
  const byName = new Map();
  for (const c of callSites) byName.set(c.name, (byName.get(c.name) || 0) + 1);
  console.log(`        调用统计：${[...byName.entries()].map(([n, k]) => `${n}×${k}`).join(', ')}`);
}
const unusedDoc = [...docMethods].filter((n) => !usedNames.has(n));
if (docMethods.size) {
  if (unusedDoc.length === 0) OK('BRIDGE.md 的方法全部有 JS 调用点');
  else WN(`BRIDGE.md 中这些方法当前没被 JS 调用（可能还没接线）：${unusedDoc.join(', ')}`);
}

/* ============================================================ 7. 分层：只有 bridge.js 能直接摸 AndroidBridge */
sec('7. 分层检查（raw bridge 只能出现在 js/bridge.js）');
let layerBad = 0;
for (const js of jsEntries) {
  if (js.url === 'js/bridge.js') continue;
  for (const m of js.text.matchAll(/window\.AndroidBridge|global\.AndroidBridge|\bAndroidBridge\s*\./g)) {
    WN(`非 bridge.js 直接访问 AndroidBridge（${js.url}:${lineOf(js.text, m.index)}）—— 建议统一走 DS.bridge`);
    layerBad++;
  }
}
if (layerBad === 0) OK('除 js/bridge.js 外无人直接访问 window.AndroidBridge');

/* ============================================================ 8. DS 命名空间跨模块引用 */
sec('8. DS.<namespace> 跨模块引用');

const assignedNs = new Map();   // ns -> [{file, line}]
for (const js of jsEntries) {
  for (const m of js.text.matchAll(/DS\.([A-Za-z_$][\w$]*)\s*=/g)) {
    if (!assignedNs.has(m[1])) assignedNs.set(m[1], []);
    assignedNs.get(m[1]).push({ file: js.url, line: lineOf(js.text, m.index) });
  }
}
const usedNs = new Map();       // ns -> [{member, file, line}]
for (const js of jsEntries) {
  for (const m of js.text.matchAll(/DS\.([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)/g)) {
    const ns = m[1];
    if (!usedNs.has(ns)) usedNs.set(ns, []);
    usedNs.get(ns).push({ member: m[2], file: js.url, line: lineOf(js.text, m.index) });
  }
}
const nsMissing = [...usedNs.keys()].filter((ns) => !assignedNs.has(ns));
if (nsMissing.length === 0) OK(`DS 命名空间齐备：${[...assignedNs.keys()].sort().join(', ')}`);
else {
  for (const ns of nsMissing) {
    const sites = usedNs.get(ns).slice(0, 3).map((u) => `${u.file}:${u.line}`).join(', ');
    NG(`DS.${ns} 被引用但从未赋值（${sites}…）`);
  }
}
// 成员级：只在定义该命名空间的文件里查一下有没有这个成员标识（宽松，仅 WARN）
let memberWarn = 0;
for (const [ns, uses] of usedNs) {
  const defs = assignedNs.get(ns);
  if (!defs || !defs.length) continue;
  const files = [...new Set(defs.map((d) => d.file))];
  const texts = files.map((f) => jsEntries.find((j) => j.url === f)?.text ?? '');
  for (const u of uses) {
    const re = new RegExp(`\\b${u.member}\\s*[:=]`);
    if (!texts.some((t) => re.test(t))) {
      WN(`DS.${ns}.${u.member} 在定义文件（${files.join(',')}）里找不到同名成员定义（${u.file}:${u.line}）`);
      memberWarn++;
    }
  }
}
if (!memberWarn) OK('所有 DS.<ns>.<member> 引用的成员都能在定义文件里找到');

/* ============================================================ 9. data-testid 清单 */
sec('9. data-testid 清单（给自动化用）');
const testids = [...html.matchAll(/data-testid\s*=\s*["']([^"']+)["']/g)].map((m) => m[1]);
const uniqTestids = [...new Set(testids)];
console.log(`        HTML 中 ${testids.length} 处 data-testid，去重 ${uniqTestids.length} 个：`);
console.log(`        ${uniqTestids.join(', ')}`);
const jsTestids = new Set();
for (const js of jsEntries) for (const m of js.text.matchAll(/['"]data-testid['"]\s*,\s*["']([^"']+)["']/g)) jsTestids.add(m[1]);
console.log(`        JS 动态生成的 data-testid：${[...jsTestids].join(', ') || '(无)'}`);
OK('data-testid 清单已导出');

/* ============================================================ 汇总 */
console.log('\n' + '='.repeat(74));
console.log(`汇总：PASS=${pass}  FAIL=${fail}  WARN=${warn}  SKIP=${skip}`);
if (fail > 0) {
  console.log('\n失败项：');
  for (const f of failed) console.log(`  - ${f}`);
  console.log('\n结果: FAIL');
  process.exit(1);
}
console.log('\n结果: PASS');
process.exit(0);
