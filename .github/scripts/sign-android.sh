#!/usr/bin/env bash
set -euo pipefail

: "${ANDROID_HOME:?}" "${BUILD_TOOLS_VERSION:?}" "${RUNNER_TEMP:?}"
: "${ANDROID_KEYSTORE_BASE64:?}" "${ANDROID_KEYSTORE_PASSWORD:?}"
: "${ANDROID_KEY_ALIAS:?}" "${ANDROID_KEY_PASSWORD:?}"

tools="$ANDROID_HOME/build-tools/$BUILD_TOOLS_VERSION"
expected_version=$(node -p "const c = require('./src-tauri/tauri.ci.conf.json'); c.version ?? require('./src-tauri/tauri.conf.json').version")
expected_code=$(node -p "require('./src-tauri/tauri.ci.conf.json').bundle.android.versionCode")
keystore=$(mktemp "$RUNNER_TEMP/recuscan-keystore.XXXXXX")
trap 'rm -f "$keystore"' EXIT
chmod 600 "$keystore"
printf '%s' "$ANDROID_KEYSTORE_BASE64" | base64 --decode > "$keystore"
mkdir -p release

# Sign after Gradle builds: the generated Android project stays disposable.
for entry in arm64-v8a:arm64 armeabi-v7a:arm; do
  abi=${entry%%:*}
  flavor=${entry##*:}
  mapfile -t apks < <(find src-tauri/gen/android/app/build/outputs/apk -type f -path "*/$flavor/release/*" -name '*.apk')
  if [[ ${#apks[@]} -ne 1 ]]; then
    echo "::error::Expected one release APK for $abi, found ${#apks[@]}"
    exit 1
  fi
  output="release/RecuScan-$abi.apk"
  "$tools/zipalign" -P 16 -f 4 "${apks[0]}" "$output"
  "$tools/apksigner" sign --ks "$keystore" \
    --ks-key-alias "$ANDROID_KEY_ALIAS" \
    --ks-pass env:ANDROID_KEYSTORE_PASSWORD --key-pass env:ANDROID_KEY_PASSWORD \
    "$output"
  "$tools/apksigner" verify --verbose "$output"
  "$tools/zipalign" -c -P 16 4 "$output"
  # Check the compiled manifest, not just the generated XML or Gradle config.
  package_info=$("$tools/aapt" dump badging "$output" | grep '^package:')
  if [[ "$package_info" != *"versionName='$expected_version'"* ||
        "$package_info" != *"versionCode='$expected_code'"* ]]; then
    echo "::error::Unexpected or missing version metadata in $output: $package_info"
    exit 1
  fi
  echo "$output: $package_info"
done

# apksigner may create sidecar .idsig files; only publish APKs and checksums.
cd release
sha256sum ./*.apk > SHA256SUMS.txt
rm -f -- ./*.idsig
