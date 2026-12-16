# JS ⇄ Android Bridge 契约（唯一权威，两边都必须严格遵守）

App 结构：单 Activity，原生壳用 `WebView` 加载内置 `assets/www/index.html`（file:///android_asset/www/index.html）。
**所有 UI 都在 Web 层**（HTML/CSS/JS）；**网络请求、密钥存储、剪贴板、持久化都在 Kotlin 层**。
Web 层绝不直接 fetch `api.deepseek.com`（会被 CORS/跨域拦），一切走 bridge。

applicationId / package: `com.ds.mobilechat`
模型：`deepseek-chat`（V3.2 非思考）、`deepseek-reasoner`（R1/思考模式）

---

## 1. Web → Kotlin（全部挂在 `window.AndroidBridge`，由 `addJavascriptInterface` 注入）

同步方法返回 **String（JSON）**；异步结果通过事件回传（见 §2）。

| 方法 | 参数 | 返回 | 说明 |
|---|---|---|---|
| `settings()` | – | `Settings` JSON | 读取全部设置（含 `hasKey`、`keyMasked`） |
| `saveSettings(json)` | `Settings` 部分字段 | `{"ok":true}` | 保存设置；`apiKey` 字段为空串表示不改动，`"__CLEAR__"` 表示清除 |
| `testConnection(requestId, json)` | `{"apiKey"?:string,"baseUrl"?:string,"model"?:string}` | `{"ok":true}` 表示已受理 | 结果异步：`{"type":"testResult","requestId":...,"ok":bool,"message":string,"models":[...],"latencyMs":n}` |
| `sendChat(json)` | `ChatRequest` | `{"ok":true}` 已受理 | 流式事件见 §2 |
| `abortChat(requestId)` | `string` | `{"ok":true}` | 中止某次流 |
| `storeGet(key)` | `string` | `{"value":string\|null}` | KV 持久化（对话数据用），key 只允许 `[A-Za-z0-9_.-]{1,64}` |
| `storePut(key, value)` | `string, string` | `{"ok":true,"bytes":n}` | 单值上限 8MB |
| `copyText(text)` | `string` | `{"ok":true}` | 剪贴板 |
| `shareText(text)` | `string` | `{"ok":true}` | 系统分享 |
| `openExternal(url)` | `string` | `{"ok":true}` | 用系统浏览器打开（**仅 http/https**） |
| `setMode(mode)` | `"api"` \| `"web"` | `{"ok":true}` | 切换 本地 API 聊天 / 官方网页模式 |
| `getMode()` | – | `{"mode":"api"\|"web"}` | |
| `reloadWeb()` | – | `{"ok":true}` | 重新加载官网 WebView |
| `clearWebCache()` | – | `{"ok":true}` | 清官网缓存 |
| `setSystemBars(json)` | `{"dark":bool,"color":"#RRGGBB"}` | `{"ok":true}` | 状态栏/导航栏配色（Android 15 edge-to-edge 下用于图标明暗） |
| `toast(msg)` | `string` | `{"ok":true}` | 原生 Toast |
| `vibrate(ms)` | `int` | `{"ok":true}` | 轻震（≤50ms） |
| `deviceInfo()` | – | `{"sdk":int,"model":string,"brand":string,"appVersion":string}` | |
| `exitApp()` | – | `null` | 退出 |
| `keepScreenOn(bool)` | `boolean` | `{"ok":true}` | 生成中防息屏 |
| `saveBase64File(name,mime,base64)` | 三个 `string` | `{"ok":true,"path":string}` / `{"ok":false,"error":string}` | 把 blob 内容落盘到系统「下载」目录（Android 10+ 走 MediaStore，更低版本落 `getExternalFilesDir`）。官方 demo 的「导出历史」靠它落地 |
| `requestKey()` | – | `{"ok":true}` | 主动唤出原生 API Key 对话框（首次启动也会自动弹一次） |

> `saveBase64File` 由壳层注入的下载钩子（覆盖 `HTMLAnchorElement.prototype.click`）调用；
> 单次体积上限按 `base64 → 原始字节` 计约 24 MB，超过请分片或改用原生导出。

