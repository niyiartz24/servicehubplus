#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
npm run build
BT="${BUILD_TOOLS:-${ANDROID_HOME:?}/build-tools/35.0.0}"
gradle --no-daemon -p android :app:assembleRelease
mkdir -p dist
key="${TEST_KEY:-$HOME/.android/hub-test.jks}"
mkdir -p "$(dirname "$key")"
if [[ ! -e "$key" ]]; then
 keytool -genkeypair -keyalg RSA -keysize 3072 -validity 3650 -alias prototype -dname "CN=ServiceHubPlus Local Test" -keystore "$key" -storepass android -keypass android
fi
apk=dist/ServiceHubPlus-v0.4.0.apk
"$BT/apksigner" sign --ks "$key" --ks-pass pass:android --out "$apk" android/app/build/outputs/apk/release/app-release-unsigned.apk
"$BT/apksigner" verify --verbose "$apk"
"$BT/aapt" dump badging "$apk"
