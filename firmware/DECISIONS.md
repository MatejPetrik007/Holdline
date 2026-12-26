# Decisions taken while implementing the public firmware

[`SPEC.md`](SPEC.md) section 9 lists open decisions. The project owner chose "use the proposed values"; this file records what was built, plus the decisions that only came up during implementation. Each one is a constant in one place and can be changed.

## From SPEC section 9

| # | Decision | Value | Where |
|---|---|---|---|
| 1 | Port number | 300, a dedicated number in the private range (256 is `PRIVATE_APP`, 257 is taken by ATAK) | `kPortNum`, `hl_base.h` |
| 2 | Relay limit for questions | 6 per hour per source node | `kRelayQuestionsPerSourcePerHour` |
| 2 | Question limits | 1 per 10 minutes, 10 per 24 hours; the bundle can override | `kQuestionMinIntervalS`, `kQuestionMaxPerDay` |
| 3 | Router build | none: one image per board, the role comes from the bundle | `Bundle.role` |
| 4 | BLE OTA | not implemented; signed update over the local link (USB or paired phone) only | `hl_local.h` |
| 5 | Epoch length | set by the authority per key (`valid_from`, `valid_to`); the firmware imposes none | KEYS bulletin |
| 6 | GPL review of the private fork | not a firmware matter; see the authority hand-off | |

## New decisions

**Wire format.** A fixed 14-byte binary header, protobuf bodies, QUESTION fully binary. The header is binary so that a relay classifies a packet from its first bytes; the question is binary because 200 bytes of text, a 12-byte tag and a protobuf envelope do not fit in 217 bytes.

**Payload limit 231 bytes, not 233.** With 233, Meshtastic refused every full part (`TOO_LARGE`), so no alert or key bulletin longer than one packet could be sent. Found by running the real Meshtastic code with simulated radios (`mesh-sim` in the authority repository); the earlier tests replaced the radio with a stand-in that has no size limit.

**KEYS uses up to 24 parts.** SPEC 6.1 says at most 8, but a hybrid root signature alone is 3,373 bytes.

**Question reference instead of a question id in the FAQ.** A plain `answers_question_id` would make every unit with the same counter value believe it was answered, and adding the `unit_id` would publish who asked. The 32-bit HMAC reference avoids both.

**Rebroadcast cancellation: two duplicates, not one.** Found by the flooding simulator (`core/test/test_sim.cpp`) on the website demo's topology. In stock Meshtastic a router always transmits before a household, and a household that hears one rebroadcast cancels its own. With the Těšín roof router off and the Góra Zamkowa router on, the router's rebroadcast silences the unit at nám. ČSA, which is the only bridge to five nodes west of it; they never get the alert. (The website demo does not show this because it models a 700 ms airtime before the duplicate is heard.) Cancelling only after two duplicates gives full reach in all three scenarios, at 24 instead of 16 transmissions for a two-part alert in the normal case. This is a simulation result: **confirm it in the field test** and revert with `kCancelAfterDupes = 1` if airtime matters more.

**Extra rate limit on authority packets.** SPEC 5.3 limits relayed questions only. Because forged alerts are relayed unverified, a unit also relays at most 40 packets in a burst and 120 per hour of each kind: ALERT and CANCEL, FAQ, KEYS. With one limit for all of them, a single recorded packet, sent again and again, would use it up just before a real alert. For the same reason a packet is relayed at most twice, a quarter of the duty cycle is kept for verified alerts, and these have a small budget of their own. It is small because the alerts of a stolen key verify too.

**Forged-part tolerance.** Up to four alternative chunks per part (two for messages of more than four parts), at most 16 verification attempts per completed message. There is no limit on attempts per hour: somebody would use it up to block real alerts.

**Duplicates by content.** Stock Meshtastic drops the second packet with the same sender and id. Whoever is faster than the real packet, with one bit changed, would delete an alert. A unit compares a hash of the content and accepts up to four different ones (`holdlineCompareCopy`).

