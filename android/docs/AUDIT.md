# APK 审计（实证优先）

审计对象：`dist/DeepSeek-Mobile-1.0.0.apk`
审计方式：只做**静态**核验（aapt / apksigner / zipalign / dexdump / zip 清单比对）。**没有**在任何设备上安装运行，**没有**用真实 API Key 跑通端到端聊天 —— 见第 7 节"未验证项"。

> 审计时点：2026-11-24 16:40 ~ 16:43（北京时间）。APK 在审计期间确实被重新打包过一次（16:40:44），下面的数字全部以该次产物为准，并对同一份字节做了快照（`sha256` 见 §1），因此可复现。

---

## 1. 取证环境与对象快照

| 项 | 实测值 |
|---|---|
| 审计工具 | build-tools **35.0.0**：`aapt v0.2-11948202`、`apksigner 0.9`、`zipalign`、`dexdump` |
| 目标平台 jar | `$ANDROID_HOME/platforms/android-35/android.jar` |
| 目标文件 | `dist/DeepSeek-Mobile-1.0.0.apk` |
| 文件大小 | **631,881 字节**（约 617 KiB） |
| 文件 mtime | 2026-11-24 16:40:44 |
| 整包 SHA-256 | `0aacf70f83f5acac4f2bf0246847b516ccac63f0a251a84a1d035d156e360342` |
| 同目录附件 | `DeepSeek-Mobile-1.0.0.apk.idsig`（13,837 B，apksigner 生成的 v4 用 idsig）、`ds-release.keystore`（2,732 B） |
| 审计用只读快照 | `bridage/audit-snap/snap.apk`（审计时拷出的同一份字节，SHA-256 与上面相同；仅为复现用，可随时删除） |

复现命令：

```bash
BT="$ANDROID_HOME/build-tools/35.0.0"; APK=dist/DeepSeek-Mobile-1.0.0.apk
"$BT/aapt.exe" dump badging "$APK"
"$BT/apksigner.bat" verify --verbose --print-certs "$APK"
"$BT/zipalign.exe" -c -p 4 "$APK" && echo ALIGNED_OK
python -c "import zipfile;z=zipfile.ZipFile('$APK');print(len(z.namelist()));[print(i) for i in z.namelist()]"
```

---

## 2. 包身份（`aapt dump badging` 原文摘录）

| 字段 | 值 |
|---|---|
| package name | `com.ds.mobilechat` |
| versionCode / versionName | `1` / `1.0.0` |
| compileSdkVersion | `35`（`platformBuildVersionName=15`） |
| sdkVersion (minSdk) | `24`（Android 7.0） |
| targetSdkVersion | `34`（Android 14） |
| application-label | `DeepSeek` |
| launchable-activity | `com.ds.mobilechat.MainActivity` |
| icon | `res/mipmap-anydpi-v26/ic_launcher.xml`（自适应图标） |
| supports-screens | `small normal large xlarge` |
| densities | `160 240 320 480 640 65534(anydpi)` |
| uses-feature | 仅 `android.hardware.faketouch`（系统对全部 App 隐含项，非我们声明） |

小结：包名、版本号、minSdk/targetSdk、标签与契约（BRIDGE.md §"applicationId / package: com.ds.mobilechat"）**一致**。

---

## 3. 权限（`aapt dump badging` 全量）

| # | 权限 | 用途 | 是否必要 |
|---|---|---|---|
| 1 | `android.permission.INTERNET` | 调 `api.deepseek.com`（本地模式）与 `chat.deepseek.com`（官网模式） | 必要 |
| 2 | `android.permission.ACCESS_NETWORK_STATE` | 判断有无网络、给"无网"提示 | 必要（可用 ConnectivityManager 替代网络探测，保留合理） |
| 3 | `android.permission.VIBRATE` | `bridge.vibrate(ms)` 轻震反馈 | 可选（≤50ms 触感反馈），非敏感 |

