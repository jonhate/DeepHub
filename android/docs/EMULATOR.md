# 模拟器实机验证报告（EMULATOR.md）

> 目标：在 Windows 11 上把 Android 模拟器跑起来，装上 `DeepSeek-Mobile` APK，用截图与 logcat 证明官方 demo 首屏渲染成功。
> 结论：**全部通过** —— 模拟器启动、APK 安装成功、官方 demo 首屏已在 WebView 中渲染并截屏留证。

---

## 1. 环境与安装内容

| 项 | 值 |
|---|---|
| 主机 | Windows 11，15.7 GB 内存（可用约 4–6 GB 波动） |
| SDK 根目录 | `C:\Users\26357\AppData\Local\Android\Sdk` |
| JDK | `D:\alj\jdk17\jdk-17.0.19+10`（Temurin 17.0.19），`JAVA_HOME` 已设 |
| 模拟器 | Android emulator **36.6.11.0**（build_id 15507667） |
| adb | **1.0.41 / 37.0.0-14910828** |
| 系统镜像 | `system-images;android-35;google_apis;x86_64`，**3.5 GB**（`system.img` 3.58 GB 已完整落盘） |
| 镜像路径 | `Sdk\system-images\android-35\google_apis\x86_64\`（`system.img` / `vendor.img` / `ramdisk.img` / `kernel-ranchu` / `encryptionkey.img`） |
| build-tools | 35.0.0、33.0.1（`aapt2` 用于读 APK 清单） |
| 已装 AVD | `dsphone`（`~/.android/avd/dsphone.avd`） |

> 说明：进入本轮时 system-images 已是完整状态（3.5 GB、无 `.installer` 残留），后台 sdkmanager 下载任务已自然完成，无需回退到 android-30/33。

### 验证镜像完整性

```bash
ls -la "$SDK/system-images/android-35/google_apis/x86_64/"
# system.img 3576692736 字节 = 3.58 GB，encryptionkey/vendor/ramdisk 齐全
du -sh "$SDK/system-images/android-35/google_apis/x86_64"   # 3.5G
```

---

## 2. AVD 参数（`~/.android/avd/dsphone.avd/config.ini`）

创建命令：

```bash
avdmanager.bat create avd -n dsphone \
  -k "system-images;android-35;google_apis;x86_64" \
  -d pixel_6 --force
```

创建后逐项调整的关键值：

| 键 | 值 | 原因 |
|---|---|---|
| `hw.ramSize` | **2048** | 原为 1536，按需上调；2 GB 足以跑 WebView |
| `hw.gpu.enabled` | **yes** | 原为 `no` |
| `hw.gpu.mode` | **swiftshader_indirect** | 无宿主机 GPU 直通时的软件渲染，最稳 |
| `disk.dataPartition.size` | **3221225472**（3 G） | 原为 6 G，省磁盘 |
| `disk.cachePartition.size` | 128MB | 原 66MB |
| `hw.cpu.ncore` | 4 | |
| `hw.keyboard` | yes | 方便 `adb shell input` |
| `avd.id` / `avd.name` | dsphone | 原为占位符 `<build>`，已修正 |
| `image.sysdir.1` | `system-images\android-35\google_apis\x86_64\` | |

屏幕：**1080x2400 @ 420dpi**（pixel_6 档）。
备份：同目录 `config.ini.bak`。

> 注：原先 `disk.dataPartition.path = <temp>`，已删除该行改为默认 `userdata-qemu.img`（qcow2 增量），这样**重启后已装的应用不会丢**——第一轮正是因为数据分区是 temp 才需要重装。

---

## 3. 启动命令

后台脱离 shell 启动（`Start-Process` + 输出重定向，避免随 bash 会话退出）：

```powershell
Start-Process -FilePath 'C:\Users\26357\AppData\Local\Android\Sdk\emulator\emulator.exe' `
  -ArgumentList '-avd','dsphone','-no-window','-no-audio','-no-boot-anim',
                '-gpu','swiftshader_indirect','-no-snapshot',
                '-memory','2048','-partition-size','3072','-verbose' `
  -RedirectStandardOutput 'docs\emulator-stdout.log' `
  -RedirectStandardError  'docs\emulator-stderr.log' `
  -WindowStyle Hidden
