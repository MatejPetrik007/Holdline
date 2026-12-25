#!/usr/bin/env bash
# Starts an emulator, runs the UI test with the demo unit and fetches its pictures to
# app/android/app/build/pictures. Used by CI; needs the Android SDK and KVM.
# SPDX-License-Identifier: GPL-3.0-only
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
export ANDROID_HOME="${ANDROID_HOME:?}"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
# avdmanager and the emulator do not agree on a default folder everywhere.
export ANDROID_AVD_HOME="${ANDROID_AVD_HOME:-$HOME/.android/avd}"
mkdir -p "$ANDROID_AVD_HOME"
image="system-images;android-34;default;x86_64"
if [ -e /dev/kvm ] && [ ! -w /dev/kvm ]; then sudo chmod 666 /dev/kvm; fi
yes | sdkmanager --install "$image" emulator platform-tools > /dev/null || true
echo no | avdmanager create avd --force --name holdline --package "$image" --device pixel_6 > /dev/null
emulator -avd holdline -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect > /tmp/emulator.log 2>&1 &
trap 'result=$?; [ $result = 0 ] || tail -40 /tmp/emulator.log; adb emu kill > /dev/null 2>&1 || true; exit $result' EXIT
timeout 300 adb wait-for-device
timeout 300 bash -c 'until [ "$(adb shell getprop sys.boot_completed 2> /dev/null | tr -d "\r")" = 1 ]; do sleep 2; done'
for scale in window_animation_scale transition_animation_scale animator_duration_scale; do adb shell settings put global "$scale" 0; done
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell cmd locale set-app-locales cz.holdline.app --locales cs
[ -z "${NIGHT:-}" ] || adb shell cmd uimode night yes
adb shell am instrument -w cz.holdline.app.test/androidx.test.runner.AndroidJUnitRunner | tee /tmp/ui-test.log
mkdir -p app/build/pictures
adb pull /sdcard/Android/data/cz.holdline.app/files/pictures/. app/build/pictures || true
grep -q '^OK (' /tmp/ui-test.log
