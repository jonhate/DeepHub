# DeepHub 1.1.5 preview

Incremental patch for the original DeepHub 1.1.4 APK (package com.ds.mobilechat, versionCode 6). The patched app is 1.1.5, versionCode 7. This repository contains the reproducible patch sources, not a complete recovered Gradle project.

## Features
- Incremental automatic text-history summarization, configurable estimated context budgets, consent for extra API charges, cache reuse, original messages preserved.
- Startup and manual stable-release update checks with Later / Skip / Download.
- Native Android layer preserved.

## Build and test
Requires Node 22+, Python 3 with cryptography, and JDK. Place the original base APK beside this repository or set DH_BASE_APK. Set DH_KEYSTORE to the original PKCS12 file and DH_SIGN_PASS securely in the local environment. Never commit the original key or password.
```sh
node test-context.cjs
node test-update.cjs
python patch.py
node --check patched-main.js
python sign.py
```
Verify with Android SDK apksigner before production. The signing script uses a locally implemented v2/v3 scheme; local validation is not a replacement for Android device testing.

## Preview acceptance
Local tests passed 12/12 context checks and 8/8 update checks. Real-device upgrade, actual API test, and live GitHub Release update are pending. The generated patched-main.js is deliberately not committed; patch.py recreates it from the original base APK.
APK SHA-256: af827abd8ae0216d9127224c418b05b7f67017036a7252cdcf43eab374036e75.

## Distribution
The preview APK is not yet published as a GitHub Release. Publish it as a prerelease with tag v1.1.5-preview; the app ignores prereleases and only offers newer stable versions. Back up chat data before installing and never uninstall the original app to upgrade. Maintain the same signing certificate and increment versionCode for subsequent releases. The original 1.1.4 requires a one-time manual upgrade.

## 完整源码

本仓 `android/` 目录是 **deephub 1.1.4（versionCode 6）的完整 Android 源码**（Java WebView 壳 + 官方 chat-demo v0.1.3 assets + 手工 aapt2 构建脚本 + 文档）。上面的 `patch*.py` 等是 1.1.5→1.2.x 的增量补丁迭代。构建方式见 `android/README.md`（不用 Gradle，key 与口令走环境变量，仓库不含签名密钥）。
