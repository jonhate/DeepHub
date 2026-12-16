# Web UI 自测结果（不依赖 Android 设备）

> 用本机 Edge headless 真跑 `app/src/main/assets/www/index.html`，抓 console/未捕获异常并截图；
> 外加一个纯静态检查器 `tools/dom-smoke.mjs`。**`assets/www/**` 一个字节都没有改动**，
> 探针/降级实验全部在副本上做。

- 运行时间：2026-11-24 16:48 (+0800)
- 环境：Windows 11 / MSYS bash、Microsoft Edge 158.0.4370.33、Node v24.18.0
- 被检页面 SHA-256：`af9dfbdab6d9f69b818b700ddd023aae02575313cd426e141e16284fe06c0750`
  （`index.html`；本轮 assets 快照：core.js `f03a4d77…`、bridge.js `a08490f9…`、markdown.js `65db517f…`、
  store.js `7e13ef5a…`、ui.js `3c295194…`、chat.js `ce1dccd0…`、settings.js `53e6dfa7…`、app.js `794476ed…`、styles.css `d5911cd3…`）

## 结论速览

| 问题 | 结论 |
|---|---|
| Edge headless 可用？ | **可用**。`--headless=new --dump-dom / --screenshot / --enable-logging=stderr --v=1` 全部 exit=0，单轮 1.2–1.9s |
| 页面渲染成功？ | **成功**。`#boot` 已 `hidden`，欢迎页可见，10 个 DS 模块齐备，截图非纯色 |
| 抓到 JS 错误？ | **0 条**。`console.error` 0、`console.warn` 0、未捕获异常 0（真实 index.html 与探针版一致） |
| `window.AndroidBridge` 缺失时能渲染？ | **能**。`bridge.available()=false`、`__DS_READY__=true`、欢迎页可见、零报错 |
| file:// 下 localStorage 受限？ | **不受限**（本机 Edge 实测可读写）；且 **store.js 根本不碰 localStorage**，故对真实 WebView 无影响 |
| dom-smoke | **PASS=25 FAIL=0 WARN=1**（WARN 是 3 个纯 CSS 锚点 id 未被 JS 引用） |

## 怎么跑

```bash
cd /c/Users/26357/Desktop/bridage/deepseek-mobile

# 1) 运行时自测：4 轮 Edge（真实页 / 截图 / 无桥探针 / mock 桥探针）
bash tools/selftest.sh

# 产物默认写 build/（= APK 打包输出目录，跑一次打包就会被清空），
# 脚本结束时自动镜像到 tools/out/。也可直接改输出目录：
SELFTEST_OUT="$PWD/tools/out/run" bash tools/selftest.sh

# 2) 静态检查：资源存在性 / DOM id 双向引用 / 桥方法名 vs BRIDGE.md / 分层
node tools/dom-smoke.mjs --verbose
```

## 一、`tools/selftest.sh` 真实输出（`SELFTEST_OUT=tools/out/run`，PASS=32 FAIL=0）

