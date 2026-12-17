#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${ANDROID_HOME:?Set ANDROID_HOME}"
: "${AMRONIYA_KEYSTORE:?Set AMRONIYA_KEYSTORE outside the checkout}"
: "${AMRONIYA_STORE_PASSWORD:?Provide the signing password via a protected environment}"
: "${AMRONIYA_KEY_ALIAS:?Set AMRONIYA_KEY_ALIAS}"
tools="$ANDROID_HOME/build-tools/37.0.0"
input=${1:-mobile/android/app/build/outputs/apk/release/app-release-unsigned.apk}
output=${2:-release/Al-Amroniya.apk}
mkdir -p "$(dirname "$output")"
scratch=$(mktemp -d)
trap 'rm -f "$scratch/aligned.apk" "$scratch/signed.apk" "$scratch/signed.apk.idsig"; rmdir "$scratch"' EXIT
"$tools/zipalign" -P 16 -f 4 "$input" "$scratch/aligned.apk"
"$tools/apksigner" sign --ks "$AMRONIYA_KEYSTORE" --ks-key-alias "$AMRONIYA_KEY_ALIAS" --ks-pass env:AMRONIYA_STORE_PASSWORD --key-pass env:AMRONIYA_STORE_PASSWORD --v4-signing-enabled false --out "$scratch/signed.apk" "$scratch/aligned.apk"
report=$("$tools/apksigner" verify --verbose --print-certs "$scratch/signed.apk")
printf '%s\n' "$report"
if grep -qi 'CN=Android Debug' <<<"$report"; then exit 1; fi
grep -q 'Verified using v2 scheme .*: true' <<<"$report"
"$tools/zipalign" -c -P 16 4 "$scratch/signed.apk"
"$tools/aapt" dump badging "$scratch/signed.apk" | grep -E "^(package:|sdkVersion:|targetSdkVersion:|native-code:|launchable-activity:)"
python3 scripts/verify-apk.py "$scratch/signed.apk"
cp "$scratch/signed.apk" "$output"
sha256sum "$output"