```

等启动完成（实测 **约 3.5–4 分钟**，轮询第 22 次 × 10 s 时 `sys.boot_completed=1`）：

```bash
adb wait-for-device
until [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = "1" ]; do sleep 10; done
```

启动前若残留锁文件，需清理：`rm -rf ~/.android/avd/dsphone.avd/*.lock`。

---

## 4. 安装与启动 APK

```bash
APK=C:/Users/26357/Desktop/bridage/deepseek-mobile/dist/DeepSeek-Mobile-1.1.0.apk

adb install -r "$APK"        # → Performing Streamed Install / Success
adb shell am start -W -n com.ds.mobilechat/.MainActivity
```

APK 清单（`aapt2 dump badging`）：

```
package: name='com.ds.mobilechat' versionCode='1' versionName='1.1.0'
compileSdkVersion='35' targetSdkVersion='34' sdkVersion:'24'
application-label:'DeepSeek'
launchable-activity: name='com.ds.mobilechat.MainActivity'
uses-permission: INTERNET, ACCESS_NETWORK_STATE, VIBRATE, RECORD_AUDIO
```

安装结果：**Success**，`lastUpdateTime=2026-11-24 08:55:12`，`versionName=1.1.0`。

启动结果：

```
Status: ok
LaunchState: COLD
Activity: com.ds.mobilechat/.MainActivity
TotalTime: 2569
```

前台确认：

```
mCurrentFocus=Window{5c29aae u0 com.ds.mobilechat/com.ds.mobilechat.MainActivity}
```

---

## 5. 本地 HTTP 服务：已起来（关键）

`LocalServer.java` 用 `new ServerSocket(0, 64, InetAddress.getByName("127.0.0.1"))` 监听，**端口每次启动随机**，把 `assets/demo/**`（官方 chat-demo 构建产物）作为静态站点吐出来，然后 `MainActivity` 执行 `localWeb.loadUrl("http://127.0.0.1:<port>/")`。

本轮随机端口 = **38907**。宿主机侧验证：

```bash
adb forward tcp:18872 tcp:38907
curl -s http://127.0.0.1:18872/
```

```
HTTP 200, 414 B, Content-Type: text/html; charset=utf-8

<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>API 使用 demo</title>
<meta content="0.1.3" name="application-version">
<script defer src="static/js/main.4fc5bb07.js"></script>
<link href="static/css/main.27198ffe.css" rel="stylesheet"></head>
<body><div id="root"></div></body></html>
```

嵌入资源实取结果（全部 200）：

| 资源 | 状态 | 大小 |
|---|---|---|
| `/` 与 `/index.html` | 200 | 414 B |
| `/static/js/main.4fc5bb07.js` | 200 | **477 569 B** |
| `/static/css/main.27198ffe.css` | 200 | **88 834 B** |
| `/favicon.ico` | 404 | 9 B（demo 本身没放图标，无关紧要） |

JS bundle 开头是 webpack IIFE + Prism 高亮，与官方 chat-demo 产物一致。

### WebView 页面状态（Chrome DevTools Protocol）

App 进程的 WebView 调试 socket 探活：

```bash
adb shell cat /proc/net/unix | grep webview_devtools_remote
adb forward tcp:19222 localabstract:webview_devtools_remote_3121
curl -s http://127.0.0.1:19222/json
```

```
type=page   title='API 使用 demo'   url=http://127.0.0.1:38907/
```

即：**WebView 里确实挂着一个已加载本地 demo 的页面**。

---

## 6. 首屏渲染证据（截图 + 像素分析）

截图（`adb exec-out screencap -p`，Python 抓 bytes 直写二进制）：

| 文件 | 大小 | SHA-256 | 时刻 |
|---|---|---|---|
| `docs/img/emulator-1.png` | 146 880 B | `e514beb1da4f5cd696a0e229278bf6faf6dd745a9645d108201ba549db684c92` | 启动后 +8 s |
| `docs/img/emulator-2.png` | 146 880 B | `e514beb1da4f5cd696a0e229278bf6faf6dd745a9645d108201ba549db684c92` | 再 +5 s |

两张**逐字节相同**（同一 sha256）——说明页面已渲染稳定、无动画/加载抖动，不是白屏过渡态。

像素统计（1080×2400）：

```
distinct colors : 1209
#2C2C2E  75.4%   ← DeepSeek 深色主背景
#1A1A1A   7.7%
#080809   6.9%
#1B1B1C   4.7%
#3D3D3E   1.7%
#ADB2B8   0.5%   ← 次级文字灰
mean luma  42.7  （深色主题，light>215 仅 0.7% → 非白屏）
```

横向内容带检测（按行 ink 密度分组）共 **19 条文本带**，内容覆盖 `y=48 … y=2372`：

```
y   48- 80 (h=33)    ← 顶部栏
y  128-328 (h=201)   ← 首屏主内容块（最大一块）
y  366-402 (h=37)    ← 文本行
y  498-534 (h=37)
y  706-738 (h=33)
y  820-848 (h=29)
y  984-1008 (h=25)
y 1048-1084 / 1094-1130 / 1144-1164  ← 连续几行文本
y 1256-1280 / 1320-1356 / 1368-1390 / 1416-1436
y 1556-1582
y 2364-2372 (h=9)    ← 底部系统手势条
（y≈1650–2250 为空白，符合聊天 demo 消息较少、下方留白）
```

文本带高度集中在 21–37 px，正是 420dpi 下正文/标题的行高量级；深色底 + 多行文本带 → **首屏已真实渲染**，不是空白页、不是加载转圈。

`uiautomator dump` 只给出 7 个节点（`FrameLayout > LinearLayout > WebView`，`text` 全空）——这是 WebView 的固有表现（DOM 文本不暴露给 uiautomator），不算异常，因此改以上面的 CDP + 像素双证据判定。

---

## 7. logcat 摘要

完整转储：`docs/logcat-full.txt`（283 KB）、`docs/logcat-app.txt`（11.5 KB，App 进程 3121）。

**错误计数：`net::ERR` = 0，`FATAL EXCEPTION` = 0，`ANR` = 0。无崩溃。**

关键行（正常初始化链路）：

```
I/WebViewFactory(3121): Loading com.google.android.webview version 124.0.6367.219 (code 636771938)
I/cr_WVCFactoryProvider(3121): Loaded version=124.0.6367.219 minSdkVersion=29 isBundle=false multiprocess=true
I/cr_LibraryLoader(3121): Successfully loaded native library
I/chromium(3121): [INFO:document_style_environment_variables.cc(104)] E2E_Used SafeAreaInsetBottom
Choreographer(3121): Skipped 38 frames!  The application may be doing too much work on its main thread.
HWUI(3121): Davey! duration=717ms ...
```

无害告警（可忽略）：

```
W/cr_media: BLUETOOTH_CONNECT permission is missing.          ← 未申请蓝牙权限，聊天不用
W/cr_VariationsUtils: Failed reading seed file "...variations_seed_new"  ← 首次启动无 Chrome 变体种子
E/chromium: [ERROR:simple_file_enumerator.cc(21)] opendir .../Code Cache/wasm  ← 首次启动缓存目录未建，二次启动消失
W/HWUI: Failed to initialize 101010-2 format, error = EGL_SUCCESS  ← swiftshader 软件渲染下的正常回退
Choreographer: Skipped N frames / HWUI: Davey! duration=...    ← 软件渲染 + 冷启动，首帧较慢属预期
```

> 说明：`DSWEB` 这个 tag 只出现在 `MainActivity.java:159` 的 `onConsoleMessage` 回调里，即**页面 JS 有 console 输出时才会打印**。本轮一条都没有 → 前端没报 JS 错误（若资源 404 / 脚本抛错，这里会刷屏）。

设备信息：

```
ro.build.version.release = 15
ro.build.version.sdk     = 35
ro.product.cpu.abi       = x86_64
ro.build.fingerprint     = google/sdk_gphone64_x86_64/emu64xa:15/AE3A.240806.043/12960925:userdebug/dev-keys
```

---

## 8. 最终判定

| 检查项 | 结果 | 依据 |
|---|---|---|
| 模拟器启动 | ✅ | `sys.boot_completed=1`，Android 15 / SDK 35 / x86_64 |
| APK 安装 | ✅ | `install -r` → Success，`versionName=1.1.0` |
| App 前台运行 | ✅ | `mCurrentFocus=…MainActivity`，pid 3121 存活 |
| 本地 http 服务（127.0.0.1） | ✅ | 随机端口 **38907**，`GET /` → 200 |
| 官方 demo 首屏渲染 | ✅ | CDP `title='API 使用 demo'`；截图 19 条文本带、深色主题；JS 477 KB / CSS 88 KB 均 200 |
| 有无 `chromium net::ERR` | ✅ 无 | logcat 全文 0 命中 |
| 有无崩溃 | ✅ 无 | 无 FATAL / ANR |

---

## 9. 过程中踩到的两个坑（重要）

1. **第一轮模拟器进程突然消失。**
   首次进入时已有一个 `qemu-system-x86_64` 在跑（占用 3.3 GB，宿主仅剩 1.9 GB 可用），截完第一组图后进程就没了（疑似内存压力被打掉）。之后宿主可用内存回到 5.7 GB，按上面参数重启即稳定。**机器 15 GB、跑模拟器时请留 ≥ 5 GB 空闲。**

2. **APK 在验证途中被重命名，导致 `adb install` 报文件不存在。**
   第一次跑脚本时 `DeepSeek-Mobile-1.0.0.apk` 已被上游重新构建为 `DeepSeek-Mobile-1.1.0.apk`，报错原文：

   ```
   Performing Streamed Install
   adb.exe: failed to stat ...\dist\DeepSeek-Mobile-1.0.0.apk: No such file or directory
   ```

   但当时 App 仍能启动（用的是上一轮 userdata 里已装的 1.0.0）。随后改装 1.1.0 成功。**教训：装 APK 前先 `ls dist/` 确认文件名，别把版本号写死。**

---

## 10. ADB 备忘（本项目常用）

```bash
export PATH="/c/Users/26357/AppData/Local/Android/Sdk/platform-tools:$PATH"
SDK=/c/Users/26357/AppData/Local/Android/Sdk

# 设备
adb devices -l
adb shell getprop sys.boot_completed

# 装机 / 启动
adb install -r <apk>
adb shell am start -W -n com.ds.mobilechat/.MainActivity
adb shell am force-stop com.ds.mobilechat
adb shell pm list packages | grep ds
adb shell dumpsys package com.ds.mobilechat | grep -E "versionName|lastUpdateTime"

# 前台/窗口
adb shell "dumpsys window | grep mCurrentFocus"
adb shell dumpsys activity activities | grep -E "topResumedActivity"

# 截图（务必用 exec-out 抓二进制，不要 shell 重定向）
adb exec-out screencap -p > shot.png
# 或 python 更稳：
#   subprocess.run([ADB,"exec-out","screencap","-p"],capture_output=True).stdout -> 写文件

# UI 树（WebView 内文本拿不到，仅看原生层）
adb shell uiautomator dump /sdcard/ui.xml && adb pull /sdcard/ui.xml .

# 日志
adb logcat -c
adb logcat -d -v time > logcat-full.txt
adb logcat -d --pid $(adb shell pidof com.ds.mobilechat | tr -d '\r')
adb logcat -d -v time | grep -E "DSWEB|AndroidRuntime|chromium|net::ERR"

# 找 App 的随机本地端口（LocalServer 用 ServerSocket(0)）
adb shell netstat -ltn | grep 127.0.0.1
adb forward tcp:18872 tcp:<port> && curl -s http://127.0.0.1:18872/

# WebView 调试（CDP）
adb shell cat /proc/net/unix | grep webview_devtools_remote
adb forward tcp:19222 localabstract:webview_devtools_remote_<pid>
curl -s http://127.0.0.1:19222/json      # 拿 title / url

# 模拟器
$SDK/emulator/emulator.exe -avd dsphone -no-window -no-audio -no-boot-anim \
  -gpu swiftshader_indirect -no-snapshot -memory 2048 -partition-size 3072
```

### 排错速查

| 现象 | 处理 |
|---|---|
| `no devices/emulators found` | 模拟器进程已死：`Get-Process emulator,qemu-system-x86_64` 确认，重启 AVD |
| 启动报锁冲突 | `rm -rf ~/.android/avd/dsphone.avd/*.lock` 后重来 |
| `adb install` 报 stat 失败 | 核对 `dist/*.apk` 实际文件名/版本号 |
| 1876 端口/多实例冲突 | `adb kill-server && adb start-server`，必要时 `-port 5556` |
| 截图全黑 | 加 `-gpu swiftshader_indirect`，避免 `-gpu off` |
| 内存吃紧 | 降 `-memory 1536`，或宿主机先释放内存（本机 15 GB，留 5 GB+） |

---

## 11. 产出文件清单

```
docs/
├── EMULATOR.md                 ← 本文
├── img/
│   ├── emulator-1.png          ← 首屏截图 #1（+8s，146880B）
│   ├── emulator-2.png          ← 首屏截图 #2（+13s，与 #1 逐字节相同）
│   ├── emulator-1-small.png    ← 540x1200 缩略图，方便预览
│   └── emulator-2-small.png
├── logcat-full.txt             ← 全量 logcat（283 KB）
├── logcat-app.txt              ← 仅 App 进程 3121
├── served-index.html           ← 从本地服务实取的 index.html 原文
├── ui.xml                      ← uiautomator 导出（7 节点，仅原生层）
├── emulator-stdout.log         ← 模拟器 stdout（-verbose）
├── emulator-stderr.log         ← 模拟器 stderr
├── verify_run.py               ← 一键：装包→启动→双截图→探端口→抓 logcat
├── analyze_render.py           ← 截图像素结构分析 + WebView CDP 探活
└── run_emulator_check.py       ← 早期粗版检查脚本（被 verify_run.py 取代）
```