**共 3 个权限，全部为普通权限（normal），无运行时授权弹窗。没有**：存储/相册、通讯录、定位、后台服务、`READ_PHONE_STATE`、`QUERY_ALL_PACKAGES`、`SYSTEM_ALERT_WINDOW` 等任何多余或高危权限。这一点符合"最小权限"预期。

---

## 4. 签名与证书（`apksigner verify --print-certs`）

| 项 | 值 |
|---|---|
| 整体校验 | `Verifies`（通过） |
| v1（JAR signing） | 默认参数下报 `false`；**加 `--min-sdk-version 23` 复核为 `true`**（见下方说明） |
| v2（APK Signature Scheme v2） | `true` |
| v3 | `true` |
| v3.1 / v4 | `false`（未使用，不影响 sideload） |
| SourceStamp | `false` |
| 签名者数量 | 1 |
| 证书 DN | `CN=DeepSeek Mobile, OU=Personal, O=DS, L=Local, ST=NA, C=CN` |
| 证书 SHA-256 | `a2cd284af5dc874897c25cb3e39aeac36bca57d401b8d0719f1d5f692cd49414` |
| 证书 SHA-1 | `8526a85810a8a16526a035068409e7a3f96b337d` |
| 证书 MD5 | `0580504d0c2b058b5d595519395d9d2d` |
| 公钥 SHA-256 | `24d9f24d96d08f1b7aca08a285e012c1fb703fb7dce0c8f62a38327b780e8a5e` |
| 密钥算法 / 长度 | RSA / 2048 bit |
| 签名算法 | SHA256withRSA |
| 证书有效期 | 2026-11-24 16:38:25 → 2054-04-11 16:38:25（约 27 年，自签常用做法） |
| keystore | `dist/ds-release.keystore`，PKCS12，别名 `dsmobile`（`keytool -list -v` 核对） |

**关于 v1 = false 的说明（重要，别误判为"没签 v1"）**：包内确实存在 v1 签名文件 `META-INF/MANIFEST.MF`、`META-INF/DSMOBILE.SF`、`META-INF/DSMOBILE.RSA`，且 `.SF` 内带 `X-Android-APK-Signed: 2, 3`。apksigner 默认按 APK 的 `minSdkVersion=24` 判断"v1 不是安装所需"，因此把 v1 一栏标 `false`（未作为必需方案校验）。显式把最低版本降到 23 复核，v1 校验为 `true`、Manifest 摘要在 .SF 中匹配。结论：**v1+v2+v3 三套签名都在且自洽**；在 Android 7.0+ 上真正生效的是 v2/v3。

---

## 5. APK 内文件清单（`zipfile.namelist()`，**共 62 个条目**，解压后合计 1,098,028 字节）

| 分类 | 条目数 | 明细 |
|---|---|---|
| `AndroidManifest.xml` | 1 | 2,884 B（二进制 XML） |
| `classes.dex` | 1 | 39,384 B，位于包根 |
| `resources.arsc` | 1 | 3,716 B |
| `res/mipmap-*` | 12 | mdpi/hdpi/xhdpi/xxhdpi/xxxhdpi 各 `ic_launcher.png`+`ic_launcher_round.png`（10）+ `mipmap-anydpi-v26/ic_launcher.xml`、`ic_launcher_round.xml`（2） |
| `res/drawable*` | 7 | `splash.xml` + 5 档 `ic_launcher_foreground.png` + `drawable-xxhdpi/splash_logo.png` |
| `assets/www`（根） | 2 | `index.html`(14,183 B)、`styles.css`(32,469 B) |
| `assets/www/js` | 7 | `core.js` `bridge.js` `markdown.js` `store.js` `ui.js` `chat.js` `settings.js` |
| `assets/www/vendor`（非字体） | 8 | `deepseek-logo.svg` `hljs-dark.css` `hljs-light.css` `katex.min.css` `katex.min.js` `marked.min.js` `purify.min.js` `highlight.min.js` |
| `assets/www/vendor/fonts` | 20 | KaTeX woff2 字体（AMS/Main/Math/SansSerif/Script/Size1-4/Typewriter……） |
| `META-INF/` | 3 | `MANIFEST.MF` `DSMOBILE.SF` `DSMOBILE.RSA` |
| **合计** | **62** | — |

