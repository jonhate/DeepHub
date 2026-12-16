#!/usr/bin/env bash
# DeepSeek 手机版 —— 手工 APK 构建（aapt2 + javac + d8 + zipalign + apksigner），不依赖 Gradle。
set -euo pipefail

ROOT="${DH_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
APP="${DH_APP:-$ROOT}"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/AppData/Local/Android/Sdk}}"
BT="$SDK/build-tools/35.0.0"
PLATFORM="$SDK/platforms/android-35/android.jar"
JAVA_HOME="${JAVA_HOME:?set JAVA_HOME to a JDK 17}"
JAVAC="$JAVA_HOME/bin/javac"
JAR="$JAVA_HOME/bin/jar"
KEYTOOL="$JAVA_HOME/bin/keytool"
OUT="$APP/build"
RES="$APP/app/src/main/res"
SRC="$APP/app/src/main/java"
MANIFEST="$APP/app/src/main/AndroidManifest.xml"
ASSETS="$APP/app/src/main/assets"
DIST="$APP/dist"
KS="$DIST/ds-release.keystore"
KS_PASS="${DH_SIGN_PASS:?set DH_SIGN_PASS to the keystore password}"
ALIAS="dsmobile"
VERSION="${DH_VERSION:-1.1.4}"

cd "$APP"
echo "==> clean"; rm -rf "$OUT"; mkdir -p "$OUT/gen" "$OUT/classes" "$OUT/dex" "$DIST"

echo "==> aapt2 compile"
"$BT/aapt2.exe" compile --dir "$RES" -o "$OUT/res.zip"

echo "==> aapt2 link"
"$BT/aapt2.exe" link \
  -o build/base.apk \
  -I "$PLATFORM" \
  --manifest "$MANIFEST" \
  --java build/gen \
  -A "$ASSETS" \
  --auto-add-overlay \
  build/res.zip
if [ ! -f build/base.apk ]; then echo "!! link 失败"; exit 1; fi
echo "   base.apk $(stat -c%s build/base.apk) bytes"

echo "==> javac"
find app/src/main/java -name '*.java' > build/sources.txt
find build/gen -name '*.java' >> build/sources.txt
set +e
"$JAVAC" -encoding UTF-8 -source 8 -target 8 -nowarn -Xlint:none \
  -bootclasspath "$PLATFORM" -classpath "$PLATFORM" \
  -d build/classes @build/sources.txt 2>&1 | grep -v -E "bootstrap class path|options were also specified|deprecat" 
rc=$?
set -e
if [ ! -d "$APP/build/classes/com/ds/mobilechat" ]; then echo "!! javac 失败"; exit 1; fi
echo "   classes: $(find build/classes -name '*.class' | wc -l)"

echo "==> d8"
find build/classes -name '*.class' > build/classes.txt
"$BT/d8.bat" --release --min-api 24 --lib "$PLATFORM" --output build/dex @build/classes.txt
ls -la build/dex

echo "==> 打包 dex 进 apk"
python - "build/base.apk" "build/dex/classes.dex" "build/app-unsigned.apk" <<'PY'
import sys, zipfile, shutil
src, dex, dst = sys.argv[1], sys.argv[2], sys.argv[3]
shutil.copyfile(src, dst)
with zipfile.ZipFile(dst, "a", zipfile.ZIP_DEFLATED) as z:
    z.write(dex, "classes.dex")
print("packed", dst)
PY

echo "==> zipalign"
"$BT/zipalign.exe" -f -p 4 build/app-unsigned.apk build/app-aligned.apk

echo "==> keystore"
if [ ! -f "$KS" ]; then
  "$KEYTOOL" -genkeypair -v -keystore "$KS" -alias "$ALIAS" \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$KS_PASS" -keypass "$KS_PASS" \
    -dname "CN=DeepSeek Mobile, OU=Personal, O=DS, L=Local, S=NA, C=CN" 2>&1 | tail -3
fi

echo "==> apksigner sign"
"$BT/apksigner.bat" sign --ks "$KS" --ks-key-alias "$ALIAS" \
  --ks-pass "pass:$KS_PASS" --key-pass "pass:$KS_PASS" \
  --v1-signing-enabled true --v2-signing-enabled true \
  --out "$DIST/deephub-$VERSION.apk" build/app-aligned.apk

echo "==> verify"
"$BT/apksigner.bat" verify --print-certs "$DIST/deephub-$VERSION.apk" | head -6
"$BT/aapt.exe" dump badging "$DIST/deephub-$VERSION.apk" | head -12
ls -la "$DIST"
