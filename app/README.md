# Holdline phone apps

Native apps for Android (Kotlin, Compose) and iPhone (Swift, SwiftUI). They connect to a household unit over Bluetooth and can:

- **update its firmware**: download the newest signed release for its board from holdline.cz, check it, send it, and confirm the version after the restart;
- show the alert that is on the unit's screen;
- hand a question for the crisis centre to the unit;
- change the unit's language.

Texts are in Czech, Polish and English, like the unit's.

**Status: not yet tried with a real unit.** The protocol part of both apps is tested against the unit's own code, compiled for a computer. Bluetooth itself (pairing, speed, the restart) needs a board. Until then use "Try it without a unit" on the first screen.

## What the apps are trusted with

Nothing. The unit accepts an update only if both publisher signatures, the board, the version and the hash are right, whoever sends it. It hands over an alert only after it has verified it itself. The apps check a download too, so that a damaged or false file shows up before the transfer.

The unit is the alarm, not the phone: the apps show an alert only while they are open and connected.

## Folders

| Path | What |
|---|---|
| `android/core` | Protocol, checks, demo unit. Plain Kotlin, no Android |
| `android/app` | Bluetooth, downloads, screens |
| `ios/HoldlineCore` | The same as `android/core`, as a Swift package |
| `ios/Holdline` | Bluetooth, downloads, screens |
| `flutter` | The same app once more in Flutter, for both systems, beside the native ones. [Its own README](flutter/README.md) |
| `strings/strings.json` | All texts. After a change run `node app/strings/generate.mjs` |
| `testdata/meshtastic-wire.json` | Reference messages made with the official Meshtastic definitions |

`android/app/src/main/assets/pubkey.json` and `ios/Holdline/pubkey.json` are copies of `site/pubkey.json`. A test fails when they differ.

## Build

**Android:** open `app/android` in Android Studio, or:

```bash
cd app/android
./gradlew :app:assembleDebug        # app/build/outputs/apk/debug/app-debug.apk
```

Every push also builds the APK: GitHub → Actions → App → the run → Artifacts → `holdline-android-debug`. The release build is unsigned; Google Play needs it signed with a key of your own.

**iPhone:** open `app/ios/Holdline.xcodeproj` in Xcode 16 or newer on a Mac, choose your team under Signing & Capabilities, and run. A free Apple account is enough for your own iPhone (the app then works for 7 days). TestFlight and the App Store need the paid Apple Developer Program.

## Tests

```bash
app/build-simulator.sh                                   # the unit's code -> build/core/hl_unit_sim
export HL_UNIT_SIM="$PWD/build/core/hl_unit_sim"
(cd app/android && ./gradlew :core:test)
(cd app/ios/HoldlineCore && swift test)                  # on a Mac
app/android/emulator-test.sh                             # goes through the whole app with the demo unit
```

## Trying an update on a real unit

A unit refuses the version it already runs and everything older. All builds on the website are `0.0.0-dev`, so none of them can be installed over another. For a first test:

1. Flash a unit by cable with a build of this branch. Older builds do not know the ALERT command (`firmware/protocol/README.md`, section 5).
2. Build the same source as a higher version: `HOLDLINE_VERSION=0.0.1 firmware/household/build.sh <board>`, or push a tag `firmware-v0.0.1`.
3. Sign it with `tools/sign.mjs` and publish it in `site/releases/`, as described in the main README.
4. The app then offers 0.0.1.

## How the transfer works

`Meshtastic GATT service → ToRadio/FromRadio → packet to the unit itself on port 300 → local link frame`. The image goes in pieces of 227 bytes, three on the way at a time: the unit's Bluetooth queue holds three messages and silently drops a fourth. A piece carries no position, so after a lost answer the app starts over, once. A broken transfer does not harm the unit; it runs the old version until the new image is complete and verified.

A 1.46 MB image is about 6,400 pieces. How long that takes depends on the phone and has not been measured. The unit asks for a slow, power-saving connection after the handshake; Android can ask for a fast one, iOS cannot. If the iPhone turns out too slow, let the unit ask for the fast connection during an update (`requestHighThroughputConnection` in Meshtastic's `NimbleBluetooth.cpp`).

The phone's screen stays on during an update. If the person leaves the app, the system may suspend the transfer.

## Before publishing

- **App Store and GPL-3.0:** Apple's terms are widely read as incompatible with the GPL. As the only author you can publish your own app code there under other terms or add an exception. Code by other people would need their consent.
- **Demo alert:** the demo unit shows a made-up alert under a "Demo" banner. App review needs a way to try the app without hardware, so keep it, and keep the banner.