没有 `lib/**/*.so`（纯 Java，无 JNI）、没有 `META-INF/services`、没有 `kotlin/` 目录（源码是 Java，符合现状）。

### classes.dex 头（`dexdump -f`）

| 字段 | 值 |
|---|---|
| magic | `dex\n037\0` |
| checksum | `cd339456` |
| class_defs_size | **24** |
| method_ids_size | **378** |
| string_ids_size | 690 |
| field_ids_size | 76 |

dex 里抽查到关键字串：`AndroidKeyStore`、`AES/GCM/NoPadding`、`deepseek-reasoner`、`DeepSeekMobile`、`chat.deepseek.com`、`__nativeEvent`、`testConnection`、`setSystemBars`、`clearWebCache` —— 与当前 `app/src/main/java/com/ds/mobilechat/*.java` 的实现方向吻合（非全量反编译核对，见 §7）。

---

## 6. 逐项核对

| # | 核对项 | 期望 | 实测 | 结论 |
|---|---|---|---|---|
| 1 | `assets/www` 是否打进包 | 全部资源到位 | 37 个 assets 条目在包内；`index.html` 引用的 15 个本地资源中 **14 个在包内**，**`app.js` 缺失** | ⚠️ **不通过**（见下） |
| 2 | `classes.dex` 在包内 | 包根 `classes.dex` | 在包根，39,384 B，dex 037 头完整，24 类/378 方法 | ✅ |
| 3 | mipmap 五档图标 | 160/240/320/480/640 各 ic_launcher(+round) | 5 档 × 2 = 10 个 PNG 全在，另有 `anydpi-v26` 自适应图标 2 个；badging 的 `application-icon-160..640` 全部可解析 | ✅ |
| 4 | 无多余权限 | 只有 INTERNET / ACCESS_NETWORK_STATE / VIBRATE | 正好这 3 个，无其它 | ✅ |
| 5 | 无 debug 标志 | `android:debuggable` 不得为 true | `aapt dump xmltree ... AndroidManifest.xml` 中**没有** `debuggable` 属性（缺省即 **false**），badging 也没有 `application-debuggable` 行 | ✅ |
| 6 | 签名 | v1+v2（+v3 亦可）自洽 | v2=true、v3=true、v1 经 `--min-sdk-version 23` 复核 true | ✅ |
| 7 | 对齐 | `zipalign -c -p 4` 通过 | `Verification succesful` | ✅ |
| 8 | 无原生库 | 无 `lib/` | 无 | ✅ |
| 9 | 其它清单属性 | — | `usesCleartextTraffic=true`、`allowBackup=true`、`largeHeap=true`、`hardwareAccelerated=true`、Activity `exported=true`+`singleTop`+`adjustResize` | ✅ 存在且与源码 Manifest 一致（安全含义见 §7） |

### ⚠️ 核对项 1 的细节（这是本次审计唯一的"不通过"）

- 包内 `assets/www/index.html` 与源码树 `app/src/main/assets/www/index.html` **逐字节相同**（都是 14,183 B）。
- 该 HTML 末尾按顺序加载：`vendor/marked.min.js`、`vendor/purify.min.js`、`vendor/highlight.min.js`、`js/core.js`、`js/bridge.js`、`js/markdown.js`、`js/store.js`、`js/ui.js`、`js/chat.js`、`js/settings.js`、**`app.js`**。
- 其中 `app.js`（启动脚本，源码树里 18,183 B，mtime **16:42:52**）**没有进包**；APK 打包时间是 **16:40:44**，即 `app.js` 是在打包之后才写进源码树的。
- 后果（**代码推断，未在设备上验证**）：所有模块脚本都会加载，但没有任何脚本监听 `DOMContentLoaded`/调用 `DS.chat`/`DS.settings` 的初始化，`index.html` 里那个 `<div id="boot">正在启动…</div>` 不会被移除，界面大概率停在"正在启动…"。也就是说**这份 16:40:44 的产物不可用**。
- 处置：`app.js` 到位后**必须重新打包**（见 [BUILD.md](BUILD.md)），再按 §1 复核（关键是 `assets/www` 条目数应从 37 变成 38、且 `app` 里出现 `assets/www/app.js`）。

