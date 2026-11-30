# DeepHub 1.1.8 emergency fix
Base: 1.1.7, versionCode 9, SHA256 b5dc435f6d13c02f77e3701313bfcf2344be81b64bbd721203c362ef134303f2.
New version 1.1.8 / versionCode 10; package/signing certificate unchanged.
Native DeepSeek requests: long serialized messages get max_tokens=8192 unless explicitly configured. On server-reported context overflow before stream starts, retry once with a smaller budget calculated from server input and limit. No stored history changes. Compatible Android bridge unaffected. Complex history exceeding the input window itself still needs a separate recovery implementation.
Build from the genuine 1.1.7 APK: set DH_BASE_APK, DH_KEYSTORE, DH_SIGN_PASS (securely), DH_OUTPUT_APK; run node test-output-budget.cjs, python patch-hotfix.py, node --check patched-main.js, python sign.py. Do not disclose signing secrets.
Validation: 9 mock checks passed; syntax checks passed; original and new v2/v3 signatures verified by local script; jarsigner V1 verification passed; ZIP checked. No live API or Android real-device test. Not a verified stable Release.
APK SHA256: f8f60e39e14330ae4dc166dfe016a6ab92cddf8b6cfe1376e648b4c97fbbe329
