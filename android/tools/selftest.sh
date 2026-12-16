#!/usr/bin/env bash
# =============================================================================
# tools/selftest.sh —— 不依赖 Android 设备，用本机 Edge headless 真跑一遍 Web UI
#
#   输入：app/src/main/assets/www/index.html（只读；绝不修改 assets/www）
#   产物：build/selftest.log            全部 PASS/FAIL 明细 + console 摘要
#         build/selftest.png            412x915 截图
#         build/selftest.dom.html       真实 index.html 的 dump-dom
#         build/selftest.probe.dom.html 注入探针版页面的 dump-dom（无桥）
#         build/selftest.mock.dom.html  注入 mock 桥版页面的 dump-dom
#         build/selftest.edge-*.log     Edge 原始 stderr
#   跑完会把以上产物镜像一份到 tools/out/（build/ 是 APK 打包目录，会被清空）。
#
# 为什么还要「注入探针」那一轮：
#   Edge headless 的 --enable-logging 抓不到「子资源 404」（脚本缺失是静默的），
#   也分不清 console.log 与 console.error。探针在 head 最前面包住 console.* 与
#   window.onerror，并把结果写进 DOM，dump-dom 就能一次性拿到准确计数。
#   探针只在 build/ 下的副本里生效，assets/www 一个字节都不动。
#
# 用法：
#   bash tools/selftest.sh
#   EDGE_BIN="/c/Program Files/Microsoft/Edge/Application/msedge.exe" bash tools/selftest.sh
#   KEEP_PROFILE=1 bash tools/selftest.sh   # 保留临时 user-data-dir 便于排查
#
# 退出码：0=全 PASS（允许 WARN/SKIP）；1=有 FAIL；2=环境不可用
# =============================================================================
set -uo pipefail

# ----------------------------------------------------------------- 路径 / 变量
SELF_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
ROOT=$(cd "$SELF_DIR/.." && pwd)
WWW="$ROOT/app/src/main/assets/www"
INDEX="$WWW/index.html"
# build/ 是 APK 打包脚本的输出目录，跑一次打包就会被清空，
# 所以每次运行结束再把关键产物镜像到 tools/out/（那里不会被清）。
OUT="${SELFTEST_OUT:-$ROOT/build}"
MIRROR="$ROOT/tools/out"
LOG="$OUT/selftest.log"
SHOT="$OUT/selftest.png"
DOM_A="$OUT/selftest.dom.html"
PROBE_SRC="$OUT/.selftest-probe.cjs"
PNG_SRC="$OUT/.selftest-png.cjs"
REP_SRC="$OUT/.selftest-report.cjs"
PROBE_HTML="$OUT/selftest.probe.html"
DOM_C="$OUT/selftest.probe.dom.html"
MOCK_HTML="$OUT/selftest.mock.html"
DOM_D="$OUT/selftest.mock.dom.html"
RAW_A="$OUT/selftest.edge-a.log"
RAW_B="$OUT/selftest.edge-b.log"
RAW_C="$OUT/selftest.edge-c.log"
RAW_D="$OUT/selftest.edge-d.log"
PNG_INFO="$OUT/.selftest-png.txt"
REP_C="$OUT/.selftest-report-c.txt"
REP_D="$OUT/.selftest-report-d.txt"

WIN_W=412
WIN_H=915
VTB=4000          # 虚拟时间预算：给 load 之后的 1.5s 探针留余量

mkdir -p "$OUT"
: > "$LOG"

PASS=0; FAIL=0; WARN=0; SKIP=0
FAILED_ITEMS=()

log()  { printf '%s\n' "$*" >>"$LOG"; printf '%s\n' "$*"; }
ok()   { PASS=$((PASS+1)); printf 'PASS  %s\n' "$*" | tee -a "$LOG" >/dev/null; printf 'PASS  %s\n' "$*"; }
bad()  { FAIL=$((FAIL+1)); FAILED_ITEMS+=("$*"); printf 'FAIL  %s\n' "$*" | tee -a "$LOG" >/dev/null; printf 'FAIL  %s\n' "$*"; }
warn() { WARN=$((WARN+1)); printf 'WARN  %s\n' "$*" | tee -a "$LOG" >/dev/null; printf 'WARN  %s\n' "$*"; }
skip() { SKIP=$((SKIP+1)); printf 'SKIP  %s\n' "$*" | tee -a "$LOG" >/dev/null; printf 'SKIP  %s\n' "$*"; }
hdr()  { printf '\n%s\n%s\n' "$*" "--------------------------------------------------------------------" | tee -a "$LOG" >/dev/null; printf '\n%s\n%s\n' "$*" "--------------------------------------------------------------------"; }