```
[0] 环境
--------------------------------------------------------------------
时间      : 2026-11-24 16:48:13 +0800
工程根    : /c/Users/26357/Desktop/bridage/deepseek-mobile
页面      : /c/Users/26357/Desktop/bridage/deepseek-mobile/app/src/main/assets/www/index.html
PASS  Edge 可执行 : /c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe
Edge 版本   : Microsoft Edge 158.0.4370.33 
PASS  Node        : v24.18.0

[1] 被检文件快照（assets/www 可能正被另一 agent 改动）
--------------------------------------------------------------------
        794476ed91defd012e6f04c52ddc6181a17ae7ded3606d2520274e62dc0a72c6  ./app.js
        af9dfbdab6d9f69b818b700ddd023aae02575313cd426e141e16284fe06c0750  ./index.html
        a08490f905f0a09da2ff917dcd314f13d00311441908011f660e1cf411a3521e  ./js/bridge.js
        ce1dccd017eb11f15108e02aeb8de231e37d0f3271f81523b29a9d97d78e3d7b  ./js/chat.js
        f03a4d7726e22109b19db23c11b593861b1d7a0bc591e3479c2b5f967e558c83  ./js/core.js
        65db517f5017e58f0e18f31a51adb57b41633331c812d8aa4215b066ccd922ef  ./js/markdown.js
        53e6dfa7a5ca8a4d9c67b03cee04bcaa92ee0c6965648e7b678b10aed17bd8f1  ./js/settings.js
        7e13ef5a1519331b96a0ed0e5d82e7e9c0f3331e5679f54ce4541aba4ef2366f  ./js/store.js
        3c29519411df5e58204bbf1a66ac196b8fbd55c773c69654839e17dd7ffcc596  ./js/ui.js
        d5911cd366d666e52cd97594c4f7e2875368fb68191e586398533d13c470c4b0  ./styles.css
PASS  已记录 www/ 下 html/js/css 的 sha256

[2] index.html 引用的本地资源是否存在
--------------------------------------------------------------------
PASS  所有被引用的本地 js/css/资源都存在且非空

[3] Edge headless 加载真实 index.html（--dump-dom + --enable-logging）
--------------------------------------------------------------------
        [A] exit=0 用时=1230ms profile=C:/Users/26357/AppData/Local/Temp/edgeprof-A-90t9hf
PASS  Edge 正常退出（run A: dump-dom）
PASS  dump-dom 有输出（15446 字节）
        页面 console 行数: 0
PASS  无未捕获异常（Uncaught / Unhandled）
PASS  主要 DOM 节点齐备（14 个关键 id）
        boot 节点: <div class="boot hide" id="boot" data-testid="boot" hidden="">正在启动…
PASS  启动遮罩已隐藏（app 初始化完成）

[4] 截图（--screenshot）
--------------------------------------------------------------------
        [B] exit=0 用时=1299ms profile=C:/Users/26357/AppData/Local/Temp/edgeprof-B-kd827t
PASS  Edge 正常退出（run B: screenshot）
PASS  截图生成：/c/Users/26357/Desktop/bridage/deepseek-mobile/tools/out/run/selftest.png（37623 字节）
PASS  截图尺寸符合 --window-size=412x915（412x915 bitDepth=8 colorType=2 interlace=0）
PASS  截图不是纯色空页（有实际渲染内容）

[5] 探针轮 run C（页面里没有 window.AndroidBridge —— 必须仍能渲染）
--------------------------------------------------------------------
PASS  已生成探针页面 /c/Users/26357/Desktop/bridage/deepseek-mobile/tools/out/run/selftest.probe.html
        [C] exit=0 用时=1380ms profile=C:/Users/26357/AppData/Local/Temp/edgeprof-C-1r46l6
PASS  Edge 正常退出（run C）
PASS  [C] 无未捕获异常
PASS  [C] console.error 0 条
PASS  [C] console.warn 0 条
PASS  [C] 确认无原生桥（bridge.available()=false），符合桌面预览场景
PASS  [C] window.__DS_READY__ = true（app 初始化完成）
PASS  [C] DS 模块齐备（cfg/util/bus/dom/bridge/md/store/ui/chat/settings）
PASS  [C] 启动遮罩已隐藏
PASS  [C] 欢迎页可见（UI 已渲染）
PASS  [C] file:// 下 localStorage 可用

[6] 探针轮 run D（注入 mock 原生桥，按 BRIDGE.md 契约返回 JSON）
--------------------------------------------------------------------
PASS  已生成 mock 桥页面 /c/Users/26357/Desktop/bridage/deepseek-mobile/tools/out/run/selftest.mock.html
        [D] exit=0 用时=1184ms profile=C:/Users/26357/AppData/Local/Temp/edgeprof-D-69qwr2
PASS  Edge 正常退出（run D）
PASS  [D] DS.bridge 识别到原生桥
PASS  [D] console.error 0 条
PASS  [D] 无未捕获异常
PASS  [D] __DS_READY__ = true
PASS  [D] 实际调用到的桥方法：settings,setSystemBars,storeGet,getMode,deviceInfo
PASS  [D] settings() 被调用（设置读取链路通）

[7] 汇总
--------------------------------------------------------------------
PASS=32  FAIL=0  WARN=0  SKIP=0
结果: PASS（WARN=0 SKIP=0）
```

### 截图证据

| 项 | 值 |
|---|---|
| 路径（原始） | `build/selftest.png`（37623 字节）——`build/` 是 APK 打包输出目录，可能被打包脚本清掉 |
| 路径（留存副本） | `tools/out/run/selftest.png`、`tools/out/selftest.png` |
| 尺寸/格式 | 412 × 915，bitDepth=8，colorType=2（RGB），non-interlaced |
| 像素判定 | `RENDERED`：1686 种颜色，非纯色 |
| 主色分布 | `#1a1a1a` 69.3%（深色背景）、`#212327` 22.9%（气泡/输入区）、`#292b2f` 0.9%、`#35363a` 0.7%、`#ececf1` 0.6%（正文文字色）、`#878c99` 0.4%（次要文字） |
| 说明 | 深色主题 + 文字色占比说明页面上确有"文字/气泡"被绘制，不是空壳背景 |

### 日志摘要（`tools/out/run/selftest.edge-a.log`，全文仅 2 行）

