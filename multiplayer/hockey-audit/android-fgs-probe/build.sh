#!/bin/bash
# Builds the probe APK without Gradle: javac -> d8 -> aapt2 -> zipalign -> apksigner (separate debug key).
set -euo pipefail
cd "$(dirname "$0")"
TC=${HOJA_TC:-$HOME/클로드/hoja-integration/toolchains}; BT=$TC/android-sdk/build-tools/36.0.0; JAR=$TC/android-sdk/platforms/android-36/android.jar
export JAVA_HOME=$TC/jdk/Contents/Home PATH=$TC/jdk/Contents/Home/bin:$PATH
G=../goja-bench; OUT=${OUT:-build}; rm -rf $OUT; mkdir -p $OUT/classes $OUT/apk/lib/arm64-v8a $OUT/assets
( cd $G && GOOS=android GOARCH=arm64 CGO_ENABLED=0 GOPROXY=off GOFLAGS=-mod=mod GOMODCACHE=$HOME/go/pkg/mod GOTOOLCHAIN=local $TC/go/bin/go build -trimpath -o ../android-fgs-probe/$OUT/apk/lib/arm64-v8a/libfieldprobe.so . )
cp $G/hockey-bench.js $OUT/assets/
javac -source 17 -target 17 -cp $JAR -d $OUT/classes $(find src -name '*.java') 2>&1 | grep -v "^warning\|^1 warning" || true
$BT/d8 --lib $JAR --min-api 26 --output $OUT/apk $(find $OUT/classes -name '*.class')
$BT/aapt2 link -I $JAR --manifest AndroidManifest.xml --min-sdk-version 26 --target-sdk-version 36 --version-code 1 --version-name 0.1-fgs -A $OUT/assets -o $OUT/unsigned.apk
( cd $OUT/apk && zip -qr ../unsigned.apk classes.dex lib )
$BT/zipalign -P 16 -f 4 $OUT/unsigned.apk $OUT/aligned.apk
KS=${KEYSTORE:-$HOME/.hoja-fgsprobe-debug.keystore}
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass android -keypass android -alias probe -keyalg EC -groupname secp256r1 -validity 3650 -dname "CN=HOJA FGS probe debug" >/dev/null 2>&1
$BT/apksigner sign --ks "$KS" --ks-pass pass:android --ks-key-alias probe --out $OUT/hoja-fgs-probe-0.1.apk $OUT/aligned.apk
$BT/apksigner verify $OUT/hoja-fgs-probe-0.1.apk && shasum -a 256 $OUT/hoja-fgs-probe-0.1.apk
