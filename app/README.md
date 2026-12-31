# Holdline phone apps

Apps for Android and iPhone that connect to a household unit over Bluetooth and can:

- **update its firmware**: download the newest signed release for its board from holdline.cz, check it, send it, and confirm the version after the restart;
- show the alert that is on the unit's screen, and let the person confirm that he has read it;
- hand a question for the crisis centre to the unit, and show whether it has arrived there;
- show what the unit reports to the crisis centre about itself, and when;
- change the unit's language.

A unit with firmware up to 0.0.3 knows no confirmations and no reports. The apps then leave them out.

## Two versions

There are two separate versions with the same functions. They share the texts and the test data, nothing else, and both can be installed on one phone.

| | Flutter version | Native version |
|---|---|---|
| Folder | [`flutter`](flutter/README.md) | `android` and `ios` |
| Written in | Dart, one code for both systems | Android: Kotlin and Compose. iPhone: Swift and SwiftUI |
| Name on the phone | Holdline Flutter | Holdline |
| Id | `cz.holdline.app.flutter` | `cz.holdline.app` |
| Version | `0.0.1` | `0.1.0` |
| Workflow | App (Flutter) | App |
| On the [Releases page](https://github.com/MatejPetrik007/Holdline/releases) | yes, together with the firmware | no |

The Flutter version does not use the code of the native one. The few lines of Kotlin in `flutter/android` and Swift in `flutter/ios` are the frame that every Flutter app has: they start it, keep the screen on and open the phone's settings.

Texts are in Czech, Polish and English, like the unit's.

**Status: neither version has been tried with a real unit.** The protocol part of each is tested against the unit's own code, compiled for a computer. Bluetooth itself (pairing, speed, the restart) needs a board. Until then use "Try it without a unit" on the first screen.

## What the apps are trusted with

Nothing. The unit accepts an update only if both publisher signatures, the board, the version and the hash are right, whoever sends it. It hands over an alert only after it has verified it itself. The apps check a download too, so that a damaged or false file shows up before the transfer.

The unit is the alarm, not the phone: the apps show an alert only while they are open and connected.

## Folders

| Path | What |
|---|---|
| `flutter` | Flutter version. [Its own README](flutter/README.md) has its folders, build and tests |
| `android/core` | Native Android: protocol, checks, demo unit. Plain Kotlin, no Android |
| `android/app` | Native Android: Bluetooth, downloads, screens |
| `ios/HoldlineCore` | Native iPhone: the same as `android/core`, as a Swift package |
| `ios/Holdline` | Native iPhone: Bluetooth, downloads, screens |
| `strings/strings.json` | All texts of both versions. After a change run `node app/strings/generate.mjs` |
| `testdata/meshtastic-wire.json` | Reference messages made with the official Meshtastic definitions |

`flutter/assets/pubkey.json`, `android/app/src/main/assets/pubkey.json` and `ios/Holdline/pubkey.json` are copies of `site/pubkey.json`. A test fails when they differ.

## Build the native version

For the Flutter version see [its README](flutter/README.md).

**Android:** open `app/android` in Android Studio, or:

```bash
cd app/android
./gradlew :app:assembleDebug        # app/build/outputs/apk/debug/app-debug.apk
```

Every push also builds the APK: GitHub → Actions → App → the run → Artifacts → `holdline-android-debug`. The release build is unsigned; Google Play needs it signed with a key of your own.

**iPhone:** open `app/ios/Holdline.xcodeproj` in Xcode 16 or newer on a Mac, choose your team under Signing & Capabilities, and run. A free Apple account is enough for your own iPhone (the app then works for 7 days). TestFlight and the App Store need the paid Apple Developer Program.

## Tests of the native version

```bash
app/build-simulator.sh                                   # the unit's code -> build/core/hl_unit_sim
export HL_UNIT_SIM="$PWD/build/core/hl_unit_sim"
(cd app/android && ./gradlew :core:test)
(cd app/ios/HoldlineCore && swift test)                  # on a Mac
app/android/emulator-test.sh                             # goes through the whole app with the demo unit
```

## Trying an update on a real unit

A unit refuses the version it already runs and everything older. The newest test builds on the website are `0.0.3-dev` and know the ALERT command. For a first test:

1. Flash a unit by cable with a build of your own from `main`: `firmware/household/build.sh <board>`. It is `0.0.0-dev`. The ALERT command (`firmware/protocol/README.md`, section 5) is missing in builds from before 26 December 2026.
2. The app then offers 0.0.3-dev. It does so for every build without a version, also for one from a newer branch, and the update then brings older code. To keep a newer build, do not take that update.

## How the transfer works

`Meshtastic GATT service → ToRadio/FromRadio → packet to the unit itself on port 300 → local link frame`. The image goes in pieces of 227 bytes, three on the way at a time: the unit's Bluetooth queue holds three messages and silently drops a fourth. A piece carries no position, so after a lost answer the app starts over, once. A broken transfer does not harm the unit; it runs the old version until the new image is complete and verified.

A 1.5 MB image is about 6,600 pieces. How long that takes depends on the phone and has not been measured. The unit asks for a slow, power-saving connection after the handshake; Android can ask for a fast one, iOS cannot. If the iPhone turns out too slow, let the unit ask for the fast connection during an update (`requestHighThroughputConnection` in Meshtastic's `NimbleBluetooth.cpp`).

The phone's screen stays on during an update. If the person leaves the app, the system may suspend the transfer.

## Before publishing

- **App Store and GPL-3.0:** Apple's terms are widely read as incompatible with the GPL. As the only author you can publish your own app code there under other terms or add an exception. Code by other people would need their consent.
- **Demo alert:** the demo unit shows a made-up alert under a "Demo" banner. App review needs a way to try the app without hardware, so keep it, and keep the banner.
