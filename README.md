# DeepHub

Android chat client — 1.1.5 preview (versionCode 7, package com.ds.mobilechat).

## Preview features
- Automatic incremental text-only context summarization, with per-session caching, consent for API charges, and configurable context budgets.
- User-controlled update checks, Later / Skip / Download.
- Original chat history remains intact.

## Status
The preview is an incremental patch of the 1.1.4 APK, not a complete recovered Android Gradle project. Original native code is preserved. Local logic checks: 12 context tests and 8 update tests passed. Android device upgrade, paid API end-to-end test, and online release test remain pending.

APK SHA-256: `af827abd8ae0216d9127224c418b05b7f67017036a7252cdcf43eab374036e75`.

## Distribution
This preview is not yet a production release. The updater checks GitHub's latest **stable** release and intentionally ignores prereleases. The original 1.1.4 requires a one-time manual upgrade. Back up data before upgrading; do not uninstall the old app. APKs must use the original signing certificate.

Signing keys and passwords must never be committed. The source archive and APK are currently separately delivered artifacts; this repository will contain recovered patch sources as they are uploaded.
