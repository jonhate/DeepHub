# DEMO-VERIFY — 官方前端 demo 本机实跑验证

> 目标：在没有手机的情况下，用本机 Edge 证明 `app/src/main/assets/demo`（deepseek-ai/chat-demo v0.1.3，CRA 打包产物）能真正跑起来、能对话。
> 环境：Windows 11 + MSYS bash；Edge `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`（Chromium 158.0.4370.33）；驱动 REA `capture_browser_scenario`。
> 结论先给：**首屏渲染 ✅、设置中的 API Key 可用 ✅、mock 聊天端到端打通 ✅（含 thinking 块）、无 JS 报错 ✅**。但**聊天协议不是 OpenAI 方言，是 Anthropic 方言**，且**服务地址硬编码、UI 里没有 Base URL 设置项**——这两点直接决定 APK 怎么接后端。

---

## 0. 两个站点（为什么有两个端口）

| 端口 | 内容 | 用途 |
|---|---|---|
| 18080 | `app/src/main/assets/demo` **原封不动** | 首屏渲染 / 设置项 DOM 取证（零改动，最干净） |
| 18082 | `build/preview-mock/` = demo 的逐字节副本，仅改 **1 处字面量** | 打通 mock 聊天（因为后端地址硬编码，无法用 UI 改） |

被打的那个补丁（`tools/make-preview-mock.py`，脚本断言"恰好命中 1 次"才动手）：

```
static/js/main.4fc5bb07.js
- "https://api.deepseek.com"
+ "http://127.0.0.1:18081"
sha256 c4c9fb2a…12855  ->  2ba31b21…8b3dbb
```

除这一处外与官方产物完全一致（同样 151 个 static 文件、同样的 index.html）。**这本身就是一个重要结论**：换后端只能改这个常量（见第 5 节）。

---

## 1. 首屏渲染：成功 ✅

- 站点：`python -m http.server 18080 --bind 127.0.0.1 --directory .../assets/demo`，`/`、`/index.html`、`/static/js/main.4fc5bb07.js` 均 200。
- 浏览器（空 localStorage，冷启动）3 秒后：`#root` 已挂载完整 UI，无白屏、无骨架卡死。
- **截图**：
  - `docs/img/demo-1.png`（1280×720，聊天首屏，干净态）
  - `docs/img/demo-0-initial.png`（首次进入时自动弹出的 Settings 对话框）
  - `docs/img/demo-2.png`（Data 页：API Key 已写入后的掩码态）
  - `docs/img/demo-3.png`（**mock 回复气泡 + thinking 块**，最终态）
- 首屏无障碍树实际文案（`ev_2ee92aa0…`，18080 原版）：
  - 文档标题 `API usage demo`（来自 index.html `<title>API 使用 demo</title>`）
  - 侧栏按钮：`Close sidebar`、`New chat`、`Settings`
  - 主区：`How can I help you?`、输入框 `Enter a message`、按钮 `DeepThink`/`Search`/`Voice input`/`Upload files`/`Send`（空输入时为 disabled）
- 首次进入**自动弹出 Settings**（没有 API Key 时的引导），Data 页文案 `Enter an API Key to get started`。
- 语言：源码 `<html lang="zh-CN">`，但本机 Edge（`Accept-Language: en-US`）下 UI **渲染为英文**，即 locale 由 `navigator.language` 决定；中文资源在包里但未自动启用。

**资源加载实况**（18082 一次冷启动，9 个请求，全部 2xx）：

```
GET /                                   document
GET /static/js/main.4fc5bb07.js         script
GET /static/css/main.27198ffe.css       stylesheet
GET /static/js/async/535.e10ba324.js    script     <- 首屏即加载分包
GET /static/js/async/3806.28abb895.js   script
GET /static/css/async/4959.1382f613.css stylesheet
GET /static/js/async/4959.deb41780.js   script
```

即：**首屏就会拉 async 分包**，不是纯单文件。

