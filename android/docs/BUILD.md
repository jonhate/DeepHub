# 构建说明（维护者向）

本项目**不用 Gradle**，也没有 Android Studio 工程：只有一个 `AndroidManifest.xml` + 几个 `.java` + `res/` + `assets/`，靠 Android SDK 的命令行工具手工打成 APK。好处是构建极快（几秒）、无依赖下载；代价是所有步骤都要自己串起来，坑不少（见最后一节）。

Web 层与原生层的接口约定在 [BRIDGE.md](BRIDGE.md)，改代码前先读那份。

---

## 1. 环境要求

| 项 | 本机实测值 | 说明 |
|---|---|---|
| JDK | 17，`JAVA_HOME=D:\alj\jdk17\jdk-17.0.19+10` | 编译 + `apksigner`/`keytool` 都需要 |
| Android SDK build-tools | `35.0.0` | `aapt2`、`d8`、`zipalign`、`apksigner` |
| Android platform | `platforms/android-35` | 提供 `android.jar`（代码里叫 `$PLATFORM`） |
| Python | 3.x（本机命令是 `python`，不是 `python3`） | 只用标准库 `zipfile`，把 `classes.dex` 塞进 APK |
| Shell | MSYS bash（Git for Windows 自带） | 脚本必须是 LF 换行 |
| 可选 | `adb` | 装到真机/模拟器上验证 |

约定（下面的命令都以此为准）：

```bash
export JAVA_HOME="D:/alj/jdk17/jdk-17.0.19+10"
export ANDROID_HOME="C:/Users/26357/AppData/Local/Android/Sdk"
BT="$ANDROID_HOME/build-tools/35.0.0"
PLATFORM="$ANDROID_HOME/platforms/android-35/android.jar"
```

工程根目录：`deepseek-mobile/`（下文所有相对路径都相对它）。

---

## 2. 手工流水线（7 步）

```bash
cd deepseek-mobile                     # ★ 必须先进工程根，见坑 ①⑤
rm -rf build && mkdir -p build/classes build/dex build/gen

# 1) 编译资源（把 res/ 编成扁平化的 res.zip）
"$BT/aapt2.exe" compile --dir app/src/main/res -o build/res.zip

# 2) 链接资源 + 生成 R.java（同时把 assets/ 打进 APK）
"$BT/aapt2.exe" link \
  -o build/base.apk \
  -I "$PLATFORM" \
  --manifest app/src/main/AndroidManifest.xml \
  --java build/gen \
  -A app/src/main/assets \
  --auto-add-overlay \
  build/res.zip                       # ★ 资源包必须是最后的“位置参数”，见坑 ③

# 3) 生成源码清单（相对路径！）
{
  find app/src/main/java -name '*.java'
  find build/gen -name '*.java'
} > build/sources.txt

# 4) 编译 Java（注意 -source/-target 8，见坑 ②）
"$JAVA_HOME/bin/javac.exe" -encoding UTF-8 -source 8 -target 8 \
  -bootclasspath "$PLATFORM" -classpath "$PLATFORM" \
  -d build/classes @build/sources.txt

# 5) 编 dex
find build/classes -name '*.class' > build/classes.txt
"$BT/d8.bat" --release --min-api 24 --lib "$PLATFORM" \
  --output build/dex @build/classes.txt

# 6) 把 classes.dex 塞进 base.apk（aapt2 link 不会自己加 dex）
python - <<'PY'
import zipfile, shutil
src, dst = 'build/base.apk', 'build/app-unsigned.apk'
shutil.copyfile(src, dst)
with zipfile.ZipFile(dst, 'a', zipfile.ZIP_DEFLATED) as z:
    z.write('build/dex/classes.dex', 'classes.dex')
PY

# 7) 对齐 + 签名
"$BT/zipalign.exe" -f -p 4 build/app-unsigned.apk build/app-aligned.apk
"$BT/apksigner.bat" sign \
  --ks dist/ds-release.keystore --ks-pass pass:<REDACTED> --ks-key-alias dsmobile \
  --v1 --v2 \
  --out dist/DeepSeek-Mobile-1.0.0.apk build/app-aligned.apk
```

产物：`dist/DeepSeek-Mobile-1.0.0.apk`（外加 `.idsig`，apksigner 顺手生成，可删）。

签名材料（**不要提交到公开仓库，也不要外传**）：

| 项 | 值 |
|---|---|
| keystore | `dist/ds-release.keystore`（PKCS12） |
| storepass | `<REDACTED>` |
| alias | `dsmobile` |
| 算法 | RSA 2048 / SHA256withRSA |

---

## 3. 一键重建

```bash
cd deepseek-mobile
bash tools/build.sh
```