```
[20460:42728:1124/164621.577:ERROR:chrome\browser\importer\edge_china_browsers\edge_qqbrowser_importer_utils_win.cc:165] QQBrowser user data path not found.
[20460:40336:1124/164621.723:INFO:CONSOLE:6821] "[ProtocolLaunch] handler constructed; wiring port events.", source: chrome-extension://ndcpkimcihhghdcddlkfmmjccdmcmof/background.rollup.js (6821)
```

- 第 1 行是 Edge 自带的 QQBrowser 导入器（与本项目无关）；第 2 行来自 Edge **内置扩展**，不是页面脚本。
- **页面自身的 console 行数 = 0**，没有任何 `Uncaught` / `Unhandled`。
- 关键局限（写进工具里了）：Edge headless **对子资源 404 完全静默**——缺脚本/缺 CSS 不会打日志，
  所以"资源缺失"必须靠 `tools/dom-smoke.mjs` 静态查，不能靠日志。

## 二、`tools/dom-smoke.mjs` 真实输出（PASS=25 FAIL=0 WARN=1）

```
[1. index.html 引用的本地资源]
  PASS  script vendor/marked.min.js  (39.0 KB)
  PASS  script vendor/purify.min.js  (30.1 KB)
  PASS  script vendor/highlight.min.js  (126.2 KB)
  PASS  script js/core.js  (11.0 KB)
  PASS  script js/bridge.js  (6.2 KB)
  PASS  script js/markdown.js  (14.6 KB)
  PASS  script js/store.js  (10.7 KB)
  PASS  script js/ui.js  (15.0 KB)
  PASS  script js/chat.js  (9.4 KB)
  PASS  script js/settings.js  (13.7 KB)
  PASS  script app.js  (17.8 KB)
  PASS  css    vendor/hljs-dark.css  (3.8 KB)
  PASS  css    vendor/hljs-light.css  (3.3 KB)
  PASS  css    styles.css  (31.7 KB)
        共 14 个本地引用，全部就绪；其中应用脚本 8 个

[2. HTML 中的 id]
  PASS  HTML 里 55 个 id 无重复

[3. JS 里引用的 id 是否都在 HTML 中存在]
  PASS  JS 引用 52 个 id，全部存在于 HTML

[4. HTML 的每个 id 是否在 JS 中被引用]
  WARN  有 3 个 id 未被任何 JS 引用（若仅用于 CSS/语义可忽略）：#topbar@55, #composer@113, #settingsBody@188

[5. 脚本加载顺序与原生入口]
  PASS  首个应用脚本是 js/core.js（其余模块在 IIFE 里直接读 DS.util）
        加载顺序：js/core.js → js/bridge.js → js/markdown.js → js/store.js → js/ui.js → js/chat.js → js/settings.js → app.js
  PASS  window.__nativeEvent 在第一个外链脚本之前就地定义（符合 §2）

[6. JS 调用的桥方法名 vs docs/BRIDGE.md]
  PASS  从 BRIDGE.md 解析出 20 个桥方法：settings, saveSettings, testConnection, sendChat, abortChat, storeGet, storePut, copyText, shareText, openExternal, setMode, getMode, reloadWeb, clearWebCache, setSystemBars, toast, vibrate, deviceInfo, exitApp, keepScreenOn
  PASS  20 处桥调用，方法名全部在 BRIDGE.md 清单内（去重后 20 个）
        调用统计：settings×1, saveSettings×1, testConnection×1, sendChat×1, abortChat×1, storeGet×1, storePut×1, copyText×1, shareText×1, openExternal×1, setMode×1, getMode×1, reloadWeb×1, clearWebCache×1, setSystemBars×1, toast×1, vibrate×1, deviceInfo×1, keepScreenOn×1, exitApp×1
  PASS  BRIDGE.md 的方法全部有 JS 调用点

[7. 分层检查（raw bridge 只能出现在 js/bridge.js）]
  PASS  除 js/bridge.js 外无人直接访问 window.AndroidBridge

[8. DS.<namespace> 跨模块引用]
  PASS  DS 命名空间齐备：app, bridge, bus, cfg, chat, confirm, dom, escLayer, md, modal, promptText, settings, store, toast, ui, util, version
  PASS  所有 DS.<ns>.<member> 引用的成员都能在定义文件里找到

[9. data-testid 清单（给自动化用）]
        HTML 中 42 处 data-testid，去重 39 个：
        app, btn-drawer, conv-title, btn-new, btn-settings, stream, welcome, suggest-card, msgs, composer, input, btn-model, char-count, btn-send, drawer-mask, drawer, btn-new-chat, drawer-list, btn-web-mode, btn-settings-drawer, model-menu, settings-sheet, set-api-key, btn-eye, btn-test-conn, conn-status, models-box, set-base-url, set-model, set-temp, set-system, set-stream, theme-seg, btn-open-web, btn-clear-all, web-mode, btn-back-local, toast-root, boot
        JS 动态生成的 data-testid：modal-, codeblock, code-copy, conv-item, conv-open, conv-more, think-block, think-head, msg-error, msg-retry, msg-tools, msg-user, msg-assistant, msg-body

==========================================================================
汇总：PASS=25  FAIL=0  WARN=1  SKIP=0

结果: PASS
```

