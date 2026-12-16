#!/usr/bin/env bash
# 生成 mock 版 APK：把官方 demo 里硬编码的 https://api.deepseek.com 换成 http://127.0.0.1:18081，
# 用于在设备上端到端验证流式聊天链路（不需要真 key）。发布版仍由 build.sh 产出。
set -euo pipefail
ROOT="${DH_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
APP="${DH_APP:-$ROOT}"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/AppData/Local/Android/Sdk}}"
BT="$SDK/build-tools/35.0.0"
PLATFORM="$SDK/platforms/android-35/android.jar"
JAVA_HOME="${JAVA_HOME:?set JAVA_HOME to a JDK 17}"
JAVAC="$JAVA_HOME/bin/javac"; KEYTOOL="$JAVA_HOME/bin/keytool"
OUT="$APP/build"; RES="$APP/app/src/main/res"; MANIFEST="$APP/app/src/main/AndroidManifest.xml"
ASSETS_REAL="$APP/app/src/main/assets"; ASSETS="$OUT/mockassets"
DIST="$APP/dist"; KS="$DIST/ds-release.keystore"; KS_PASS="${DH_SIGN_PASS:?set DH_SIGN_PASS to the keystore password}"; ALIAS="dsmobile"
VERSION="1.1.2-mock"
cd "$APP"
echo "==> clean"; rm -rf "$OUT"; mkdir -p "$OUT/gen" "$OUT/classes" "$OUT/dex" "$DIST"
echo "==> 准备 mock 资产"
cp -r "$ASSETS_REAL" "$ASSETS"
# 只替换 demo 里那一个基址字面量，其余字节保持官方原样
python - "$ASSETS/demo/static/js/main.4fc5bb07.js" <<'PY'
import sys,io
p=sys.argv[1]
b=open(p,'rb').read()
old=b'https://api.deepseek.com'; new=b'http://127.0.0.1:18081'
n=b.count(old)
b=b.replace(old,new)
open(p,'wb').write(b)
print("   replaced",n,"occurrence(s)")
PY
grep -c "127.0.0.1:18081" "$ASSETS/demo/static/js/main.4fc5bb07.js" || true
echo "==> aapt2 compile"
"$BT/aapt2.exe" compile --dir "$RES" -o "$OUT/res.zip"
echo "==> aapt2 link"
"$BT/aapt2.exe" link -o build/base.apk -I "$PLATFORM" --manifest "$MANIFEST" \
  --java build/gen -A "$ASSETS" --auto-add-overlay build/res.zip
echo "   base.apk $(stat -c%s build/base.apk) bytes"
echo "==> javac"
find app/src/main/java -name '*.java' > build/sources.txt
find build/gen -name '*.java' >> build/sources.txt
set +e
"$JAVAC" -encoding UTF-8 -source 8 -target 8 -nowarn -Xlint:none -bootclasspath "$PLATFORM" \
  -classpath "$PLATFORM" -d build/classes @build/sources.txt 2>&1 | grep -v -E "bootstrap class path|options were also specified|deprecat"
set -e
[ -d "$APP/build/classes/com/ds/mobilechat" ] || { echo "!! javac 失败"; exit 1; }
echo "==> d8"
find build/classes -name '*.class' > build/classes.txt
"$BT/d8.bat" --release --min-api 24 --lib "$PLATFORM" --output build/dex @build/classes.txt >/dev/null
python - "build/base.apk" "build/dex/classes.dex" "build/app-unsigned.apk" <<'PY'
import sys,zipfile,shutil
src,dex,dst=sys.argv[1],sys.argv[2],sys.argv[3]
shutil.copyfile(src,dst)
with zipfile.ZipFile(dst,"a",zipfile.ZIP_DEFLATED) as z: z.write(dex,"classes.dex")
print("   packed",dst)
PY
echo "==> zipalign"
"$BT/zipalign.exe" -f -p 4 build/app-unsigned.apk build/app-aligned.apk
echo "==> sign"
"$BT/apksigner.bat" sign --ks "$KS" --ks-key-alias "$ALIAS" --ks-pass "pass:$KS_PASS" \
  --key-pass "pass:$KS_PASS" --v1-signing-enabled true --v2-signing-enabled true \
  --out "$DIST/DeepSeek-Mobile-$VERSION.apk" build/app-aligned.apk
ls -la "$DIST/DeepSeek-Mobile-$VERSION.apk"