`tools/build.sh` 就是把上面 7 步串起来，另外做了几件事：清 `build/`、自动探测 `JAVA_HOME`/`ANDROID_HOME`、keystore 不存在时用 `keytool` 自动生成、结束前跑一次 `apksigner verify`。

> 若仓库里暂时看不到 `tools/build.sh`（比如还没提交），按第 2 节手工执行同样的 7 步即可，产物完全等价。`tools/selftest.sh` 是自检脚本，和打包无耦合。

打包后建议至少对产物做一次机械核对（把 `<apk>` 换成实际路径）：

```bash
"$BT/aapt.exe" dump badging <apk> | head -12
"$BT/apksigner.bat" verify --print-certs <apk>
python -c "import zipfile;print(len(zipfile.ZipFile('<apk>').namelist()))"
```

审计口径与验收清单见 [AUDIT.md](AUDIT.md)。

---

## 4. 如何换签名

删掉旧 keystore 再跑脚本，会自动重新生成（证书 DN 固定为 `CN=DeepSeek Mobile, OU=Personal, O=DS, L=Local, ST=NA, C=CN`）：

```bash
rm dist/ds-release.keystore
bash tools/build.sh
```

注意后果：

- **签名一换，就不能覆盖升级了**——手机上已装的旧版（旧证书）必须先卸载再装新版，否则报 `INSTALL_FAILED_UPDATE_INCOMPATIBLE`。
- 想让多个设备/多台机器打出来的包能互相覆盖升级，就把 `dist/ds-release.keystore` 备份好，谁构建都用它。keystore 丢了等于永久失去这个包名的升级能力。
- 真上架（Google Play / 应用商店）必须换成正规签发的证书，自签只能自己侧载。

---

## 5. 已踩的坑（都真踩过，别重犯）

**① javac 的 `@文件` 参数不会做 MSYS 路径转换**
清单里写 `/c/Users/26357/...` 这种 POSIX 路径，javac 原样拿到 `\c\Users\...`，直接报"找不到文件: \c\Users\..."。
→ 解决：**先 `cd` 到工程根，清单里只写相对路径**（`app/src/main/java/...`）。别在 `@` 清单里用绝对路径，也别指望 `cygpath` 能救所有情况。

**② JDK 17 下 `-source/-target 11` 不允许再配 `-bootclasspath`**
JDK 9+ 认为 11 就是"当前平台"，`-bootclasspath` 与 `--release` 冲突，javac 直接拒绝。
→ 解决：降到 `-source 8 -target 8`，这时才允许用 `-bootclasspath "$PLATFORM"` 指向 `android.jar`。这也是为什么全项目只能用 Java 8 语法（别写 `var`、别用 records）。

**③ aapt2 link 的参数位置不能错**
把编译好的资源写成 `-R res.zip`，或者加 `--no-version-vectors`，aapt2 往往**不报错，只是静默打印帮助文本**然后什么都不做（退出码还可能是 0）。
→ 解决：资源包作为**最后一个位置参数**（`... build/res.zip`），不要加 `-R`；`--auto-add-overlay` 可以留。判断成功的方法很简单：`build/base.apk` 存在且 > 50 KB。

**④ 脚本必须是 LF 换行**
用 CRLF 保存 `.sh`，行尾 `\` 续行会失效（变成 `\r` + 换行），一条长命令被拆断，aapt2 就报 `missing required flag -o`（因为 `-o build/base.apk` 被当成下一条命令了）。
→ 解决：`.gitattributes` 里给 `*.sh text eol=lf`；或者 `sed -i 's/\r$//' tools/build.sh`。

**⑤ 脚本开头必须 `cd` 到 app 目录/工程根**
不 `cd` 就直接跑，相对路径 `build/res.zip`、`app/src/main/...` 全部按"当前工作目录"解析，找不到就报 `error: failed to load ...` 或 `does not exist`。
→ 解决：脚本第一行干活前先定位自身目录再 `cd`：

```bash
cd "$(dirname "$0")/.."   # 脚本在 tools/ 下，退回工程根
```

**⑥ 其它顺手记一笔**
- `aapt2 link` 不打包 dex，`classes.dex` 必须自己用 `zipfile` 追加；追加时的条目名必须是 **`classes.dex` 且位于包根**。
- `zipalign` 必须在 `apksigner sign` **之前**；先签名再对齐会把 v2 签名块位置搞坏。
- 本机 `python3` 不存在（只有 `python`），脚本里别写死 `python3`。
- `aapt2.exe`/`apksigner.bat`/`d8.bat` 后缀在 MSYS 下不能省（`aapt2` 不带 `.exe` 有时能跑，`.bat` 不带则一定失败）。