**No AEAD on the channel yet.** Meshtastic 2.8 can authenticate the channel encryption (`use_aead`), and altered packets would then be rejected at once. It adds 12 bytes to every packet, so full Holdline packets would no longer fit: the payload limit, the splitting of messages, the test vectors and the crisis-centre firmware would have to change together. A candidate for protocol version 2. It does not help against somebody who has the channel key.

**Key bulletins under attack.** The bulletin that revokes a stolen key is the one somebody wants to stop. It has its own places in memory, keeps its parts for a day and does not give way to single forged packets. Memory for all bulletins in progress is at most 96 chunks (21 KB). A bulletin whose first packet carries hashes of the others would be stronger, but needs a new protocol version.

**Time.** Described in the protocol README, section 3. Consequence: a unit without any clock can show an alert that expired recently, so the screen shows when it was issued. An operational key moves the clock only of units in its scope. The unit keeps the newest time of each signer (`time` in flash), and when a key is revoked, it drops what that key has set and nothing else. So a stolen key cannot leave behind a clock that refuses every real alert. After an ordinary change of keys, a unit that has not heard any other key goes back to the time of the bulletin until the next message.

**Stored alerts.** Up to 4, re-verified at every boot and again before they are shown; an alert stays on screen after expiry, marked as no longer valid, until a newer alert or a CANCEL replaces it (SPEC 5.4).

**Unprovisioned units do not transmit** (`tx_enabled` is off until a bundle is installed).

**Remote administration reaches one hop.** Admin packets are PKI-encrypted, so relays cannot classify them and drop them, as SPEC 5.3 requires. The authority administers units in direct range of a crisis-centre radio or through a wired link.

**Remote administration cannot erase or re-key.** All units share one admin key, so whoever gets hold of it could disable every unit in range. Refused when they come by radio: factory reset, node database reset, deleting files, restoring or removing a backup, changing the channel or the security settings, ham mode, and starting a firmware update past the signed path. Reading and changing other settings, restart and shutdown work. New keys come in a bundle, by cable.

**What a connected client gets.** Whoever plugs a cable into a locked household unit, or pairs a phone with it, gets the local link and nothing that helps against other units: no channel key (it is the same everywhere), no node key, no file access. The unit is `managed` also when its bundle carries no admin key. A crisis-centre build is not affected; see [`household/README.md`](household/README.md).

**The question counter after a loss.** It is the AES-GCM nonce. A unit that finds no valid counter goes on from a random value instead of 1.

**Display.** The screens are InkHUD applets, because only InkHUD's Windows-1250 fonts show Czech and Polish at the same time. One button: short press = next screen, long press = that screen's action (text size, next FAQ entry, ask / language).

**Predefined questions.** Five categories with a fixed sentence each (medical help, water and food, power and heating, evacuation and shelter, other). Free text comes from the Braille keyboard, the haptic band or the phone.

**Phone.** A text the paired phone sends to a crisis-centre node becomes a question; any other text is dropped. The phone receives alerts as client notifications. An app asks with ALERT for the one on the screen: a notification has no level, no expiry and no sign that it is an alert at all, and an alert that came while the phone was away would never reach it. The unit verifies the alert again and hands over the text it shows, so that the phone needs no keys.

**Updates.** Versions are `major.minor.patch`; a suffix (`-rc1`) marks a pre-release, which only development builds install. Reinstalling the same version is refused. The version floor is kept in NVS.

## Not done, and why

- **Hardware tests.** Nothing here has run on a board. The core is tested on a host; the Meshtastic module is compiled in CI only.
- **Secure Boot V2 and flash encryption.** Burning eFuses is irreversible and is listed as the authority's decision. See [`README.md`](README.md), "Production units".
- **Reproducible builds: shown on CI only.** The inputs are pinned (upstream commit, dependency commits, build tools in `household/requirements-build.txt`, `SOURCE_DATE_EPOCH`). Two independent CI builds of commit `69c231c`, on different days and runners, produced byte-identical images for all five boards. Both ran on the same runner image and the same absolute paths; a rebuild on a different operating system or in a different directory has not been compared yet.
- **Real root keys.** `household/keys/roots.json` does not exist; builds pin the throwaway root and say so at boot.
- **KEYS re-broadcast schedule** is the authority's choice; the unit accepts a bulletin whenever it arrives.