> 附注：审计开始时（16:39）`dist/` 里是另一份 103,915 B 的旧产物，它连 `js/markdown.js`、`js/store.js`、`js/ui.js`、`vendor/*.js` 都没有，说明打包与 Web 层开发在并行推进、产物落后于源码树。这类"打包早于最后一批 asset"的问题建议在 `tools/build.sh` 末尾加一条硬性检查（见 §8 建议 8）。

---

## 7. 风险与改进建议

### 7.1 已配置到位的安全点（先记好的）

| 项 | 实测 | 评价 |
|---|---|---|
| API Key 存储 | `Settings.java`：`KeyStore.getInstance("AndroidKeyStore")` + `KeyGenerator`(AES, `BLOCK_MODE_GCM`, `ENCRYPTION_PADDING_NONE`, `setKeySize(256)`) + `Cipher("AES/GCM/NoPadding")`，密文格式 `v1:<base64(iv)>:<base64(ct)>`，落 `SharedPreferences(MODE_PRIVATE)` | 正规做法：密钥不可导出，密文离开本机无意义 |
| Key 不经 Web 层 | dex 与 BRIDGE.md 一致：Web 层不接触 Key，`Authorization` 头由 Kotlin 注入 | 降低 XSS 窃取面 |
| 混合内容 | `MainActivity.baseSettings()`：`MIXED_CONTENT_NEVER_ALLOW`（本地与官网两个 WebView 都是） | 正确 |
| 官网模式 UA | 追加 ` DeepSeekMobile/1.0`，未伪造 | 行为透明 |
| 外链处理 | `shouldOverrideUrlLoading` 只放行 `file/about/data`，其余交系统浏览器 | 避免 WebView 里被钓鱼页接管 |
| 权限 | 仅 3 个普通权限 | 最小化 |

### 7.2 风险与建议（按优先级）

