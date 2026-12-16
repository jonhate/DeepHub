# 设备端验收报告（Android 模拟器 emulator-5554）

时间：2026-11-24 17:0x–17:1x
设备：AVD `dsphone`（Android 15 / x86_64 / 1080×2400 / WebView Chromium）
APK：`dist/DeepSeek-Mobile-1.1.0-mock.apk`（连本地 mock）与 `dist/DeepSeek-Mobile-1.1.0.apk`（连真 API）

本轮的验收不是"看截图觉得像"，而是用 **Chrome DevTools Protocol 直接连进 App 内的 WebView**，
从 DOM 里读文本、从被 patch 的 `fetch` 里读真实请求，所以每条结论都有可复现的命令与字符串证据。

---

## 0. 怎么连进 App 的 WebView

```bash
PID=$(adb shell pidof com.ds.mobilechat | tr -d '\r')
adb forward tcp:19222 localabstract:webview_devtools_remote_$PID
curl -s http://127.0.0.1:19222/json/list      # 拿到 targetId
node tools/cdp-eval.mjs  "ws://127.0.0.1:19222/devtools/page/<id>" <表达式文件>
node tools/cdp-batch.mjs "ws://127.0.0.1:19222/devtools/page/<id>" build/stepsXX.json
```

`tools/cdp-eval.mjs`（单条求值）和 `tools/cdp-batch.mjs`（批量：真实鼠标点击、真实按键、求值、等待）
是本轮新增的两个通用工具，脚本里都用 `cdp-batch` 的 step 描述来驱动。

---

## 1. APK 起得来、壳在跑、页面挂载成功

| 检查 | 方法 | 结果 |
| --- | --- | --- |
| 进程 | `adb shell pidof` | `4157` / `4357` |
| 前台窗口 | `dumpsys window \| grep mCurrentFocus` | `com.ds.mobilechat/.MainActivity` |
| 本地服务 | CDP `location.href` | `http://127.0.0.1:42899/`（每次随机端口） |
| 页面标题 | CDP `document.title` | `API 使用 demo`（官方产物原样） |
| React 已挂载 | CDP 元素上存在 `__reactFiber$…` | 是 |
| 桥已注入 | `typeof window.AndroidBridge` | `object` |
| 首屏文案 | `document.body.innerText` | `How can I help you? \| DeepThink \| Search \| AI-generated, for reference only` |

---

## 2. 对话全链路（mock，无真 Key）

用 `tools/build-mock.sh` 打了一个只把 `https://api.deepseek.com` 换成 `http://127.0.0.1:18081`
的包（APK 内校验：mock 字面量 1 处、real 0 处），配合 `adb reverse tcp:18081 tcp:18081`
和 `tools/mock-deepseek.py 18081`。

发出一条「你好，介绍一下你自己」后，**DOM 里读到**：

```
New chat | 你好，介绍一下你自己 | 用户在打招呼，应当友好回应。 | 你好！我是本地mock服务。有什么可以帮你的吗？ | DeepThink | Search
```

对应三件事：用户气泡、**thinking 块**（思考过程）、助手回复。

被 patch 的 `fetch` 抓到的真实请求：

```json
{"u":"http://127.0.0.1:18081/anthropic/v1/messages",
 "b":"{\"model\":\"deepseek-flash\",\"system\":\"该助手为DeepSeek，由深度求索公司创造。\",\"messages\":[{\"role\":\"latest_reminder\",...}]}"}
```

mock 侧日志（`docs/mock3.log`）：

```json
{"kind":"preflight","path":"/anthropic/v1/messages","acrh":"content-type,x-api-key","origin":"http://127.0.0.1:42899"}
{"kind":"chat","n":1,"path":"/anthropic/v1/messages","model":"deepseek-flash","stream":true,"messages":2,
 "x_api_key":"mock-key-1234","accept":"text/event-stream","origin":"http://127.0.0.1:42899",
 "keys":["messages","model","safety_check","stream","system","thinking","title","tools"]}
{"kind":"anthropic_stream_done","n":1,"model":"deepseek-flash","thinking":true,"deltas":21}
```

结论：**设备端流式（21 个增量）、思考块、CORS 预检、Anthropic 方言请求体全部跑通。**

---

## 3. 会话持久化（IndexedDB）

`location.reload()` 之后再读：

```json
{"files":0,"filesStaging":0,"sessionSummaries":1,"sessions":1,"sessionsStaging":0}
```

侧边栏（点 `button[aria-label="Open sidebar"]`）文本：

```
API usage demo | New chat | Today | New chat | Settings | How can I help you? | ...
```

即：一条历史会话被写进 IndexedDB `chat-demo`（version 11），刷新后仍在侧边栏 `Today` 下。

