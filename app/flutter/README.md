# Holdline phone app: code, build and tests

Written in Dart with Flutter, one code base for Android and iPhone. What the app does, what it is trusted with, how the transfer works and how to prepare an update that a unit accepts is described in [`../README.md`](../README.md).

**Status: not yet tried with a real unit.** The protocol is tested against the unit's own code, compiled for a computer, and the app goes through its whole way with the demo unit on an Android emulator and in the iOS simulator. Pairing, speed and the restart over real Bluetooth need a board.

## Folders

| Path | What |
|---|---|
| `core` | Protocol, checks of a release, demo unit, and the reading and writing order over Bluetooth. Plain Dart, no Flutter |
| `lib` | Bluetooth, downloads, state, screens |
| `android`, `ios` | The frame that every Flutter app has. Its few lines of Kotlin and Swift start the app, keep the screen on, open the phone's settings and keep the language of the app |
| `lib/strings.g.dart` | Texts, written by `node app/strings/generate.mjs` from `app/strings/strings.json` |
| `assets/pubkey.json` | Copy of `site/pubkey.json`. A test fails when they differ |
| `test` | The app with a make-believe Bluetooth behind the plugin, downloads, readability |
| `integration_test` | The whole way on an emulator or in the simulator, with pictures |

## Build

The app is built with Flutter 3.50.4. `app/flutter/get-flutter.sh <dir>` fetches exactly that version; another one of the 3.50 line should do as well.

```bash
cd app/flutter
flutter build apk --debug           # build/app/outputs/flutter-apk/app-debug.apk
flutter run                         # on a connected phone
```

A ready APK is on the [Releases page](https://github.com/MatejPetrik007/Holdline/releases). Every push also builds one: GitHub → Actions → App (Flutter) → the run → Artifacts → `holdline-flutter-android`, compiled ahead and signed with a one-time key. `holdline-flutter-android-debug` is the slower one for developers.

### The permanent Android keys

Android installs a new version over an old one only if both are signed with the same keys. `release.yml` uses permanent keys as soon as it finds them. Until then the app on the Releases page has a one-time key, too, and has to be removed before the next version. Create the keys before the first release that people keep.

There are three of them, in one file:

| Alias | Algorithm | Checked by |
|---|---|---|
| `holdline` | ECDSA P-384 | Android 8 to 16, which know no post-quantum signature |
| `hybrid-classical` | ECDSA P-384 | Android 17 and newer, together with `hybrid-pqc` |
| `hybrid-pqc` | ML-DSA-65 | Android 17 and newer, together with `hybrid-classical` |

[`sign-release.sh`](sign-release.sh) signs with all three. Android 17 refuses an update without a right ML-DSA-65 signature, even if somebody breaks both classical keys; older versions cannot do that. The pair is Android's [APK Signature Scheme v3.2](https://source.android.com/docs/security/features/apksigning/v3-2), which asks for a classical key of its own, so `holdline` cannot be half of it. [`signature-test.sh`](signature-test.sh) tries all this on emulators.

1. On your own computer, outside the repository, with Java 24 or newer and a long random password from a password manager:

   ```bash
   keytool -genkeypair -keystore holdline-android.jks -storetype PKCS12 -alias holdline -keyalg EC -groupname secp384r1 -validity 10000 -dname "CN=Holdline"
   keytool -genkeypair -keystore holdline-android.jks -alias hybrid-classical -keyalg EC -groupname secp384r1 -validity 10000 -dname "CN=Holdline"
   keytool -genkeypair -keystore holdline-android.jks -alias hybrid-pqc -keyalg ML-DSA-65 -validity 10000 -dname "CN=Holdline"
   ```

2. Keep the file and the password in two places. GitHub does not give a secret back, and without the keys everybody has to remove the app.
3. GitHub → Settings → Environments → New environment `release`. Allow only tags `v*` and add yourself as a required reviewer.
4. Store the keys, their password and the SHA-512 fingerprints of the three certificates:

   ```bash
   base64 < holdline-android.jks | gh secret set ANDROID_KEYSTORE --env release --repo MatejPetrik007/Holdline
   gh secret set ANDROID_KEYSTORE_PASSWORD --env release --repo MatejPetrik007/Holdline
   read -rsp "Password of the keystore: " ANDROID_KEYSTORE_PASSWORD; export ANDROID_KEYSTORE_PASSWORD
   for alias in holdline hybrid-classical hybrid-pqc; do
     keytool -exportcert -keystore holdline-android.jks -storepass:env ANDROID_KEYSTORE_PASSWORD -alias "$alias" | openssl dgst -sha512 -r
   done | cut -d' ' -f1 | gh variable set ANDROID_CERT_SHA512 --env release --repo MatejPetrik007/Holdline
   ```

For each release raise the version in `pubspec.yaml`, also the number after `+`, because Android refuses a lower one. Write what is new into [`NEWS.md`](NEWS.md); `release.yml` puts it on the Releases page. Then push the tag `v<version>`.

**iPhone:** run `flutter build ios --config-only` once, open `ios/Runner.xcworkspace` in Xcode on a Mac, choose your team under Signing & Capabilities, and run. A free Apple account is enough for your own iPhone (the app then works for 7 days). TestFlight and the App Store need the paid Apple Developer Program. A release for Google Play or the App Store needs signing keys of your own; there are none here.

## Tests

```bash
app/build-simulator.sh                                       # the unit's code -> build/core/hl_unit_sim
export HL_UNIT_SIM="$PWD/build/core/hl_unit_sim"
(cd app/flutter/core && dart test)
(cd app/flutter && flutter test)
app/flutter/emulator-test.sh                                 # Android emulator; pictures in app/flutter/build/pictures
app/flutter/simulator-test.sh                                # the same in the iOS simulator, on a Mac
```

## Signatures

The app checks both signatures of a release before it sends anything: ML-DSA-65 with [`pqcrypto`](https://pub.dev/packages/pqcrypto), Ed25519 with [`cryptography`](https://pub.dev/packages/cryptography), and SHA-512 with [`crypto`](https://pub.dev/packages/crypto). All three are plain Dart. The tests let them accept the releases in `site/releases` that have a SHA-512 (from 0.0.5-dev on) and refuse changed manifests, images, signatures and keys.

`pqcrypto` is a young library without an independent security review. Nothing depends on it: the check in the app only shows a damaged or false download early. The unit checks both signatures again with its own code and decides alone.

## Bluetooth

The plugin is [`universal_ble`](https://pub.dev/packages/universal_ble) (BSD-3-Clause). It was chosen because it can pair on Android, ask for a fast connection there, and its licence goes with the GPL; `flutter_blue_plus` asks companies to buy a licence, and `flutter_reactive_ble` cannot pair.

With the first board, look at these:

- **Pairing.** Android is asked to pair before anything is read. An iPhone asks on the first protected read (`fromNum`). Try a wrong code too, and a unit that was flashed again and has forgotten the phone.
- **Handshake.** The unit holds a read back until it has something to say. On Android a write waits behind that read.
- **An empty read.** It means "nothing more". The plugin reports it as an error on an iPhone if iOS leaves the value out; `lib/bluetooth.dart` takes that for empty.
- **Speed.** A 1.5 MB image is about 6,600 pieces, three on the way at a time. An iPhone cannot be asked for a fast connection.
- **The restart.** The app looks for the unit again for two minutes and compares the version.