win_path() { if command -v cygpath >/dev/null 2>&1; then cygpath -m "$1"; else printf '%s' "$1"; fi; }
ROOT_W=$(win_path "$ROOT")
INDEX_URL="file:///$ROOT_W/app/src/main/assets/www/index.html"
WWW_URL="file:///$ROOT_W/app/src/main/assets/www/"
# 传给 node 的路径必须是 Windows 风格（node 不认 MSYS 的 /c/...）
INDEX_W=$(win_path "$INDEX")
OUT_W=$(win_path "$OUT")
PROBE_HTML_W="$OUT_W/selftest.probe.html"
MOCK_HTML_W="$OUT_W/selftest.mock.html"
DOM_C_W="$OUT_W/selftest.probe.dom.html"
DOM_D_W="$OUT_W/selftest.mock.dom.html"
SHOT_W="$OUT_W/selftest.png"

kv() { # kv <file> <key>  —— 读 KEY=VALUE 行
  sed -n "s/^$2=//p" "$1" 2>/dev/null | head -1
}

# ----------------------------------------------------------------- 0. 环境
hdr "[0] 环境"
log "时间      : $(date '+%Y-%m-%d %H:%M:%S %z')"
log "工程根    : $ROOT"
log "页面      : $INDEX"

[ -f "$INDEX" ] || { bad "找不到 $INDEX"; printf '\n结果: FAIL（页面不存在）\n'; exit 2; }

EDGE_BIN="${EDGE_BIN:-}"
if [ -z "$EDGE_BIN" ]; then
  for c in "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
           "/c/Program Files/Microsoft/Edge/Application/msedge.exe"; do
    [ -x "$c" ] && { EDGE_BIN="$c"; break; }
  done
fi
[ -z "$EDGE_BIN" ] && EDGE_BIN=$(command -v msedge 2>/dev/null || true)
if [ -z "$EDGE_BIN" ] || [ ! -x "$EDGE_BIN" ]; then
  bad "找不到 Edge（可用 EDGE_BIN=/path/to/msedge.exe 指定）"
  printf '\n结果: FAIL（环境不可用）\n'; exit 2
fi
ok "Edge 可执行 : $EDGE_BIN"
log "Edge 版本   : $("$EDGE_BIN" --version 2>/dev/null | head -1 | tr -d '\r')"

NODE_BIN=$(command -v node 2>/dev/null || true)
if [ -n "$NODE_BIN" ]; then ok "Node        : $(node --version 2>/dev/null)"; else warn "没有 node：探针/截图校验降级"; fi

# ----------------------------------------------------------------- 1. 快照
hdr "[1] 被检文件快照（assets/www 可能正被另一 agent 改动）"
if command -v sha256sum >/dev/null 2>&1; then
  ( cd "$WWW" && find . -type f \( -name '*.html' -o -name '*.js' -o -name '*.css' \) \
      -not -path './vendor/*' -print0 | sort -z | xargs -0 sha256sum ) 2>/dev/null \
    | sed 's/^/        /' | tee -a "$LOG"
  ok "已记录 www/ 下 html/js/css 的 sha256"
else
  skip "无 sha256sum，跳过快照"
fi

# ----------------------------------------------------------------- 2. 静态资源存在性
# Edge headless 对「脚本 404」静默，因此必须静态补一道。
hdr "[2] index.html 引用的本地资源是否存在"
RES_BAD=0; RES_LIST=()
while IFS= read -r rel; do
  [ -z "$rel" ] && continue
  case "$rel" in http://*|https://*|data:*|"#"*|mailto:*|javascript:*) continue;; esac
  if [ ! -f "$WWW/$rel" ]; then RES_BAD=$((RES_BAD+1)); RES_LIST+=("$rel"); log "        MISSING  $rel"
  elif [ ! -s "$WWW/$rel" ]; then RES_BAD=$((RES_BAD+1)); RES_LIST+=("$rel"); log "        EMPTY    $rel"; fi
