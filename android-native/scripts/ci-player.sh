#!/usr/bin/env bash
# Only on a fresh, disposable emulator. No user accounts or live API needed.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(adb shell getprop ro.kernel.qemu | tr -d '\r') == 1 ]] || { echo 'Emulator required' >&2; exit 1; }
pkg=com.socialnet.mobile
# Transfer the complete APK before PackageManager starts, including on slow emulators.
timeout 400 adb install --no-streaming -g app/build/outputs/apk/debug/app-debug.apk
timeout 400 adb install --no-streaming -g app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
check_phase() {
  local result
  result=$(timeout 420 adb shell am instrument -w -r -e "$1" "$2" "$pkg.test/$pkg.MusicInstrumentation" | tr -d '\r')
  printf '%s\n' "$result"
  grep -Fq "INSTRUMENTATION_RESULT: stream=$3" <<<"$result"
  grep -qx 'INSTRUMENTATION_CODE: -1' <<<"$result"
}
check_phase lyrics true 'PASS: separate lyrics API'
adb shell am force-stop "$pkg"
check_phase livegif true 'PASS LiveGif: Coil and JNI'
adb shell am force-stop "$pkg"
check_phase media3 playback 'PASS Media3 playback:'
# Keep storage intact to test queue position after process death.
adb shell am force-stop "$pkg"
check_phase media3 restore 'PASS Media3 restore:'

if [[ -n "${MAESTRO_BIN:-}" ]]; then
  adb shell am force-stop "$pkg"
  adb shell am start -W -n "$pkg/.MainActivity"
  python3 scripts/check-empty-login.py
  MAESTRO_CLI_NO_ANALYTICS=1 timeout 240 "$MAESTRO_BIN" test .maestro/empty-login.yaml
fi
