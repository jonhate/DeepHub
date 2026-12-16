# 重构指引（给接手重构的 agent）

目标：把 1.1.4 → 1.2.3 之间「补丁叠加」出来的功能，整理成一份可读的完整源码。

## 仓库里有什么

- `android/` —— **1.1.4（versionCode 6，包名 com.ds.mobilechat）完整安卓源码**：Java 壳（MainActivity/Settings/ChatClient/Bridge/LocalServer）、res、`assets/demo`（官方 chat-demo v0.1.3 产物）、`assets/www`、`tools/build.sh`（手工 aapt2 构建，无 Gradle）、`docs/`。读 `android/README.md`。
- 仓库根目录 —— 1.1.5 → 1.2.3 的**增量补丁链**（不是完整源码）：`patch.py`、`patch-settings.py`、`patch-ui.py`、`patch-drawer.py`、`patch-provider.py`、`patch-hotfix.py`、`context.js`、`update.js`、`drawer-*.js/css`、`settings-nav.css`、`output-budget.js`、`sign.py`、`test-*.cjs/py`、`release-tools/`、`.github/workflows/`。补丁以字符串替换改造 `assets/demo/static/js/main.4fc5bb07.js`，并拼接独立的 `<script src>` 模块。
- `android/base/deephub-1.1.4.apk` —— 补丁链的输入基线 APK（SHA-256 380FAD82294AB2F0D231F71A9C4F207678CDA91D5BEC08BE9FC02A090CBFD7C4）。
- `docs/MAINTENANCE.zh-CN.md` —— 各补丁的顺序与输入输出（以它为准）；`docs/ARCHITECTURE.md`、`docs/RELEASE-1.2.2.md`、`docs/RELEASE-1.2.3.md`、`docs/ROADMAP.md`。
- `release-input/` —— 1.1.8-hotfix.apk、1.2.2.apk、1.2.3.delta、release.json（用于比对最终形态）。

## 重构步骤建议

1. 读 `docs/MAINTENANCE.zh-CN.md` 的补丁顺序表（1.1.4→1.1.5→1.1.6→1.1.7→…→1.2.3），确认每一步的输入 APK 与脚本。
2. 以 `android/` 源码为底：把它改造成能直接构建出带全部功能的工程（`assets/demo` 的 main.js 被补丁改过的可直接以 patch 结果为准，或把补丁逻辑重构成工程里的源码）。
3. 签名：仓库**不含** keystore 与口令（`DS_KEYSTORE`/`DH_KEYSTORE`、`DH_SIGN_PASS` 由环境变量注入）。要能覆盖升级已装应用，必须用原签名密钥；否则自建密钥只能当新包安装（数据不互通）。
4. 产物核对：用 `aapt dump badging`、`apksigner verify --print-certs` 对照 `release-input/release.json` 里的 sha256 / versionCode。

## 不要做的事

- 不要把 keystore、口令、真实 API Key 写进仓库。
- 不要把 1.1.4 的 `app/src/main` 当最终版 —— 后续改动都在根目录补丁里。

## 验收标准（DoD）

### A. 身份与产物
- 包名 `com.ds.mobilechat`（不能变，变了丢数据、无法覆盖升级）；应用名 `deephub`；minSdk 24；零第三方依赖、无原生 `.so`。
- 最终版：versionName `1.2.3`，versionCode `15`。
- `aapt dump badging <apk>` 核对 package / application-label / versionCode / versionName。
- `apksigner verify --print-certs <apk>`：证书 SHA-256 必须是 `c8f05e3589c4adc151c8e5c61316d6791a86d1f8ddfe047b7815f97e57f9cff3`（与 1.1.4 基线同证书）。**换证书 = 不能覆盖升级**——要么拿原 `deephub` PKCS12 私钥签，要么接受「只能当新包安装、数据不互通」。
- 与 `release-input/release.json` 对齐：v1.2.3 APK sha256 `0531640a4fade8bee9046cb386ac2fef36a3176ef11b2bc418b3d9401a8c4274`、size 2846738；base 1.2.2 sha256 `864293672708182038f750077cd7a1eae369cd43a8fe414f647fe90500e6ff5f`；delta sha256 `e5b9fb5456aa213b6a8f6468ed8019c5b45ae9f4140788846d6dfd1f473f1199`。
- `android/base/deephub-1.1.4.apk` 的 sha256 是 `380fad82...d7c4`（我这边本地重签构建），**不是** `docs/MAINTENANCE.zh-CN.md` 里记录的原件 `c34f3b17adc0077d9819c8ad4328b809e7164ee0c719304a333e509621655a84`（install-compatible，原证书）。补丁脚本按字符串替换，两个都能吃；但只有用原证书签名才能覆盖升级。

### B. 版本哈希（MAINTENANCE 记录，供核对）
1.1.4 install-compatible `c34f3b17…5a84` → 1.1.5-preview `af827abd…e75` → 1.1.6 `a2c5a2c9…92ec` → 1.1.8-hotfix `f8f60e39…e329` → 1.2.2 `86429367…5f` → 1.2.3 `0531640a…4274`（delta 传输）。

### C. 功能清单（1.1.5 → 1.2.3，重构结果必须全有）
- 1.1.5：上下文自动摘要（`window.DHContext.prepare`、摘要设置/预算、缓存复用、原始消息保留、额外计费同意）；启动+手动更新检查（Later / Skip / Download）。
- 1.1.6：设置页导航改动（原设置项全保留 + `dhContextSettings` 面板）。
- 1.1.7：抽屉双向/手势（`drawer-bidirectional.js`、`drawer-gesture.js`、`drawer.css`）。
- 1.1.8：长消息 `max_tokens=8192`；服务端报上下文溢出时按 server 给的值重算预算重试一次。
- 1.2.2：最多 4 并发独立摘要、限流退避、复用 1.2.1 缓存、批次断点续传、恢复授权。
- 1.2.3：provider 表单白屏（React error 137）修复。
- 必须保留的 1.1.4 基线功能：首启原生 Key 对话框、首屏隐私承诺、直连 api.deepseek.com（非代理）、固定端口 47821–47824、导出 ZIP、附件选择器、人设注入。

### D. 测试门槛（全部要通过才算完成）
- `node test-context.cjs`（12 项）、`test-update.cjs`（8 项）、`test-output-budget.cjs`（9 项）、`test-provider.cjs`、`test-drawer.cjs`、`test-drawer-bidirectional.cjs`、`python test-settings-nav.py`、`test-drawer-browser.py`。
- `node --check patched-main.js`；`apksigner verify`；`aapt dump badging`；APK ZIP 完整性。
- 现有 release notes 里真机/真 API 验证都标「未验证」；重构版至少补一次真机冒烟：装 → 填 Key → 发消息（流式）→ 杀进程重开数据还在 → 设置面板能开。
