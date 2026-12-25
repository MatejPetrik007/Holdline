#!/usr/bin/env bash
# Starts an Android emulator, goes through the app on it with the demo unit and leaves pictures in
# app/flutter/build/pictures. Used by CI; needs Flutter, the Android SDK and KVM.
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
