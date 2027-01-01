#!/usr/bin/env bash
# Starts an Android emulator, goes through the app on it with the demo unit and leaves pictures in
# app/flutter/build/pictures. Used by CI; needs Flutter, the Android SDK and KVM.
# RELEASE_APK=<file> then starts that release build as well. It has to be signed, with any key.
# SPDX-License-Identifier: GPL-3.0-only
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
export PATH="${ANDROID_HOME:?}/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
# avdmanager and the emulator do not agree on a default folder everywhere.
export ANDROID_AVD_HOME="${ANDROID_AVD_HOME:-$HOME/.android/avd}"
mkdir -p "$ANDROID_AVD_HOME" build
image="system-images;android-34;default;x86_64"
if [ -e /dev/kvm ] && [ ! -w /dev/kvm ]; then sudo chmod 666 /dev/kvm; fi
yes | sdkmanager --install "$image" emulator platform-tools > /dev/null || true
echo no | avdmanager create avd --force --name holdline-flutter --package "$image" --device pixel_6 > /dev/null
emulator -avd holdline-flutter -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect > build/emulator.log 2>&1 &
trap 'result=$?; [ $result = 0 ] || tail -40 build/emulator.log; adb emu kill > /dev/null 2>&1 || true; exit $result' EXIT
timeout 300 adb wait-for-device
timeout 300 bash -c 'until [ "$(adb shell getprop sys.boot_completed 2> /dev/null | tr -d "\r")" = 1 ]; do sleep 2; done'
# With the permissions granted, the test also starts a real search.
flutter build apk --debug --target=integration_test/app_test.dart
apk=build/app/outputs/flutter-apk/app-debug.apk
adb install -g "$apk"
flutter drive --driver=test_driver/integration_test.dart --use-application-binary="$apk" -d emulator-5554
[ -n "${RELEASE_APK:-}" ] || exit 0

# A release build is compiled and shrunk in another way, and the test above cannot drive it. So look at it from outside.
# Waits for a text and prints where on the screen it is.
find_text() {
  for _ in $(seq 30); do
    if adb exec-out uiautomator dump /dev/tty 2> /dev/null | python3 -c '
import re, sys
for node in re.findall(r"<node [^>]*>", sys.stdin.read()):
    if sys.argv[1] in node:
        x1, y1, x2, y2 = map(int, re.search(r"bounds=.\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node).groups())
        sys.exit(print((x1 + x2) // 2, (y1 + y2) // 2))
sys.exit(1)' "$1"; then return; fi
    sleep 2
  done
  echo "not on the screen: $1" >&2
  return 1
}
tap() {
  local at
  at="$(find_text "$1")"
  # shellcheck disable=SC2086
  adb shell input tap $at
}
adb uninstall cz.holdline.app > /dev/null 2>&1 || true # one with another key would be in the way
adb install "$RELEASE_APK"
adb logcat -c
start="adb shell am start -W -n cz.holdline.app/.MainActivity"
$start
tap "Try it without a unit"
find_text "No real unit is connected"
tap "Tab 4 of 4" # Settings
tap "Slovenčina"
find_text "Jazyk aplikácie"
adb shell am force-stop cz.holdline.app
$start
find_text "Vyskúšať bez jednotky" # the language is still there
tap "Slovenčina" # the button on the first page
tap "English"
find_text "App language"
tap "Tab 1 of 4"
tap "Find the unit"
find_text "nearby devices" # Android asks for the permission: the Bluetooth plugin has survived the shrinking
if adb logcat -d | grep -A 20 -F "FATAL EXCEPTION"; then exit 1; fi
echo "the release build starts, shows the demo unit, keeps its language and asks for Bluetooth"
