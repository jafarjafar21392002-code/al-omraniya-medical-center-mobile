#!/usr/bin/env bash
# Run only after authorizing the private remote, pushing the verified tag and checking the APK.
set -euo pipefail
# Verify the release artifact locally before contacting GitHub.
tools="$ANDROID_HOME/build-tools/37.0.0"
apk=release/Al-Amroniya.apk
report=$("$tools/apksigner" verify --verbose --print-certs "$apk")
if grep -qi 'CN=Android Debug' <<<"$report"; then exit 1; fi
expected=${AMRONIYA_CERT_SHA256:?Supply the verified public certificate fingerprint}
[[ "$expected" =~ ^[[:xdigit:]]{64}$ ]] || { echo "Invalid certificate fingerprint" >&2; exit 1; }
grep -q '^Number of signers: 1$' <<<"$report"
grep -q '^Verified using v2 scheme .*: true$' <<<"$report"
# Build Tools 37 uses "V3.0 Signer:" in place of the older "Signer #1".
fingerprint=$(awk '/certificate SHA-256 digest:/ { print tolower($NF) }' <<<"$report" | sort -u)
[[ "$fingerprint" == "${expected,,}" ]] || { echo "Signing certificate mismatch" >&2; exit 1; }
"$tools/zipalign" -c -P 16 4 "$apk"
python3 scripts/verify-apk.py "$apk"
if [[ "${1:-}" == "--verify-only" ]]; then
  echo "Release signing certificate and APK checks passed"
  exit 0
fi
repo="${1:?Pass jafarjafar21392002-code/al-amroniya-medical-center-v4}"
[[ "$repo" == "jafarjafar21392002-code/al-amroniya-medical-center-v4" ]]
[[ "$(gh repo view "$repo" --json visibility --jq .visibility)" == PRIVATE ]]
[[ "$(git rev-parse HEAD)" == "$(git rev-parse 'v1.0.0^{commit}')" ]]
[[ "$(git rev-parse HEAD)" == "$(git rev-parse main)" ]]
[[ "$(gh api "repos/$repo/commits/v1.0.0" --jq .sha)" == "$(git rev-parse HEAD)" ]]
python3 scripts/package-source.py
(cd release && sha256sum Al-Amroniya.apk al-amroniya-final.zip > SHA256SUMS)
gh release create v1.0.0 --repo "$repo" --verify-tag --draft --title 'v1.0.0' --notes-file docs/RELEASE-STATUS.md "$apk" release/al-amroniya-final.zip release/SHA256SUMS