> 唯一 WARN 已核实为**非缺陷**：`#topbar`、`#composer` 是布局锚点（只有 CSS 用），
> `#settingsBody` 是设置面板的静态内容容器（面板 HTML 全部写死在 `index.html`，`js/settings.js` 只按 id 接线，
> 所以不需要写它）。详见 `docs/WEBUI-BUGS.md` 的 P2-2。

## 三、任务第 2 条：file:// 的 localStorage 限制是否影响真实 WebView

**结论：没有影响，可以不管。**

1. 实测：`file://` 下 `localStorage.setItem/getItem/removeItem` 全部成功（run C 探针 `lsOk=true`），
   本机 Edge 158 的 headless 并未对 file:// 施加 `SecurityError`。
2. 更关键的是**代码根本不依赖它**：`grep -rn "localStorage\|sessionStorage" js/*.js app.js` → 0 命中。
   持久化统一走 `DS.bridge.storeGet/storePut('conversations')`（`js/store.js:104/120`，key 由
   `js/core.js:15 STORE_KEY='conversations'` 给出，符合 BRIDGE.md 的 `[A-Za-z0-9_.-]{1,64}` 约束）。
3. 因此即使某个 WebView 版本禁用了 file:// 的 localStorage，界面也不会崩、会话也能存
   （Android 侧 `storeGet/storePut` 是 SharedPreferences/文件，与 WebView 存储策略无关）。
4. 唯一差异：WebView 里 `file://` 的 `fetch`/XHR 同源限制更严，但本页不发任何前端请求（全部经原生桥），不受影响。

## 四、额外做的 3 个降级实验（都在副本上，未改 assets）

| 实验 | 做法 | 结果 |
|---|---|---|
| 无 vendor 库 | 探针副本里删掉 3 个 `vendor/*.min.js` 的 `<script>` | **仍正常**：`ready=true`、`#boot.hidden=true`、欢迎页可见、`console.error 0 / warn 0`、DS 10 个模块齐备。说明 marked/purify/highlight 缺失时有降级（`index.html` 注释也写明"缺失时 app.js 会自动降级"） |
| 半残桥（版本错配） | 只实现 `settings` + `deviceInfo` 的 `window.AndroidBridge`，其余 18 个方法全缺 | **仍正常**：`#boot.hidden=true`、零 console 行、零未捕获异常。说明 `bridge.js` 的 `call()` 对缺方法做了保护，APK 与 assets 版本错配不会白屏 |
| 完全无桥 | run C（正常路径） | 正常渲染，见上 |

原始证据：`tools/out/run/selftest.novendor.dom.html`、`tools/out/run/selftest.partial.dom.html`、
`tools/out/run/selftest.edge-e.log`、`tools/out/run/selftest.edge-f.log`。

## 五、失败项

**无。** `selftest.sh`：PASS=32 / FAIL=0 / WARN=0；`dom-smoke.mjs`：PASS=25 / FAIL=0 / WARN=1（非缺陷）。

发现的问题都只是 P2 级别，汇总在 `docs/WEBUI-BUGS.md`。

## 六、复现注意事项（踩过的坑）

1. **路径**：MSYS 的 `/c/...` node 与 Edge 都不认（会解析成 `C:\c\...`）。脚本里所有传给 node/Edge 的路径
   都过 `cygpath -m`；`--screenshot=` 尤其必须给 Windows 路径，否则报
   `Failed to write file /c/...: 系统找不到指定的路径。(0x3)`。
2. **`build/` 会被清空**：它是 APK 打包输出目录，跑一次打包就把 `selftest.*` 清掉（本轮已实际发生过一次）。
   所以脚本结束会把产物镜像到 `tools/out/`，或用 `SELFTEST_OUT=` 换目录。
3. **临时 profile**：每轮都用唯一 `--user-data-dir`（`$TMP/edgeprof-<tag>-XXXX`），跑完删除，避免与真实
   Edge 配置互相污染。
4. **等定时器**：加 `--virtual-time-budget=4000`，否则 `--dump-dom` 可能在 load 后立刻抓、探针的 1.5s 还没跑完。
5. **看清"启动遮罩"**：判定要用 `hidden` 属性，不能只看 class 里有没有 `hide`（`class="boot hide" hidden` 是已完成态）。
6. **探针不要改 assets**：探针版是 `index.html` 的副本 + 注入 `<base href="file:///…/assets/www/">`，
   资源仍从原目录读，原文件不受影响。