## 2. 设置项：存在，但"API 服务地址"这一项**不存在** ❌（前提被推翻）

任务里说的「把 API 服务地址 / API Base URL 改成 http://127.0.0.1:18081」——**这个构建里没有这个输入框**，任何地方都没有。Settings 对话框只有两个 tab：

**General**（全部内容，无第三项）：

| 控件（role） | 实际 DOM 文案 |
|---|---|
| radiogroup Theme | `Light` / `Dark` / `System`（默认 System） |
| button 语言 | `English` |
| button 朗读音色 | `Stella (female)` |
| button 地区 | `Select country or region` |

**Data**：

| 控件（role） | 实际 DOM 文案 |
|---|---|
| textbox | placeholder `Enter API Key` |
| 已填后显示 | `Enter an API Key to get started` + `********` + button `Edit API Key` |
| 导入 | `Upload`（导入历史对话） |
| 导出 | `Download`（导出全部对话，无会话时 disabled） |
| 清空 | `Delete`（删除全部对话） |

**但 API Key 这一项是真实可用、且真的会联网校验的**：

- 填入 `mock-key` + 回车 → 校验通过，转为 `********` 掩码态（`docs/img/demo-2.png`）。
- 校验动作 = `GET {base}/models`，头 `Authorization: Bearer <key>`（mock 日志 `get /models auth:true` 为证）。
- 之后必须点 `Close` 关闭对话框才回到聊天。
- Key 落盘位置：`localStorage["chat-demo:api-key"]`。

→ 所以「设置是否可改」的准确回答是：**Key / 主题 / 语言 / 音色 / 地区可改且生效；后端地址不可改（硬编码在 JS 里）**。

## 3. mock 聊天：端到端打通 ✅

流程（全部 step 状态 completed）：`settle 3s` → 填 Key → 回车 → `Close` → 输入 `你好` → 点 `Send` → 等 4s。

最终无障碍树（`ev_3d41ade6…`）里出现的真实内容：

```
text: New chat 你好                     <- 用户气泡
paragraph: 用户在打招呼，应当友好回应。    <- thinking（推理）块
paragraph: 你好！我是本地mock服务。有什么可以帮你的吗？   <- 助手回复气泡
button "Copy" / "Read aloud" / "Regenerate"
text: AI-generated, for reference only
```

即：**回复气泡渲染出来了、markdown 段落正常、thinking 块单独折叠显示、Copy/Regenerate 按钮就位**，截图见 `docs/img/demo-3.png`。

### mock 日志摘要（`docs/mock-request-log.jsonl`，来自本次会话）

```
16:54:22 preflight /models            acrh=authorization            origin=127.0.0.1:18082
16:54:22 get       /models            auth=true                     <- API Key 校验
16:54:23 preflight /anthropic/v1/messages acrh=content-type,x-api-key origin=127.0.0.1:18082
16:54:23 chat      /anthropic/v1/messages model=deepseek-flash stream=true messages=2
                   x-api-key=mock-key  accept=text/event-stream  last_user=你好
                   body keys=[messages, model, safety_check, stream, system, thinking, title, tools]
16:54:24 anthropic_stream_done model=deepseek-flash thinking=true deltas=21
```

**这是本任务最重要的取证结果**，说明三件事：

1. 前端聊天走 **`POST /anthropic/v1/messages`**（Anthropic Messages API 方言），**不是** `/chat/completions`。整个 471KB 的 main.js 里 `chat/completions` 出现 **0 次**（`tools/mock-deepseek.py` 里照样实现了 OpenAI 方言，纯为满足任务书要求，实测本前端不会调用）。
2. 请求头用 **`x-api-key`**（不是 `Authorization: Bearer`；`Bearer` 只用于 `GET /models` 校验）。响应必须 `Content-Type: text/event-stream`，否则客户端直接 `throw protocol` 错误。
3. 请求体除 `model`/`messages`/`stream` 外还带 **`thinking`、`tools`、`system`、`safety_check`、`title`**——即 DeepThink（推理）与工具调用、自动起标题都在同一条流里协商；`thinking` 在场时会渲染推理块（本 mock 按模型名含 `reasoner` 或 body 带 `thinking` 时吐 `thinking_delta`，本次由 `thinking` 字段触发）。