done < <(grep -oE '(src|href)="[^"]+"' "$INDEX" | sed -E 's/^(src|href)="//; s/"$//')
if [ "$RES_BAD" -eq 0 ]; then ok "所有被引用的本地 js/css/资源都存在且非空"
else bad "有 $RES_BAD 个被引用的本地资源缺失/为空：${RES_LIST[*]}"; fi

# ----------------------------------------------------------------- 3. Edge 运行封装
make_profile() {
  local p
  p=$(mktemp -d -t "edgeprof-$1-XXXXXX" 2>/dev/null) || p=""
  if [ -z "$p" ]; then p="$OUT/.profile-$1-$$-$RANDOM"; mkdir -p "$p"; fi
  win_path "$p"
}

EDGE_COMMON=(
  --headless=new
  --disable-gpu
  --no-first-run
  --no-default-browser-check
  --disable-extensions
  --disable-component-update
  --disable-background-networking
  --disable-sync
  --metrics-recording-only
  --mute-audio
  --hide-scrollbars
  --enable-logging=stderr
  --v=1
  "--window-size=$WIN_W,$WIN_H"
  "--virtual-time-budget=$VTB"
)

page_console()   { grep -E ':INFO:CONSOLE' "$1" 2>/dev/null | grep -E 'source: file://' || true; }
uncaught_lines() { page_console "$1" | grep -E '"Uncaught |Unhandled ' || true; }

run_edge() { # $1=tag $2=rawlog $3=stdout-or-empty; shift 3; rest=extra edge args
  local tag=$1 raw=$2 so=$3; shift 3
  local prof t0 t1 rc dur
  prof=$(make_profile "$tag")
  t0=$(date +%s%3N 2>/dev/null || date +%s)
  if [ -n "$so" ]; then
    timeout 120 "$EDGE_BIN" "${EDGE_COMMON[@]}" "--user-data-dir=$prof" "$@" >"$so" 2>"$raw"
  else
    timeout 120 "$EDGE_BIN" "${EDGE_COMMON[@]}" "--user-data-dir=$prof" "$@" >/dev/null 2>"$raw"
  fi
  rc=$?
  t1=$(date +%s%3N 2>/dev/null || date +%s)
  dur=$(( t1 - t0 ))
  log "        [$tag] exit=$rc 用时=${dur}ms profile=$prof"
  [ "${KEEP_PROFILE:-0}" = "1" ] || rm -rf "$prof" 2>/dev/null || true
  return $rc
}

# ----------------------------------------------------------------- 4. 真实页面 run A
hdr "[3] Edge headless 加载真实 index.html（--dump-dom + --enable-logging）"
if run_edge A "$RAW_A" "$DOM_A" --dump-dom "$INDEX_URL"; then
  ok "Edge 正常退出（run A: dump-dom）"
else
  bad "Edge 退出码非 0（run A），见 build/selftest.edge-a.log"
fi
if [ -s "$DOM_A" ]; then ok "dump-dom 有输出（$(wc -c <"$DOM_A" | tr -d ' ') 字节）"; else bad "dump-dom 无输出"; fi

PC_N=$(page_console "$RAW_A" | grep -c . || true)
log "        页面 console 行数: $PC_N"
[ "$PC_N" -gt 0 ] && page_console "$RAW_A" | sed 's/^/        CONSOLE| /' | tee -a "$LOG" >/dev/null
UNC_N=$(uncaught_lines "$RAW_A" | grep -c . || true)
if [ "$UNC_N" -eq 0 ]; then ok "无未捕获异常（Uncaught / Unhandled）"
else bad "捕获 $UNC_N 条未捕获异常（见上 CONSOLE| 行）"; fi

MISS_DOM=()
for id in app topbar stream msgs welcome composer input btnSend btnModel drawer settingsSheet toastRoot boot modalRoot; do
  grep -q "id=\"$id\"" "$DOM_A" || MISS_DOM+=("#$id")
done
if [ "${#MISS_DOM[@]}" -eq 0 ]; then ok "主要 DOM 节点齐备（14 个关键 id）"
else bad "DOM 缺少：${MISS_DOM[*]}"; fi

BOOT_LINE=$(grep -o '<div class="[^"]*" id="boot"[^>]*>[^<]*' "$DOM_A" | head -1)
log "        boot 节点: ${BOOT_LINE:-<none>}"
if [ -z "$BOOT_LINE" ]; then
  bad "DOM 里找不到 #boot"
