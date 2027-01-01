#!/usr/bin/env bash
# Signs a small app like a release (sign-release.sh) and tries on an emulator which updates a phone takes after it.
# The keys are made for this test. Used by CI; needs Java 24, the Android SDK with the build-tools 37, and KVM.
# SPDX-License-Identifier: GPL-3.0-only
#
#   app/flutter/signature-test.sh 37.0      # the version of Android as the SDK calls it
set -euo pipefail
android="${1:?usage: signature-test.sh <version of Android, such as 36 or 37.0>}"
cd "$(dirname "${BASH_SOURCE[0]}")"
if [ -n "${JAVA_HOME_25_X64:-}" ]; then export JAVA_HOME="$JAVA_HOME_25_X64" PATH="$JAVA_HOME_25_X64/bin:$PATH"; fi
tools="$(ls -d "${ANDROID_HOME:?}"/build-tools/* | sort -V | tail -1)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

export ANDROID_KEYSTORE_PASSWORD=only-for-this-test
new_key() { # <keystore> <alias> <algorithm>
  keytool -genkeypair -keystore "$work/$1" -storetype PKCS12 -storepass:env ANDROID_KEYSTORE_PASSWORD -alias "$2" \
    -validity 10000 -dname "CN=Holdline test" "${@:3}"
}
sign_alone() { # <keystore> <alias> <signed.apk>
  "$tools/apksigner" sign --ks "$work/$1" --ks-pass env:ANDROID_KEYSTORE_PASSWORD --ks-key-alias "$2" \
    --v4-signing-enabled false --out "$work/$3" "$work/app.apk"
}
sign_release() { # <keystore> <keystore with the expected fingerprints> <signed.apk>
  ANDROID_CERT_SHA512="$(for alias in holdline hybrid-classical hybrid-pqc; do
    keytool -exportcert -keystore "$work/$2" -storepass:env ANDROID_KEYSTORE_PASSWORD -alias "$alias" | sha512sum
  done)" \
    ./sign-release.sh "$work/$1" "$work/once.apk" "$work/$3"
}

# An app without code is enough. It comes with a one-time key, like the build that release.yml signs.
echo '<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="cz.holdline.signature">
  <application android:hasCode="false" />
</manifest>' > "$work/AndroidManifest.xml"
"$tools/aapt2" link --manifest "$work/AndroidManifest.xml" -I "$ANDROID_HOME/platforms/android-36/android.jar" \
  --min-sdk-version 26 --target-sdk-version 36 --version-code 1 --version-name 1 -o "$work/linked.apk"
"$tools/zipalign" 4 "$work/linked.apk" "$work/app.apk"
new_key once once -keyalg EC -groupname secp256r1
sign_alone once once once.apk

new_key ours holdline -keyalg EC -groupname secp384r1
new_key ours hybrid-classical -keyalg EC -groupname secp384r1
new_key ours hybrid-pqc -keyalg ML-DSA-65
sign_release ours ours first.apk
sign_release ours ours update.apk
# Somebody with a quantum computer has worked out both classical keys, but not the post-quantum one.
cp "$work/ours" "$work/broken"
keytool -delete -keystore "$work/broken" -storepass:env ANDROID_KEYSTORE_PASSWORD -alias hybrid-pqc
new_key broken hybrid-pqc -keyalg ML-DSA-65
sign_alone broken holdline forged-old.apk
sign_release broken broken forged-pair.apk
if sign_release broken ours wrong.apk; then echo "a wrong key was not noticed" >&2; exit 1; fi

export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
# avdmanager and the emulator do not agree on a default folder everywhere.
export ANDROID_AVD_HOME="${ANDROID_AVD_HOME:-$HOME/.android/avd}"
mkdir -p "$ANDROID_AVD_HOME"
image="system-images;android-$android;default;x86_64"
if [ -e /dev/kvm ] && [ ! -w /dev/kvm ]; then sudo chmod 666 /dev/kvm; fi
# Command-line tools before version 20 do not understand names such as android-37.0.
yes | "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" --install "cmdline-tools;20.0" "$image" emulator platform-tools > /dev/null || true
echo no | "$ANDROID_HOME/cmdline-tools/20.0/bin/avdmanager" create avd --force --name holdline-signature --package "$image" --device pixel_6 > /dev/null
emulator -avd holdline-signature -no-window -no-audio -no-boot-anim -no-snapshot -memory 4096 -gpu swiftshader_indirect > "$work/emulator.log" 2>&1 &
trap 'result=$?; [ $result = 0 ] || tail -40 "$work/emulator.log"; adb emu kill > /dev/null 2>&1 || true; rm -rf "$work"; exit $result' EXIT
timeout 300 adb wait-for-device
timeout 300 bash -c 'until [ "$(adb shell getprop sys.boot_completed 2> /dev/null | tr -d "\r")" = 1 ] && adb shell pm path android > /dev/null 2>&1; do sleep 2; done'

adb install -r "$work/first.apk"
adb install -r "$work/update.apk"
echo "Android $android installs the app and updates it"
# Older versions know only the key "holdline", so they cannot tell a forgery when that one is broken.
[ "${android%%.*}" -ge 37 ] || exit 0
for forgery in forged-old forged-pair; do
  if adb install -r "$work/$forgery.apk" > "$work/answer" 2>&1; then echo "Android $android took $forgery.apk" >&2; exit 1; fi
  grep INSTALL_FAILED_UPDATE_INCOMPATIBLE "$work/answer"
done
echo "Android $android refuses an update without the post-quantum key"