mock 实现的 SSE 事件序列（Anthropic 规范，每个 `data:` JSON 都必须带 `type`）：

```
message_start → content_block_start(thinking) → thinking_delta… → signature_delta
→ content_block_stop → content_block_start(text) → text_delta… → content_block_stop
→ message_delta{stop_reason:end_turn} → message_stop
```

复现命令：

```bash
python tools/mock-deepseek.py 18081                                   # mock（日志 tools/mock-deepseek.log）
python -m http.server 18080 --bind 127.0.0.1 --directory app/src/main/assets/demo   # 原版
python -m http.server 18082 --bind 127.0.0.1 --directory build/preview-mock          # 改地址的副本
```

### 一个坑（已修，值得记）

v1 的 mock 只回固定的 `Access-Control-Allow-Headers`，漏了 `x-api-key` → 浏览器**静默拦掉 POST**（服务端只看到 preflight，收不到请求），页面上只显示一句 `Network Error. Please check your network status.`。
**修法：preflight 里镜像回显 `Access-Control-Request-Headers`**。这条对真机壳同样成立——WebView 的 CORS 与 Chromium 一致。

## 4. JS 报错：干净 ✅

整场 7 个步骤只捕获到 2 条 console 记录，**没有一条是 JS 异常**：

| level | 内容 | 判定 |
|---|---|---|
| verbose | `[DOM] Password field is not contained in a form` | 开发期提示，无害（Key 输入框是 `<input type=password>` 没包 `<form>`） |
| error | `Failed to load resource: 404 … /favicon.ico` | 官方产物没带 favicon，无害 |

无未捕获异常、无 React 警告、无 chunk 加载失败、无 `Uncaught (in promise)`。

另外记录一条**非错误**现象：POST 在流结束后被客户端 `AbortController` 主动掐断，观测层记为 `net::ERR_ABORTED`（`request-9`）。这是正常收流行为（收到 `message_stop` 就 abort），不是失败。

## 5. 给 Android WebView 的风险提示

按严重度排：

1. **后端地址硬编码（P0）**：`let g="https://api.deepseek.com",v=`${g}/anthropic/v1`` 是模块级常量，全包**只出现一次**，**没有任何 localStorage/env/URL 参数可覆盖**，UI 也没有 Base URL 设置项。所以壳里想指向代理/自有网关，只有两条路：(a) 构建期改这一个字面量；(b) WebView 层做 URL 重写（`shouldInterceptRequest` 拦 `api.deepseek.com`），后者更可取但要处理 **HTTPS 证书与流式响应**，别用会整包缓冲的拦截实现。
2. **注意是 Anthropic 方言（P0）**：`/anthropic/v1/messages` + `x-api-key` + `thinking/tools/safety_check/title` 字段 + `text/event-stream` 强校验。任何"标准 OpenAI 兼容"后端都接不上，需要一个翻译网关。
3. **CORS / Origin（P1）**：页面 origin 是 `http://127.0.0.1:<随机端口>`，请求打到 `api.deepseek.com` 是**跨域**，浏览器会发 preflight。真机壳的本地服务器必须让页面同源提供，且**若走 WebView 拦截或本地反代，务必回显 `Access-Control-Request-Headers`（尤其 `x-api-key`）并给 `Access-Control-Allow-Origin`**，否则表现为"Network Error"而不是明确报错。
4. **随机端口（P1）**：壳用随机端口起本地服务器没问题（同源即可），但**别用 `file://` 或 `content://` 加载**——相对路径与 CORS 都会崩。另注意 `http://127.0.0.1` 在部分 Android 版本需 `android:usesCleartextTraffic` / network-security-config 放行明文。
5. **IndexedDB / localStorage 持久化（P1）**：会话历史走 **IndexedDB**（`indexedDB` + 21 处 `objectStore`），设置与 Key 走 **localStorage**（`chat-demo:api-key`、`:locale`、`:location`、`:search`、`:sider-collapsed`、`:theme-preference`、`:thinking`、`:tts-voice`）。因此必须：
   - 开启 `settings.domStorageEnabled = true`、`databaseEnabled = true`（默认多为 true，但自定 WebView 常被关掉）；
   - 固定服务器端口或至少固定 origin，否则 localStorage/IndexedDB 换端口即"丢数据"；
   - 备份/清理时两者一起处理，只清 localStorage 会留下孤儿会话库。
