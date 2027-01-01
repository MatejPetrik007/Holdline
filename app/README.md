# Holdline phone app

An app for Android and iPhone that connects to a household unit over Bluetooth and can:

- **update its firmware**: download the newest signed release for its board from holdline.cz, check it, send it, and confirm the version after the restart;
- show the alert that is on the unit's screen, and let the person confirm that he has read it;
- hand a question for the crisis centre to the unit, and show whether it has arrived there;
- show what the unit reports to the crisis centre about itself, and when;
- change the unit's language.

A unit with firmware up to 0.0.3 knows no confirmations and no reports. The app then leaves them out.

It is written in Dart with Flutter, one code base for both systems. On the phone it is called Holdline, and its id is `cz.holdline.app`.

A menu at the bottom leads to four pages: the alert, the question, the unit and the settings. An alert that nobody has confirmed, and a running update, show above the menu on the other pages.

Texts are in Czech, Slovak, Polish and English. The app takes the language of the phone, or the one that the person chooses under Settings. Android (from 13) and iOS offer that choice in their own settings as well, and both places change the same value. The unit has a language of its own: Czech, Polish or English.

Version 0.0.1 was called "Holdline Flutter" and had the id `cz.holdline.app.flutter`. A phone takes it for a different app, so remove it by hand.

**Status: not yet tried with a real unit.** The protocol part is tested against the unit's own code, compiled for a computer. Bluetooth itself (pairing, speed, the restart) needs a board. Until then use "Try it without a unit" on the first screen.

## What the app is trusted with

Nothing. The unit accepts an update only if both publisher signatures, the board, the version and the hash are right, whoever sends it. It hands over an alert only after it has verified it itself. The app checks a download too, so that a damaged or false file shows up before the transfer.

The unit is the alarm, not the phone: the app shows an alert only while it is open and connected.

## Folders

| Path | What |
|---|---|
| `flutter` | The app. [Its own README](flutter/README.md) has its folders, build, signing keys and tests |
| `strings/strings.json` | All texts. After a change run `node app/strings/generate.mjs` |
| `testdata/meshtastic-wire.json` | Reference messages made with the official Meshtastic definitions |

`flutter/assets/pubkey.json` is a copy of `site/pubkey.json`. A test fails when they differ.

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
