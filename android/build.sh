#!/usr/bin/env bash
# Builds the release APK without Gradle: aapt2 -> javac -> d8 -> zipalign -> apksigner.
cd "$(dirname "$0")" || exit 1
JAVA_HOME="${JAVA_HOME:-/workspace/tools/jdk-17.0.21.1+2}"
ANDROID_HOME="${ANDROID_HOME:-/workspace/tools/android-sdk}"
PATH="$JAVA_HOME/bin:$PATH"
BT="$ANDROID_HOME/build-tools/34.0.0"
PLATFORM="$ANDROID_HOME/platforms/android-34/android.jar"
KS="${SV_KEYSTORE:-/workspace/sv-secrets/silent-vector-release.jks}"
PASSFILE="${SV_PASSFILE:-/workspace/sv-secrets/apksigner.pass}"
VERSION="2.0"
CODE="2"
DIST="$(pwd)/../dist"
OUT="build"

rm -rf "$OUT"
mkdir -p "$OUT/gen" "$OUT/classes" "$OUT/dex" "$DIST"

echo "== resources"
"$BT/aapt2" compile --dir res -o "$OUT/res.zip" || exit 1
"$BT/aapt2" link -o "$OUT/base.apk" -I "$PLATFORM" \
  --manifest AndroidManifest.xml -R "$OUT/res.zip" --java "$OUT/gen" \
  --min-sdk-version 24 --target-sdk-version 34 \
  --version-code "$CODE" --version-name "$VERSION" --auto-add-overlay || exit 1

echo "== java"
javac -classpath "$PLATFORM" -d "$OUT/classes" \
  $(find src "$OUT/gen" -name '*.java') || exit 1

echo "== dex"
"$BT/d8" --lib "$PLATFORM" --min-api 24 --output "$OUT/dex" \
  $(find "$OUT/classes" -name '*.class') || exit 1

echo "== package"
python3 - "$OUT" <<'PY' || exit 1
import os, sys, zipfile
out = sys.argv[1]
with zipfile.ZipFile(os.path.join(out, 'base.apk')) as zin, \
     zipfile.ZipFile(os.path.join(out, 'unsigned.apk'), 'w') as zout:
    for item in zin.infolist():
        zout.writestr(item, zin.read(item.filename))
    zout.write(os.path.join(out, 'dex', 'classes.dex'), 'classes.dex', zipfile.ZIP_DEFLATED)
    for root, _, files in os.walk('assets'):
        for f in sorted(files):
            p = os.path.join(root, f)
            zout.write(p, p, zipfile.ZIP_DEFLATED)
PY

echo "== align"
"$BT/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk" || exit 1

echo "== sign"
APK="$DIST/SilentVector-Android-v$VERSION.apk"
"$BT/apksigner" sign --ks "$KS" --ks-key-alias silent-vector \
  --ks-pass "file:$PASSFILE" --min-sdk-version 24 \
  --out "$APK" "$OUT/aligned.apk" || exit 1
"$BT/apksigner" verify --print-certs "$APK" | head -4
ls -lh "$APK"
