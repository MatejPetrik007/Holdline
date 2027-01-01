# Holdline firmware (public)

The firmware for Holdline **household units** and the authority's **relay routers**. It is open source (GPL-3.0, like upstream [Meshtastic](https://github.com/meshtastic/firmware)) so that anyone can read it, rebuild it and check that the binary on their unit is the one that was published.

**Status: implemented, not yet run on hardware.** The unit engine is tested on a host against published test vectors. The Meshtastic module is built in CI for four boards. No board has been flashed with it, no root key ceremony has taken place, and builds pin a throwaway development root. Read [`DECISIONS.md`](DECISIONS.md) for what is still open.

## What a household unit does

- Receives authority alerts and shows them on the E-Ink screen in the unit's language: Czech, Polish or English.
- Asks whoever reads an alert to confirm it with the button, or in the phone app.
- Relays authority packets to its neighbours, so the alert spreads through the whole town with no cell network.
- Sleeps between messages, so that its battery lasts. The radio wakes it, and so does the button; a phone can connect for two minutes after a press.
- Lets the owner **ask the authority** a question, and shows when it has arrived. It does not let anyone message anyone else.
- Reports to the crisis centre, about once a day and after every alert: firmware version, battery, the last alerts and whether somebody has confirmed them, signal, restarts and errors. Only the crisis centre can read it, and it never contains the position. The household can see on the unit what is reported and when.
- Shows the authority's answers as a trilingual FAQ.
- Drives the accessibility add-ons: Braille keyboard, haptic band Pro, listening hub and sign-language screen.
- Installs only updates signed with the publisher's post-quantum (ML-DSA-65) and Ed25519 keys.

## What is not here

The crisis-centre firmware, the alert signing keys and the provisioning system are **not** in this repository. They are distributed through the authority's internal system to cleared staff only. The public firmware is designed so that publishing all of its code gives an attacker no way to forge an alert ([`SPEC.md`](SPEC.md), section 7): a unit holds public keys and its own per-unit key, nothing else.

## Layout

| Path | Contents |
|---|---|
| [`SPEC.md`](SPEC.md) | Build specification: behaviour, protocol, cryptography, tests |
| [`DECISIONS.md`](DECISIONS.md) | What was decided while implementing it, and what is not done |
| [`protocol/`](protocol/) | `holdline.proto`, the wire format and public test vectors |
| [`household/core/`](household/core/) | The unit engine: portable C++17, no Arduino. All decisions are made here |
| [`household/module/`](household/module/) | The Meshtastic module: a thin adapter around the engine |
| [`household/patches/`](household/patches/) | The hooks into upstream Meshtastic, about 130 lines |
| [`household/unit-test/`](household/unit-test/) | The whole firmware as a program on a computer, and its tests |
| [`household/variants/`](household/variants/) | The DIY board for the E-Ink UI |
| [`../tools/hl/`](../tools/hl/) | Reference codec in JavaScript; generates the test vectors |
| [`../tools/sign.mjs`](../tools/sign.mjs) | Release signing (ML-DSA-65 + Ed25519) |

## Test without hardware

Needs git, CMake, a C++17 compiler and Node.js 20 or newer.

```bash
npm ci
```

```bash
firmware/household/fetch-deps.sh build/deps
```

```bash
cmake -S firmware/household/core -B build/core -DHL_DEPS="$PWD/build/deps"
```

```bash
cmake --build build/core -j
```

```bash
ctest --test-dir build/core --output-on-failure
```

This runs more than 1,000 checks against the test vectors (codec, signatures, bulletins and revocation, forged and altered parts, stolen keys and the clock, tampered storage, relay policy and rate limits, questions, reports and receipts, key agreement, the provisioning protocol of the local link, a signed release from `site/releases/`) and the flooding simulator on the website demo's topology. `build/core/hl_unit_sim` is a unit on stdin/stdout for testing other tooling; its commands are at the top of [`household/core/test/hl_unit_sim.cpp`](household/core/test/hl_unit_sim.cpp). A small crisis centre that talks to it:

```bash
node tools/hl/centre-example.mjs build/core/hl_unit_sim
```

The host tests see only our own code. The whole firmware, Meshtastic included, also runs as a program on Linux, with a simulated radio and display (needs the build tools of the next section; the packages for Ubuntu are listed in the script):

```bash
export UNIT="$(firmware/household/unit-test/build.sh | tail -1)"
```

```bash
node --test firmware/household/unit-test/unit.test.mjs
```

## Build the firmware

Needs git, Node.js 20 or newer, Python 3.10 to 3.14 and 8 GB of disk space, on Linux or macOS (on Windows in WSL), in a folder whose path has no space. The build tools are pinned:

```bash
PIP_CONSTRAINT=firmware/household/constraints-build.txt pip install -r firmware/household/requirements-build.txt
```

```bash
firmware/household/build.sh heltec-wireless-paper
```

Boards: `heltec-wireless-paper` (reference), `heltec-vision-master-e213`, `heltec-vision-master-e290`, `diy-s3-eink`. The script checks out upstream Meshtastic at the commit pinned in [`household/UPSTREAM`](household/UPSTREAM), applies the overlay, builds, and prints the SHA-512 of `build/out/<board>/firmware.bin` (the image a release signs). CI does the same for every push and shows the hashes in the run summary.

Without `household/keys/roots.json` the build pins the **throwaway development root** from the test vectors. Such a unit logs `DEVELOPMENT KEYS - NOT FOR DEPLOYMENT` at boot and must not be handed out: anyone can sign alerts for it. See [`household/keys/README.md`](household/keys/README.md).

## Flash

`build/out/<board>/firmware.factory.bin` is the complete image for a unit that is not provisioned yet (bootloader, partition table, application). Signed releases on the [website](https://holdline.cz/en/firmware) have it too, from 0.0.5-dev on. Attach the antenna first, then write it at offset 0 (`pip install esptool`):

```bash
esptool --chip esp32s3 write-flash 0x0 build/out/heltec-wireless-paper/firmware.factory.bin
```

`firmware.bin` is the application alone. It is what a release manifest signs and what a provisioned unit takes through the signed update path of the local link ([`protocol/README.md`](protocol/README.md), section 5): the manifest and both signatures are verified, then the board, the version (no rollback, no reinstall) and finally the SHA-512 of the image as written. Units with 0.0.5-dev or older look for a SHA-256, which manifests no longer have: flash them once by cable.

## Verify a release

Every release is a signed manifest. Check it in the browser on the website's **Verify** page, or rebuild the tagged source with `build.sh` and compare the SHA-512 with the manifest. The compiler writes paths into the image, so the hash matches only on Linux and in the folders of the GitHub runner: [the steps](https://holdline.cz/en/firmware#build). The publisher key fingerprints are in the [main README](../README.md#publisher-key-fingerprints). The unit applies the same check as the website: the host tests verify a release in `site/releases/` with the unit's code.

## Production units

Before units are handed to households the authority has to:

1. Hold the root key ceremony and add the root **public** keys to `household/keys/roots.json`.
2. Build, compare hashes and sign the release with `tools/sign.mjs` on the offline machine, with the two publisher keys [on separate devices](../README.md#keeping-the-two-keys-apart).
3. Enable ESP32-S3 **Secure Boot V2** and **flash encryption** (including NVS encryption, which protects the anti-rollback counter and the per-unit key) and burn the eFuses. This is irreversible and not enabled by this repository. Secure Boot protects the boot chain and is not post-quantum; the ML-DSA-65 signature protects the update path. Units need both.
4. Provision each unit over USB: key agreement, bundle, language, lock.