---

## 4. 真实 API 可达性（发布版 1.1.0 + 假 Key）

发布版不做任何 URL 改写，直连 `https://api.deepseek.com`。把 `localStorage["chat-demo:api-key"]`
设成 `sk-fake-0000` 后发消息：

```json
{"u":"https://api.deepseek.com/anthropic/v1/messages","status":401,
 "body":"{\"type\":\"error\",\"error\":{\"type\":\"authentication_error\",\"message\":\"Authentication Fails, Your api key: ****0000 is invalid (request_id: dcd65bd1-…)\"}}"}
```

界面（DOM 文本）：`New chat | 你好 | The API Key is invalid or has been deleted. Please replace it and try again. Change API Key`

结论：**手机端 → 真实 API 的网络、TLS、CORS 预检、Anthropic 兼容层、错误呈现全部正常**；
唯一缺的就是把假 Key 换成真 Key。换成真 Key 后同一条链路就是可用的聊天。

截图：`docs/img/device-realapi-401.png`。

---

## 5. 模式切换（1.1.1 新增入口）

官方 demo 没有"网页版"入口，所以在壳里加了一个右边缘居中的小圆钮：

- 本地 API 模式：显示「官网」→ 点击进官网
- 官网模式：显示「本地」→ 点击回本地

验证（1.1.1，`adb shell input tap 1014 1231`）：

| 步骤 | 证据 |
| --- | --- |
| 圆钮存在 | 截图右边缘检出 46dp 蓝色圆（bbox x 955–1074 / y 1173–1290，色 #4D6BFE×0.9） |
| 点一次 | CDP 目标多出 `DeepSeek - Into the Unknown \| https://chat.deepseek.com/sign_in` |
| 再点一次 | 回到 `API 使用 demo \| http://127.0.0.1:43345/`，圆钮仍在，仅一个前台 Activity |

截图：`docs/img/device-111-pill.png`、`docs/img/device-111-webmode.png`、`docs/img/device-111-backtolocal.png`。

---

## 6. 这一轮踩到的坑（留给以后）

1. **在 WebView 里驱动 React 受控组件**：`Input.insertText` 或"原生 setter + dispatchEvent('input')"
   都不足以让值进 state（下一帧就被重渲染清空）。可靠做法是拿到元素上的 `__reactProps$…`，
   用原型 setter 改 `value`，再手动调 `props.onChange({target, nativeEvent, persist(){}, …})`。
2. **点不到元素时先 `document.elementFromPoint(x, y)`**：一度以为"Send 按钮点了没反应"，
   实际是设置面板盖在上面（`[class*="overlay"]` 查不到它，但 `elementFromPoint` 直接指认了
   `DIV.content-_85c1b`）。先做命中测试，再怀疑业务逻辑。
3. **没填 Key 时点发送会弹设置面板**（不是报错），这也是上面的假象来源之一。
4. **Key 存在 `localStorage["chat-demo:api-key"]`**（注意是连字符），不是 `chat-demo:apiKey`。
   直接写 localStorage + reload 是自动化测试最省事的注入方式。
5. 官方 demo 的 base URL 是 JS 常量（`g="https://api.deepseek.com"`），设置面板里**没有**地址输入框，
   要换后端只能构建期改字面量（`tools/build-mock.sh` 就是这么干的）或在壳层拦截请求。

---

## 7. 固定本地端口 = 数据不丢（1.1.2 修的致命 bug）

**症状**：装过一次的 App，重启后 Key 没了、历史会话全空，每次都要重新填 Key。

**原因**：`LocalServer` 原来用 `ServerSocket(0)` 拿随机端口，而浏览器存储是按 **origin**
（scheme + host + port）隔离的。端口一变，`http://127.0.0.1:38907` 就变成了另一个站点，
`localStorage` 与 IndexedDB 立刻是空的——数据没被删，只是页面看不见它。

**修法**：`LocalServer.bindPreferred()` 依次尝试 `47821 / 47822 / 47823 / 47824`
（先 `setReuseAddress(true)` 再 bind），四个都被占用才退化成端口 0。

**实测**：

| 步骤 | 观察 |
| --- | --- |
| 重启 App 两次 | origin 稳定为 `http://127.0.0.1:47821/` |
| `localStorage.getItem('chat-demo:api-key')` | `"mock-key-1234"` 仍在，原生 Key 对话框不再弹 |
| `adb install -r` 覆盖安装后再启动 | Key 与人设仍在（应用数据未清） |
| 换到别的端口（模拟旧版本） | IndexedDB 各 store 计数回到 0，旧会话不可见（预期行为） |

> 只要还改端口，就等于每次启动都重置用户数据。这个常量不要动。

