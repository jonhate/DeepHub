# deephub（自用安卓客户端）

把 **DeepSeek 官方开源的聊天 demo**（`deepseek-ai/chat-demo` v0.1.3，MIT，纯静态前端）
打包成一个能装在手机上的 App，用你自己的 API Key 直接和 `api.deepseek.com` 说话。
另外保留一个「官网模式」，用账号登录 `chat.deepseek.com` 的手机网页版。

- 应用名：**deephub**（桌面显示名）
- 包名：`com.ds.mobilechat`（沿用旧包名，覆盖安装不丢数据）
- 版本：`1.1.4`（versionCode 6）
- 产物：`dist/deephub-1.1.4.apk`（约 2.8 MB），桌面另有副本 `deephub.apk`
- 最低系统：Android 7.0（minSdk 24），targetSdk 34
- 依赖：零第三方 SDK、零追踪、无原生 `.so`，除了 `classes.dex` 全是官方前端产物

---

## 它长什么样

打开就是官方 demo 的界面：中间「How can I help you?」，输入框，DeepThink / Search 两个开关，
左上 ☰ 是会话列表，设置里有 General（主题 / 语言 / 音色 / 地区）和 Data（API Key / 导入导出 / 清空）。
**界面代码一行没改**，官方 v0.1.3 的 `index.html` / `main.4fc5bb07.js` / `main.27198ffe.css` 原样放进 APK。

右侧边缘中间有个小蓝圆钮：本地模式显示「官网」，点了进 `chat.deepseek.com` 网页版；
网页版里显示「本地」，点回来。

---

## 装它

1. 把 `dist/DeepSeek-Mobile-1.1.1.apk` 传到手机（USB / 微信 / 网盘都行）。
2. 点开安装。会提示"未知来源"——去系统设置给**你用来打开文件的那个 App**打开"允许安装未知应用"。
3. 可能还会提示"未经安全检测 / 未知开发者"。**正常**：证书是自签的，系统无从校验。
4. 换过签名的新版本要先卸载旧版再装。

> 只在自己或信任的人的手机上装。Key 不在包里，不会随 APK 泄露。

---

## 第一次用

1. 打开 App，如果还没有 Key，会先弹一个**原生对话框**让你贴 Key（`sk-...`，在
   <https://platform.deepseek.com/api_keys> 创建），点「保存并使用」即可；也可以点「稍后」。
2. 没有 Key 时点发送只会弹回设置面板，不会发请求——这是官方 demo 的行为。
3. 填好 Key 直接问问题。回答是**流式**逐段出现的，思考过程单独一段。
4. 想换 Key：侧边栏 → Settings → Data，或长按屏幕右边缘的小圆钮调出人设对话框。
5. 导出全部历史：Settings → Data → **Download**，会落到系统的「下载」目录。

Key 存在 App 自己的 WebView `localStorage`（`chat-demo:api-key`）里，属于应用私有数据，
不 root 拿不到；但它是**明文**存的应用数据，不是系统 keystore 加密——这是官方 demo 的行为，未改。
所有会话历史在 IndexedDB（库名 `chat-demo`）里，同样只在应用私有目录。

> **数据能留住的前提**：壳层给页面固定了本地端口（`127.0.0.1:47821`，被占用时依次退到
> 47822/47823/47824）。浏览器存储是按 origin 隔离的，端口一变就等于换了站点、历史全丢；
> 所以千万不要改回随机端口。详见 `docs/DEVICE-VERIFY.md` 第 7 节。

### 人设 / 破甲（自己写的 system 提示词）

官方 demo 每轮都带一句固定的人设（`该助手为DeepSeek…`）。本壳在页面里装了 fetch 钩子，
把请求体的 `system` 换成你自己写的那段，只存在本机：

- **长按**屏幕右边缘的小圆钮（约 1 秒）→「人设 / 系统提示词」→ 直接写，或点「预设」选
  「温柔陪伴 / 傲娇学妹 / 理性顾问」→ 保存，下一句生效；清空则回到官方默认。

### 能干什么（官方 demo 自带）