6. **分包相对路径（P2）**：index.html 用**无前导斜杠**的相对路径 `static/js/main.*.js`、`static/css/main.*.css`；首屏还会动态拉 `static/js/async/{535,3806,4959}.*.js` 与 `static/css/async/4959.1382f613.css`。所以：
   - 静态服务器必须把站点挂在**根路径** `/`（挂在 `/demo/` 也能work，但要保证相对解析一致）；
   - **MIME 必须正确**（`.js` → `text/javascript`，`.css` → `text/css`），否则 ES module/chunk 会被拒；
   - 必须支持 **gzip/br 可选但目录索引与 404 不要返回 HTML**（返回 HTML 会被当 JS 解析报语法错）；
   - 全量 151 个文件都要打包进 assets，漏一个分包就是白屏。
7. **无 Service Worker（好消息）**：包内 `serviceWorker` 出现 0 次，不存在离线缓存版本错配问题。
8. **语言（P2）**：源码 `lang="zh-CN"`，但实际语言跟 `navigator.language` 走；WebView 若系统语言是英文，界面就是英文。要强制中文得在壳层设置 WebView 的 locale/`Accept-Language`，或改 `chat-demo:locale`。

---

## 6. 能不能进 APK

**能，且已验证可用。** 前端本体在这个构建里是健康的：首屏渲染、设置读写、SSE 流式对话、thinking 块、错误文案全部正常，零 JS 异常。

前置条件是两件**必须做**的改造（不是"风险"，是硬前提）：

1. **改后端地址**：改那一个字面量，或 WebView 层拦截 `api.deepseek.com`；
2. **提供 Anthropic 方言的端点**（`/anthropic/v1/messages` + `x-api-key` + Anthropic SSE 事件序列），或在网关里把 OpenAI 后端翻译过去。

> 附注：本报告里"聊天打通"这一条用的 `http://127.0.0.1:18082` 副本（仅改地址常量），18080 原版只用来取首屏与设置项证据——因为原版会直连真实 `api.deepseek.com`，在无法注入凭据/无法 MITM 的前提下无法离线验证。

---

### 证据索引（REA evidence）

| evidence_id | 内容 |
|---|---|
| `ev_2ee92aa0d3261d2952c33fdb3a181bb8b9fa121b72c389f6a29cc4cef43c1f8c` | 18080 原版首屏 + 自动弹出 Settings 无障碍树 |
| `ev_8ea13083241bac38e5195002682789d94f54ae5322e207e9383bf240f0afa4c1` | Settings General/Data 两 tab 全量文案（证明无 Base URL 项） |
| `ev_47095f21df64ffd092a4f25a277439508049fe14fd21aab8240f446726265a7d` | 填 Key → `GET /models` 校验通过 |
| `ev_49e779f829a45ecd87e3444141e7b8de965de3ee129378a7f5286d1a3b08ef14` | CORS 失败复现（`Network Error`，POST 未发出） |
| `ev_3d41ade69a71a5f970572461869cc11ff0bb8a6c0daa1bcc9b6a55de86b47bac` | **修复后完整成功链路**：7 步全 completed、回复气泡 + thinking、9 请求、2 条 console |