elif printf '%s' "$BOOT_LINE" | grep -q 'boot--fail'; then
  bad "启动兜底已触发（boot--fail）：整页脚本没跑起来"
elif printf '%s' "$BOOT_LINE" | grep -qE 'hidden=""|hidden>'; then
  ok "启动遮罩已隐藏（app 初始化完成）"
elif printf '%s' "$BOOT_LINE" | grep -q '正在启动'; then
  bad "仍停在「正在启动…」：app 初始化未完成（app.js 或依赖缺失/抛错）"
else
  warn "启动遮罩状态不明：$BOOT_LINE"
fi

# ----------------------------------------------------------------- 5. 截图 run B
hdr "[4] 截图（--screenshot）"
rm -f "$SHOT"
if run_edge B "$RAW_B" "" "--screenshot=$SHOT_W" "$INDEX_URL"; then
  ok "Edge 正常退出（run B: screenshot）"
else
  bad "Edge 退出码非 0（run B）"
fi
if [ -s "$SHOT" ]; then
  ok "截图生成：$SHOT（$(wc -c <"$SHOT" | tr -d ' ') 字节）"
  if [ -n "$NODE_BIN" ]; then
    cat > "$PNG_SRC" <<'PNGJS'
const fs = require('fs'), zlib = require('zlib');
const p = process.env.SHOT_PATH;
const b = fs.readFileSync(p);
if (b.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') { console.log('PNG-INVALID 不是合法 PNG'); process.exit(0); }
let w = 0, h = 0, bd = 0, ct = 0, il = 0, off = 8;
const idat = [];
while (off + 8 <= b.length) {
  const len = b.readUInt32BE(off);
  const type = b.subarray(off + 4, off + 8).toString('latin1');
  const data = b.subarray(off + 8, off + 8 + len);
  if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); bd = data[8]; ct = data[9]; il = data[12]; }
  else if (type === 'IDAT') idat.push(data);
  off += 12 + len;
  if (type === 'IEND') break;
}
console.log(`PNG-SIZE ${w}x${h} bitDepth=${bd} colorType=${ct} interlace=${il}`);
if (bd !== 8 || il !== 0 || ![0, 2, 4, 6].includes(ct)) { console.log('PNG-DECODE-SKIP 不支持的格式'); process.exit(0); }
const bpp = ct === 6 ? 4 : ct === 2 ? 3 : ct === 4 ? 2 : 1;
let raw;
try { raw = zlib.inflateSync(Buffer.concat(idat)); } catch (e) { console.log('PNG-DECODE-SKIP inflate 失败'); process.exit(0); }
const stride = w * bpp, prev = Buffer.alloc(stride), cur = Buffer.alloc(stride);
const counts = new Map(); let samples = 0, pos = 0;
for (let y = 0; y < h; y++) {
  const f = raw[pos++];
  const line = raw.subarray(pos, pos + stride); pos += stride;
  for (let x = 0; x < stride; x++) {
    const a = x >= bpp ? cur[x - bpp] : 0, up = prev[x], c = x >= bpp ? prev[x - bpp] : 0, v = line[x];
    let o;
    if (f === 0) o = v; else if (f === 1) o = v + a; else if (f === 2) o = v + up;
    else if (f === 3) o = v + ((a + up) >> 1);
    else { const pa = Math.abs(up - c), pb = Math.abs(a - c), pc = Math.abs(a + up - 2 * c);
           o = v + (pa <= pb && pa <= pc ? a : pb <= pc ? up : c); }
    cur[x] = o & 255;
  }
  cur.copy(prev);
  if (y % 4 === 0) {
    for (let x = 0; x + bpp <= stride; x += bpp * 5) {
      const key = ct === 0 ? cur[x] : (cur[x] << 16) | (cur[x + 1] << 8) | cur[x + 2];
      counts.set(key, (counts.get(key) || 0) + 1); samples++;
    }
  }
}
const top = Math.max(...counts.values()) / samples;
console.log(`PNG-PIXELS distinctSampled=${counts.size} topColorRatio=${top.toFixed(4)}`);
console.log(top > 0.999 && counts.size <= 2 ? 'PNG-VERDICT BLANK' : 'PNG-VERDICT RENDERED');
PNGJS
    SHOT_PATH="$SHOT_W" node "$PNG_SRC" > "$PNG_INFO" 2>/dev/null || true
    sed 's/^/        /' "$PNG_INFO" | tee -a "$LOG" >/dev/null
    PSIZE=$(sed -n 's/^PNG-SIZE //p' "$PNG_INFO" | head -1)
    if [ "$PSIZE" = "${WIN_W}x${WIN_H} bitDepth=8 colorType=6 interlace=0" ] || [ "${PSIZE%%x*}" = "$WIN_W" ]; then
      ok "截图尺寸符合 --window-size=${WIN_W}x${WIN_H}（$PSIZE）"
    elif [ -n "$PSIZE" ]; then warn "截图尺寸异常：$PSIZE"
    else warn "无法解析 PNG 头"; fi
    case "$(grep -o 'PNG-VERDICT [A-Z]*' "$PNG_INFO" | head -1)" in
      "PNG-VERDICT RENDERED") ok "截图不是纯色空页（有实际渲染内容）" ;;
      "PNG-VERDICT BLANK")    bad "截图是纯色空页：页面没渲染出内容" ;;
      *) skip "截图像素校验不可用（格式不支持）" ;;
    esac
  else
    skip "无 node，跳过截图尺寸/空白校验"
  fi
