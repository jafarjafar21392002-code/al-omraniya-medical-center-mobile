#!/usr/bin/env bash
# Smoke test for the signed APK on an emulator: install, launch, check that the
# process stays alive with no fatal exception, and save a screenshot and the UI tree.
set -euo pipefail
pkg=org.amroniya.medicalcenter
apk=$(ls release/*.apk | head -n1)
mkdir -p emulator
adb wait-for-device
adb install -r "$apk" | tee emulator/install.txt
grep -q Success emulator/install.txt
adb shell dumpsys package "$pkg" | grep -E "versionName|versionCode" | tee emulator/package.txt
adb logcat -c
adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1
sleep 25
adb exec-out screencap -p > emulator/launch.png
adb shell uiautomator dump /sdcard/ui.xml >/dev/null && adb pull /sdcard/ui.xml emulator/ui.xml >/dev/null || true
adb logcat -d > emulator/logcat.txt
pid=$(adb shell pidof "$pkg" || true)
echo "pid: ${pid:-none}" | tee emulator/result.txt
if grep -E "FATAL EXCEPTION|AndroidRuntime: FATAL" emulator/logcat.txt; then echo "crash found" | tee -a emulator/result.txt; exit 1; fi
[ -n "$pid" ] || { echo "app is not running" | tee -a emulator/result.txt; exit 1; }
echo "PASS: installed, launched, running after 25 s, no fatal exception" | tee -a emulator/result.txt