### Settings JSON
```json
{
  "hasKey": true,
  "keyMasked": "sk-…a1b2",
  "baseUrl": "https://api.deepseek.com",
  "model": "deepseek-chat",
  "temperature": 1.0,
  "systemPrompt": "",
  "stream": true,
  "theme": "dark",
  "mode": "api",
  "reasoningExpanded": true,
  "fontScale": 1.0
}
```
- 默认值：`baseUrl=https://api.deepseek.com`，`model=deepseek-chat`，`temperature=1.0`，`stream=true`，`theme="system"`（`system|dark|light`）。
- `theme` 由 Kotlin 持久化，但**渲染由 Web 层负责**（`document.documentElement.dataset.theme`）。

### ChatRequest JSON
```json
{
  "requestId": "r-1699999999-1",
  "model": "deepseek-chat",
  "temperature": 1.0,
  "stream": true,
  "systemPrompt": "",
  "messages": [
    {"role": "user", "content": "hi"},
    {"role": "assistant", "content": "hello"}
  ]
}
```
Kotlin 负责：注入 system 消息（若 `systemPrompt` 非空）、注入 API Key 头、超时（连接 20s / 读 300s）、SSE 解析、错误归类。Web 层不传 API Key。

---

## 2. Kotlin → Web：单一入口 `window.__nativeEvent(jsonString)`

Web 层必须在 `DOMContentLoaded` 之前就定义好 `window.__nativeEvent`（inlined script，早于 app.js 执行）。

事件类型：
```json
{"type":"ready"}                                                        // 页面就绪，可交互
{"type":"start","requestId":"r-1"}
{"type":"reasoning","requestId":"r-1","content":"累加的增量文本"}          // 仅 deepseek-reasoner
{"type":"delta","requestId":"r-1","content":"增量文本"}
{"type":"done","requestId":"r-1","finishReason":"stop","usage":{"promptTokens":1,"completionTokens":2,"totalTokens":3,"cachedTokens":0},"ttftMs":1234}
{"type":"error","requestId":"r-1","code":"401","message":"API Key 无效或已过期","retryable":false}
{"type":"aborted","requestId":"r-1"}
{"type":"testResult","requestId":"t-1","ok":true,"message":"连接成功 · 可用模型 2 个","latencyMs":880,"models":["deepseek-chat","deepseek-reasoner"]}
```
- `content` 是**增量**（append），可能极短、可能为空串，允许乱序到达顺序即顺序。
- 网络异常：`code` ∈ `network|timeout|401|402|422|429|5xx|parse|unknown`，`message` 为中文可读文案。
- 必须保证每个 `requestId` 最终恰好一条 `done` / `error` / `aborted`。

---

## 3. 官网模式（mode=`web`）

- 独立 `WebView`（与本地 UI 的 WebView 二选一显示），`javaScriptEnabled`、`domStorageEnabled`、`thirdPartyCookiesEnabled`、
  自定义 `WebViewClient`（同站内跳转留在 WebView，外部域名用系统浏览器）、`WebChromeClient` 支持文件选择/权限、
  `setSupportZoom(false)`、`textZoom=100`、`userAgent` 保留默认并追加 ` DeepSeekMobile/1.0`。
- 关闭 `mixedContent`，开启 `databaseEnabled`，允许 cookie 持久化（登录态要留住）。
- Web 层顶部提供一个返回本地 UI 的悬浮按钮（官网模式只显示该悬浮球 + WebView）。
- 深链：`https://chat.deepseek.com` 首次加载；`onBackPressed` 先在 WebView 内 `goBack()`，到底再回本地 UI。

---

## 4. 目录归属（避免并行冲突）

| 路径 | 归属 |
|---|---|
| `app/src/main/assets/www/**` | webui agent（除 `www/vendor/**`） |
| `app/src/main/assets/www/vendor/**` | vendor agent |
| `app/src/main/java/com/ds/mobilechat/**` | lead |
| `app/src/main/AndroidManifest.xml`, `res/**`, `*.gradle*`, `gradle/**`, `gradlew*` | scaffold agent |
| `docs/DESIGN-TOKENS.md`, `docs/design-tokens.css` | recon agent |
| `docs/API-NOTES.md` | api-probe agent |
| `docs/BRIDGE.md` | lead（只读） |