else
  bad "截图未生成"
fi

# ----------------------------------------------------------------- 6. 探针注入（无桥 / mock 桥）
# 目的：① 精确统计 console.error/warn 与未捕获异常（run A 的日志分不出级别）
#       ② 确认「window.AndroidBridge 不存在时 UI 仍能渲染」
#       ③ 确认 file:// 下 localStorage 是否可用（对应任务第 2 条）
build_probe() { # env: PROBE_MODE → 输出到 $PROBE_HTML 或 $MOCK_HTML 之一
  node "$PROBE_SRC"
}

if [ -n "$NODE_BIN" ]; then
  cat > "$PROBE_SRC" <<'PROBEJS'
const fs = require('fs');
const src = process.env.INDEX_PATH;
const out = process.env.PROBE_OUT;
const wwwUrl = process.env.WWW_URL;
const mode = process.env.PROBE_MODE || 'nobridge';
let html = fs.readFileSync(src, 'utf8');

const early = [
  '<base href="' + wwwUrl + '">',
  '<script>(function(){',
  'var MODE=' + JSON.stringify(mode) + ';',
  'var P=window.__SELFTEST__={mode:MODE,errs:[],warns:[],logs:[],uncaught:[],ls:null,ready:null,mods:{},boot:null,msgCount:0,bridgeCalls:[],theme:null,welcome:null,drawerItems:-1};',
  'function s(a){try{return String(a&&a.message||a)}catch(e){return "?"}}',
  '/* ① 包住 console，拿到精确级别计数（必须早于任何 app 脚本） */',
  '["log","info","warn","error","debug"].forEach(function(k){var orig=console[k];console[k]=function(){var t=[].slice.call(arguments).map(s).join(" ");if(k==="error")P.errs.push(t);else if(k==="warn")P.warns.push(t);else P.logs.push(k+": "+t);try{orig.apply(console,arguments)}catch(e){}};});',
  '/* ② 未捕获异常 / 未处理 rejection */',
  'window.addEventListener("error",function(e){P.uncaught.push("error: "+(e.message||"")+" @"+(e.filename||"")+":"+(e.lineno||0))});',
  'window.addEventListener("unhandledrejection",function(e){P.uncaught.push("unhandledrejection: "+s(e.reason))});',
  '/* ③ file:// 下 localStorage 是否可用 */',
  'try{localStorage.setItem("__st","1");P.ls={ok:localStorage.getItem("__st")==="1"};localStorage.removeItem("__st");}catch(e){P.ls={ok:false,err:s(e)}};',
  '/* ④ mock 桥：只在 MODE=mock 时注入，按 docs/BRIDGE.md 的契约返回 JSON 字符串 */',
  'if(MODE==="mock"){var STATE={};var rec=function(n){P.bridgeCalls.push(n)};',
  'window.AndroidBridge={',
  'settings:function(){rec("settings");return JSON.stringify({hasKey:true,keyMasked:"sk-…test",baseUrl:"https://api.deepseek.com",model:"deepseek-chat",temperature:1.0,systemPrompt:"",stream:true,theme:"dark",mode:"api",reasoningExpanded:true,fontScale:1.0})},',
  'saveSettings:function(j){rec("saveSettings");return \'{"ok":true}\'},',
  'testConnection:function(a,b){rec("testConnection");return \'{"ok":true}\'},',
  'sendChat:function(j){rec("sendChat");return \'{"ok":true}\'},',
  'abortChat:function(a){rec("abortChat");return \'{"ok":true}\'},',
  'storeGet:function(k){rec("storeGet");return JSON.stringify({value:Object.prototype.hasOwnProperty.call(STATE,k)?STATE[k]:null})},',
  'storePut:function(k,v){rec("storePut");STATE[k]=v;return JSON.stringify({ok:true,bytes:String(v).length})},',
  'copyText:function(t){rec("copyText");return \'{"ok":true}\'},',
  'shareText:function(t){rec("shareText");return \'{"ok":true}\'},',
  'openExternal:function(u){rec("openExternal");return \'{"ok":true}\'},',
  'setMode:function(m){rec("setMode");return \'{"ok":true}\'},',
  'getMode:function(){rec("getMode");return \'{"mode":"api"}\'},',
  'reloadWeb:function(){rec("reloadWeb");return \'{"ok":true}\'},',
  'clearWebCache:function(){rec("clearWebCache");return \'{"ok":true}\'},',
  'setSystemBars:function(j){rec("setSystemBars");return \'{"ok":true}\'},',
  'toast:function(m){rec("toast");return \'{"ok":true}\'},',
  'vibrate:function(ms){rec("vibrate");return \'{"ok":true}\'},',
  'deviceInfo:function(){rec("deviceInfo");return JSON.stringify({sdk:34,model:"Selftest",brand:"mock",appVersion:"1.0.0"})},',
  'keepScreenOn:function(b){rec("keepScreenOn");return \'{"ok":true}\'},',
  'exitApp:function(){rec("exitApp");return null}',
  '};}',
  '/* ⑤ 收尾：把结果写进 DOM，dump-dom 就能读到 */',
  'function finish(){',
  'P.ready=window.__DS_READY__===true;',
  '["cfg","util","bus","dom","bridge","md","store","ui","chat","settings"].forEach(function(n){P.mods[n]=!!(window.DS&&window.DS[n])});',
  'var b=document.getElementById("boot");',
  'if(b)P.boot={cls:b.className,text:(b.textContent||"").slice(0,60),hidden:b.hasAttribute("hidden")};',
  'var m=document.getElementById("msgs");if(m)P.msgCount=m.childElementCount;',
  'var w=document.getElementById("welcome");if(w)P.welcome=!w.hasAttribute("hidden");',
  'P.drawerItems=document.querySelectorAll("#drawerList .conv-item").length;',
  'P.theme=document.documentElement.getAttribute("data-theme");',
  'P.bridgeAvailable=!!(window.DS&&DS.bridge&&DS.bridge.available&&DS.bridge.available());',
  'var pre=document.createElement("pre");pre.id="__PROBE_REPORT__";',
  'pre.textContent="PROBE-REPORT "+JSON.stringify(P);',
  '(document.body||document.documentElement).appendChild(pre);',
  '}',
  'if(document.readyState==="complete")setTimeout(finish,1500);',
  'else window.addEventListener("load",function(){setTimeout(finish,1500)});',
  '})();<' + '/script>'
].join('\n');