多会话 + 本地历史、DeepThink（思考过程）、Search、附件上传、语音输入、Markdown / 代码高亮 /
KaTeX / Mermaid 渲染、聊天记录 ZIP 导入导出（会把图片一起打包，Key 不导出）、主题跟随系统。

### 模型

demo 默认 `deepseek-flash`，思考默认开启（`thinking.level = high`）。
注意官方 API 已经改过模型命名：现在的枚举是 `deepseek-flash` / `deepseek-v4-pro`，
老的 `deepseek-chat` / `deepseek-reasoner` 在文档里已经搜不到了（详见 `docs/API-NOTES.md`）。

---

## 它是怎么接上 API 的（和常见做法不同）

1. **不用 Kotlin 写网络层**。官方 demo 是浏览器直连 API 的前端，在 WebView 里跑就行；
   实测 `api.deepseek.com` 的 CORS 网关会**反射任意 Origin**（包括 `http://127.0.0.1:<随机端口>`），
   预检直接放行，所以不需要原生代理、不需要改前端代码。
2. **页面不是从 `file://` 加载的**。App 内置了一个 20 KB 的 `LocalServer`
   （`127.0.0.1` 随机端口，只读，只服务 APK 里的 assets），因为 `file://` 下 fetch 流、
   IndexedDB、分包加载都不可靠。首次启动随机端口（如 `http://127.0.0.1:42899/`）。
3. **它说的是 Anthropic 方言**：demo 只打 `POST {base}/anthropic/v1/messages`，
   头用 `x-api-key`，`stream: true` 走 SSE；Key 校验用 `GET {base}/models` + Bearer。
   `api.deepseek.com` 确实有这个兼容层（假 Key 会返回 Anthropic 形状的 401）。
4. **base URL 是 JS 里的常量**，设置面板里没有地址框。要指向别的后端只能构建期改字面量
   （`tools/build-mock.sh` 就是干这个的）或壳层拦截。

---

## 构建

没有 Gradle，全手工：

```bash
cd /c/Users/26357/Desktop/bridage
bash tools/build.sh            # → deepseek-mobile/dist/DeepSeek-Mobile-<VERSION>.apk
bash tools/build-mock.sh       # → 同上，但把 API 基址换成 http://127.0.0.1:18081（联调用）
```

流水线：`aapt2 compile` → `aapt2 link` → `javac`（Java 8 语法，纯 framework，零 AndroidX）
→ `d8` → 把 `classes.dex` 塞回 APK → `zipalign` → `apksigner`（v1+v2）。
自签 keystore 在 `dist/ds-release.keystore`（口令 `<REDACTED>`，别名 `dsmobile`），**不要换**，
换了就不能覆盖安装。细节与踩过的坑见 `docs/BUILD.md`。

---

## 文档索引

| 文件 | 内容 |
| --- | --- |
| `docs/DEVICE-VERIFY.md` | 设备端验收：CDP 连进 App 的 WebView，逐条给出 DOM/请求证据 |
| `docs/API-NOTES.md` | 实测 API 契约：鉴权、错误信封、CORS、模型枚举、stream 行为 |
| `docs/EMULATOR.md` | 模拟器（AVD dsphone）安装、启动参数、排错 |
| `docs/DEMO-VERIFY.md` | 官方 demo 在桌面浏览器里的 mock 联调记录 |
| `docs/BUILD.md` | 手工 APK 打包流水线与坑 |
| `docs/DESIGN-TOKENS.md` / `design-tokens.css` | 从官网 CSS 反推的设计变量（自建 UI 时期的产物） |
| `docs/BRIDGE.md` | 原生桥契约——**只服务 `/local/` 下的自建 UI**，与主路径 demo 无关 |
| `docs/AUDIT.md`、`docs/WEBUI-BUGS.md`、`docs/SELFTEST-RESULT.md` | 自建 UI 那一版的审计/自测记录（历史） |

`assets/www`（自建 UI）现在是 `/local/` 路径下的**备用调试入口**，主路径是 `assets/demo`（官方前端）。
