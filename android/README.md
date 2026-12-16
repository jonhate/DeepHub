# deephub — Android 源码（v1.1.4 基线）

把 DeepSeek 官方开源聊天 demo（`deepseek-ai/chat-demo` v0.1.3，MIT，见 `app/src/main/assets/demo/LICENSE`）装进一个自建 Java WebView 壳里，做成自带 API Key、直连 `api.deepseek.com`、数据全在本地的安卓聊天 App。

- 应用显示名 deephub，包名 `com.ds.mobilechat`（沿用旧名，改包名会丢数据）
- minSdk 24 / targetSdk 34，零第三方 SDK，无原生 `.so`
- 本目录是 **1.1.4（versionCode 6）完整源码**。之后 1.1.5+ 的增量补丁迭代（patch*.py、context.js、update.js 等）在仓库根目录。

## 结构

```
app/src/main/java/com/ds/mobilechat/
  MainActivity.java   壳 + WebView + 首启对话框 + 人设/角色卡钩子
  Settings.java       偏好（AES 存 Key 等）
  ChatClient.java     自建 SSE 客户端（备用路径）
  Bridge.java         window.AndroidBridge
  LocalServer.java    127.0.0.1 固定端口 47821-47824 本地静态服务
app/src/main/assets/demo/   官方 chat-demo v0.1.3 原样产物（主路径）
app/src/main/assets/www/    自建 UI（仅 /local/ 调试）
app/src/main/res/           图标、主题、字符串
tools/                      手工构建脚本 + mock/debug 辅助
docs/                       说明与验收台账（README、BRIDGE、API-NOTES 等）
```

## 构建（不用 Gradle）

需要：JDK 17、Android SDK（build-tools 35.0.0、platform android-35）、python3。

```bash
export JAVA_HOME=/path/to/jdk17
export ANDROID_HOME=/path/to/Android/Sdk
export DH_SIGN_PASS=...   # 签名 keystore 的口令；keystore 不随仓库提供
bash tools/build.sh       # 流水线：aapt2 -> javac -> d8 -> zipalign -> apksigner
```

产物在 `dist/deephub-<VERSION>.apk`。首次运行且 `dist/ds-release.keystore` 不存在时会用 `keytool` 生成一个；之后请自己妥善保存，换签名会无法覆盖升级。

联调用 `tools/build-mock.sh`（把 demo 里硬编码的 `https://api.deepseek.com` 换成本地 `127.0.0.1:18081`）+ `tools/mock-deepseek.py`。

## 关键设计

- 不用 Gradle/AGP，手工 aapt2→javac→d8→zipalign→apksigner，Java 非 Kotlin、零 AndroidX。
- 官方 demo 原样放 `assets/demo`，由 LocalServer 在 127.0.0.1 提供 http 源；**端口必须固定**（随机端口会让 origin 变、localStorage/IndexedDB 全丢）。
- 不做原生 API 代理：`api.deepseek.com` 的 CORS 反射任意 Origin，页面直连即可。
- demo 走 Anthropic 方言 `POST {base}/anthropic/v1/messages` + `x-api-key`。
- 壳层改造一律「注入 JS 钩子、不改产物字节」（fetch 钩子改写 system 人设；覆盖 `HTMLAnchorElement.prototype.click` 交原生落盘）。
- Key 存在 `localStorage['chat-demo:api-key']`，由首启原生对话框写入。

## 许可

本仓的壳层与构建脚本为自建代码；`assets/demo` 为 deepseek-ai/chat-demo（MIT），版权归原作者。