// base/探针必须插在 <head> 打开之后、任何相对 URL 与 app 脚本之前
html = html.replace(/<head([^>]*)>/i, function (m) { return m + '\n' + early + '\n'; });
fs.writeFileSync(out, html);
PROBEJS

  cat > "$REP_SRC" <<'REPJS'
const fs = require('fs');
const html = fs.readFileSync(process.env.DOM_PATH, 'utf8');
const m = html.match(/PROBE-REPORT (\{[\s\S]*?\})<\/pre>/);
if (!m) { console.log('report=ABSENT'); process.exit(0); }
let r;
try { r = JSON.parse(m[1]); } catch (e) { console.log('report=UNPARSABLE'); process.exit(0); }
console.log('report=OK');
console.log('mode=' + r.mode);
console.log('ready=' + r.ready);
console.log('bridgeAvailable=' + r.bridgeAvailable);
console.log('errCount=' + r.errs.length);
console.log('warnCount=' + r.warns.length);
console.log('uncaughtCount=' + r.uncaught.length);
console.log('lsOk=' + (r.ls && r.ls.ok));
console.log('lsErr=' + ((r.ls && r.ls.err) || ''));
console.log('msgCount=' + r.msgCount);
console.log('welcomeVisible=' + r.welcome);
console.log('drawerItems=' + r.drawerItems);
console.log('theme=' + r.theme);
console.log('bootHidden=' + (r.boot ? r.boot.hidden : '?'));
console.log('bootCls=' + (r.boot ? r.boot.cls : '?'));
console.log('bootText=' + (r.boot ? r.boot.text : '?'));
const mods = Object.keys(r.mods || {}).filter(k => r.mods[k]);
const miss = Object.keys(r.mods || {}).filter(k => !r.mods[k]);
console.log('modsPresent=' + mods.join(','));
console.log('modsMissing=' + miss.join(','));
if (r.errs.length) console.log('errs=' + JSON.stringify(r.errs.slice(0, 8)));
if (r.warns.length) console.log('warns=' + JSON.stringify(r.warns.slice(0, 8)));
if (r.uncaught.length) console.log('uncaught=' + JSON.stringify(r.uncaught.slice(0, 8)));
console.log('bridgeCalls=' + Array.from(new Set(r.bridgeCalls || [])).join(','));
REPJS

  # ---- run C：无桥
  hdr "[5] 探针轮 run C（页面里没有 window.AndroidBridge —— 必须仍能渲染）"
  INDEX_PATH="$INDEX_W" PROBE_OUT="$PROBE_HTML_W" WWW_URL="$WWW_URL" PROBE_MODE=nobridge node "$PROBE_SRC" \
    && ok "已生成探针页面 $PROBE_HTML" || bad "探针页面生成失败"
  PROBE_URL="file:///$OUT_W/selftest.probe.html"
  if run_edge C "$RAW_C" "$DOM_C" --dump-dom "$PROBE_URL"; then ok "Edge 正常退出（run C）"; else bad "Edge 退出码非 0（run C）"; fi
  DOM_PATH="$DOM_C_W" node "$REP_SRC" > "$REP_C" 2>/dev/null || true
  sed 's/^/        /' "$REP_C" | tee -a "$LOG" >/dev/null

  if [ "$(kv "$REP_C" report)" != "OK" ]; then
    bad "run C 探针报告缺失（页面可能在脚本早期就崩了，看 build/selftest.probe.dom.html）"
  else
    [ "$(kv "$REP_C" uncaughtCount)" = "0" ] && ok "[C] 无未捕获异常" || bad "[C] 未捕获异常 $(kv "$REP_C" uncaughtCount) 条：$(kv "$REP_C" uncaught)"
    [ "$(kv "$REP_C" errCount)" = "0" ] && ok "[C] console.error 0 条" || bad "[C] console.error $(kv "$REP_C" errCount) 条：$(kv "$REP_C" errs)"
    [ "$(kv "$REP_C" warnCount)" = "0" ] && ok "[C] console.warn 0 条" || warn "[C] console.warn $(kv "$REP_C" warnCount) 条：$(kv "$REP_C" warns)"
    [ "$(kv "$REP_C" bridgeAvailable)" = "false" ] && ok "[C] 确认无原生桥（bridge.available()=false），符合桌面预览场景" || warn "[C] 意外检测到原生桥"
    [ "$(kv "$REP_C" ready)" = "true" ] && ok "[C] window.__DS_READY__ = true（app 初始化完成）" || bad "[C] __DS_READY__ 未置位：app 没初始化完"
    if [ -z "$(kv "$REP_C" modsMissing)" ]; then ok "[C] DS 模块齐备（cfg/util/bus/dom/bridge/md/store/ui/chat/settings）"
    else bad "[C] DS 模块缺失：$(kv "$REP_C" modsMissing)"; fi
    if [ "$(kv "$REP_C" bootHidden)" = "true" ]; then ok "[C] 启动遮罩已隐藏"
    else bad "[C] 启动遮罩仍可见（cls=$(kv "$REP_C" bootCls) text=$(kv "$REP_C" bootText)）"; fi
    [ "$(kv "$REP_C" welcomeVisible)" = "true" ] && ok "[C] 欢迎页可见（UI 已渲染）" || warn "[C] 欢迎页不可见（可能有历史会话或渲染未完成）"
    # localStorage（任务第 2 条）
    if [ "$(kv "$REP_C" lsOk)" = "true" ]; then ok "[C] file:// 下 localStorage 可用"
    else warn "[C] file:// 下 localStorage 不可用（$(kv "$REP_C" lsErr)）—— 见 docs/SELFTEST-RESULT.md 的结论段"; fi
  fi

  # ---- run D：mock 桥
  hdr "[6] 探针轮 run D（注入 mock 原生桥，按 BRIDGE.md 契约返回 JSON）"
  INDEX_PATH="$INDEX_W" PROBE_OUT="$MOCK_HTML_W" WWW_URL="$WWW_URL" PROBE_MODE=mock node "$PROBE_SRC" \
    && ok "已生成 mock 桥页面 $MOCK_HTML" || bad "mock 桥页面生成失败"
  MOCK_URL="file:///$OUT_W/selftest.mock.html"
  if run_edge D "$RAW_D" "$DOM_D" --dump-dom "$MOCK_URL"; then ok "Edge 正常退出（run D）"; else bad "Edge 退出码非 0（run D）"; fi
  DOM_PATH="$DOM_D_W" node "$REP_SRC" > "$REP_D" 2>/dev/null || true
  sed 's/^/        /' "$REP_D" | tee -a "$LOG" >/dev/null
  if [ "$(kv "$REP_D" report)" != "OK" ]; then
    bad "run D 探针报告缺失"
  else
    [ "$(kv "$REP_D" bridgeAvailable)" = "true" ] && ok "[D] DS.bridge 识别到原生桥" || warn "[D] DS.bridge 未识别到桥（注入时机或方式有问题）"
    [ "$(kv "$REP_D" errCount)" = "0" ] && ok "[D] console.error 0 条" || bad "[D] console.error $(kv "$REP_D" errCount) 条：$(kv "$REP_D" errs)"
    [ "$(kv "$REP_D" uncaughtCount)" = "0" ] && ok "[D] 无未捕获异常" || bad "[D] 未捕获异常 $(kv "$REP_D" uncaughtCount) 条：$(kv "$REP_D" uncaught)"
    [ "$(kv "$REP_D" ready)" = "true" ] && ok "[D] __DS_READY__ = true" || bad "[D] __DS_READY__ 未置位"
    CALLS=$(kv "$REP_D" bridgeCalls)
    if [ -n "$CALLS" ]; then ok "[D] 实际调用到的桥方法：$CALLS"; else warn "[D] 初始化期间没有调用任何桥方法（settings() 应至少被调一次）"; fi
    case "$CALLS" in *settings*) ok "[D] settings() 被调用（设置读取链路通）" ;; *) bad "[D] settings() 未被调用：设置读取链路不通" ;; esac
  fi
