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