| # | 级别 | 问题 | 证据 | 建议 |
|---|---|---|---|---|
| 1 | **高（已发生）** | 产物缺 `app.js`，装上去大概率起不来 | §6 核对项 1 | 重新打包 + 在 `tools/build.sh` 加"asset 数量/关键文件存在性"断言，打包后自动比对 `index.html` 引用的每个本地文件是否在包里 |
| 2 | 中 | 自签证书 | 证书 DN 为 `Legal/Local/Personal`，链长 1，无 CA | 自用可接受；分发时明示风险；**保管好 `dist/ds-release.keystore`**（丢失即无法覆盖升级）；上架须换正规证书 |
| 3 | 中 | `android:usesCleartextTraffic="true"` 全局放开明文 HTTP | Manifest 实测 | 本地 UI 用 `file://android_asset`，官网与 API 都是 https，**没必要全局放开**。建议删掉该属性，或改用 `networkSecurityConfig` 仅对调试域放行（如 `10.0.2.2`、`localhost`） |
| 4 | 中 | Key 加密失败时**降级为 `plain:` + base64** 明文存储（`Settings.setApiKey` 的 catch 分支） | Settings.java L74 附近 | 降级应改为"保存失败并报错"，不要静默明文落盘；或在读取到 `plain:` 前缀时提示用户重新输入并重新加密 |
| 5 | 中 | `android:allowBackup="true"` | Manifest 实测 | 备份会带走 SharedPreferences（含 `plain:` 降级密文）与官网模式 WebView 的 cookie；建议 `allowBackup="false"`，或用 `dataExtractionRules` 排除 `shared_pref` 与 WebView 数据目录 |
| 6 | 低 | 本地 WebView `setAllowFileAccess(true)` + `setAllowContentAccess(true)` + `addJavascriptInterface` | MainActivity L99-102、L64 | 页面全来自 APK 内资产，风险可控；建议显式写死 `setAllowFileAccessFromFileURLs(false)`、`setAllowUniversalAccessFromFileURLs(false)`（API 16+ 默认已是 false，写死可防未来回归） |
| 7 | 低 | `android:largeHeap="true"` | Manifest 实测 | 纯 WebView + 流式文本无需大堆，去掉可减少被系统优先回收的概率（或至少评估后保留） |
| 8 | 低 | Web 控制台日志在生产也打印（`WebChromeClient.onConsoleMessage` → `Log.d("DSWEB", ...)`） | MainActivity | 仅 debug 构建打印，避免回答内容/URL 进 logcat |
| 9 | 低 | 未做证书固定（pinning） | 静态检查无 `CertificatePinner`/自定义 TrustManager | 若担心公共 Wi-Fi 中间人读取 `Authorization`，可对 `api.deepseek.com` 加 SPKI pin；自用可选 |
| 10 | 信息 | v3.1/v4、SourceStamp 未使用；`--v1` 在 minSdk 24 下非必需 | apksigner 输出 | 无需处理；`.idsig` 仅用于 `adb install --incremental`，可随包保留或删除 |

---

## 8. 未验证项（明确没做的事，别当成已验证）

1. **真机/模拟器未安装运行**：`adb devices` 全程为空（"List of devices attached" 后无设备）。所有"界面会怎样"的判断都是**读代码推断**，不是实测。
2. **未用真实 API Key 跑通端到端聊天**：本次审计是纯静态的；`docs/API-NOTES.md` 的实测也只用假 key `sk-000…`，因此 401/402/429 的真实文案、SSE 增量时序、`deepseek-reasoner` 的 reasoning 增量都**没有端到端证据**。
3. **未验证官网模式**：`chat.deepseek.com` 在 WebView 内的登录、cookie 持久化、文件选择、返回键行为均未实测。
4. **未做全量反编译核对**：只核了 dex 头与若干关键字符串，没有逐方法比对 `ChatClient`/`Bridge`/`MainActivity` 的实现与 BRIDGE.md 契约（尤其是"每个 requestId 恰好一条 done/error/aborted"这类时序约束）。
5. **未做 Android 版本/机型矩阵验证**：targetSdk 34 + Android 15 edge-to-edge、状态栏图标明暗（`setSystemBars`）、输入法 `adjustResize` 表现均未在设备上验证。
6. **未校验资源内容正确性**：只统计了图标/资源的**数量与存在性**，没有逐档核对尺寸（如 mdpi 应为 48×48）与视觉一致性。
7. **未做恶意代码/后门排查**：审计口径是"清单与配置是否符合预期 + 关键字符串抽查"，**不等于**安全性证明；本项目源码在仓库内可比对，但没有做第三方库（marked/purify/highlight/katex）的供应链核验（版本、完整性哈希）。
8. **v1 签名未在 Android 6 设备上验证**（minSdk 24，实际不需要 v1 生效）。

---

## 9. 结论

- 包身份、权限、图标、dex、对齐、签名方案、`debuggable=false` **全部符合预期**，无多余权限、无原生库、无调试标志。
- 唯一实质问题是**产物与源码树不同步**：16:40:44 打出的包缺 `assets/www/app.js`，按代码推断会导致 UI 停在启动页。**必须重新打包后再分发**。
- 其余为常规自签 sideload 风险与几条可加固项（全局明文开关、`allowBackup`、Key 加密降级分支、生产日志）。