else
  skip "无 node：跳过探针轮（run C/D）"
fi

# ----------------------------------------------------------------- 7. 汇总
hdr "[7] 汇总"
# build/ 会被 APK 打包清空，把证据镜像到 tools/out/ 免得丢
mkdir -p "$MIRROR"
for f in selftest.png selftest.log selftest.dom.html selftest.probe.dom.html selftest.mock.dom.html \
         selftest.edge-a.log selftest.edge-b.log selftest.edge-c.log selftest.edge-d.log; do
  [ -f "$OUT/$f" ] && cp -f "$OUT/$f" "$MIRROR/$f"
done
[ -f "$PNG_INFO" ] && cp -f "$PNG_INFO" "$MIRROR/png-info.txt"
log "PASS=$PASS  FAIL=$FAIL  WARN=$WARN  SKIP=$SKIP"
log "截图      : $SHOT"
log "镜像副本  : $MIRROR/（build/ 会被打包脚本清空，留存证据看这里）"
log "主日志    : $LOG"
log "Edge 原始 : $RAW_A / $RAW_B / ${RAW_C:-} ${RAW_D:-}"
if [ "$FAIL" -gt 0 ]; then
  log ""
  log "失败项："
  for i in "${FAILED_ITEMS[@]}"; do log "  - $i"; done
  printf '\n结果: FAIL（%d 项）\n' "$FAIL"
  exit 1
fi
printf '\n结果: PASS（WARN=%d SKIP=%d）\n' "$WARN" "$SKIP"
exit 0