## 8. 原生 Key 对话框（1.1.2）

`onPageFinished` 里先用 `evaluateJavascript` 读 `localStorage["chat-demo:api-key"]`，
为空且用户没点过「稍后」就弹原生对话框：

- 元素实测：`android.widget.EditText`（hint `sk-...`）+ 按钮 `稍后` / `保存并使用`；
  键盘弹出后按钮落在 y≈886–1143，点「保存并使用」后 `localStorage` 得 `mock-key-1234`、
  `[role=dialog]` 计数 0。
- 保存流程：`localStorage.setItem(key, value)` → `location.reload()`，不碰 demo 的 React 状态。
- 用户点过「稍后」后本次运行不再打扰（`keyPromptCanceled`），下次启动会再问。
- `window.AndroidBridge.requestKey()` 可以随时从页面里主动唤出这个对话框。

## 9. 导出历史真的能落地了（1.1.2）

官方 `exportArchive` 走 `URL.createObjectURL(blob)` + `<a download>.click()`，WebView 里默认
**什么都不发生**。壳层注入 `JS_DL_HOOK`，改写 `HTMLAnchorElement.prototype.click`：
`href` 以 `blob:` 开头且 `download` 有值 → `fetch` → `FileReader.readAsDataURL` →
`AndroidBridge.saveBase64File(name, mime, base64)` → 原生写 MediaStore Downloads（Android 10+）
或 `getExternalFilesDir`（更低版本）+ Toast 提示路径。

**实测**：

| 用例 | 结果 |
| --- | --- |
| 合成 `hook-test.txt`(18B, `hello from webview`) | 落到 `/sdcard/Download/hook-test.txt` |
| 设置 → Data → **Download**（标题是 Export all chats） | `deepseek_data-2026-11-24.zip`，1516B |
| ZIP 内容 | `manifest.json`（`{"export_format_version":3}`）、`chat_sessions/<uuid>.json`、`chat_session_index.json` |

顺带补了一个缺口：**本地 WebView 原来没有 `onShowFileChooser`**（只有官网 WebView 有），
所以附件上传、导入历史点了没反应。现在两个 `WebChromeClient` 共用 `handleFileChooser`，
实测点回形针后 `mCurrentFocus` 变为 `com.google.android.documentsui/...PickActivity`。

## 10. 人设（自定义 system）生效验证

壳层在 `onPageFinished` 注入 `personaHookJs()`：一次安装 `window.fetch` 包装，请求 url 含
`/messages` 且 `init.body` 是字符串时 `JSON.parse` → `b.system = window.__dsPersona` → 重发。
人设文本存 SharedPreferences（key `persona`），页面侧只看 `window.__dsPersona`。

- 入口：**长按**右边缘小圆钮（1080×2400 上圆心 `1014,1231`）。adbd 的 `input swipe` 模拟长按
  要 **≥1000ms**，900ms 不触发；弹出后按钮坐标 `预设 [102,1546][270,1688]`、
  `取消 [642,1546][810,1688]`、`保存 [810,1546][978,1688]`，预设列表四行等高分列
  （`官方默认/温柔陪伴/傲娇学妹/理性顾问`，行高 126px，从 y=1043 起）。
- 硬证据（服务端侧）：`tools/mock-deepseek.py` 的 chat 日志新增 `system_prefix` 字段，
  选「温柔陪伴」后发出请求的记录是
  `"system_prefix": "你是「小深」，是用户最亲近的陪伴者。说话温柔、具体、有温度…"`，
  而默认状态下是官方的 `该助手为DeepSeek，由深度求索公司创造。`
- 页面侧：`window.__dsPersona` 前 12 字为 `你是「小深」，是用户最亲`；
  `window.__dsPersonaHook === true`；恢复「官方默认」后该字段为空串，钩子仍在（不会重复安装）。

## 11. 1.1.2 发布版冒烟（真 API + 持久化 + 人设一次性过）

`aapt dump badging`：`versionCode='4' versionName='1.1.2'`；装到模拟器后

| 检查 | 结果 |
| --- | --- |
| 冷启动后 origin | `http://127.0.0.1:47821/`（固定端口生效） |
| 页内状态 | `title=API 使用 demo`、textarea 存在、`key` 为上次留的 `mock-key-...` |
| 人设钩子 | `__dsPersona` 有内容、`__dsPersonaHook=true`、下载钩子已装 |
| 发一句「在吗」（mock key 打真 API） | 请求到达 `https://api.deepseek.com/anthropic/v1/messages`，界面显示官方错误条 `The API Key is invalid or has been deleted. Please replace it and try again.` + `Change API Key` 按钮 |
| logcat | 无 FATAL / 无 ANR |
