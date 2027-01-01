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

**Time.** Described in the protocol README, section 3. Consequence: a unit without any clock can show an alert that expired recently, so the screen shows when it was issued. An operational key moves the clock only of units in its scope. The unit keeps the newest time of each signer (`time` in flash), and when a key is revoked, it drops what that key has set and nothing else. So a stolen key cannot leave behind a clock that refuses every real alert. After an ordinary change of keys, a unit that has not heard any other key goes back to the time of the bulletin until the next message. The stored time alone would fall behind with every restart, and expired alerts would come back; the ESP32's RTC timer goes on counting through a restart and through deep sleep, so the unit adds what it has counted since the time was stored.

**Stored alerts.** Up to 4, re-verified at every boot and again before they are shown. All that are valid take turns on the screen every minute, whatever their severity; the project owner decided this, because a newer notice would otherwise hide a danger that still lasts. One that has expired is never shown. If a fifth one arrives, an expired one makes room, then the least severe, then the oldest.

**Unprovisioned units do not transmit** (`tx_enabled` is off until a bundle is installed).

**Meshtastic 2.8.4.** The base was 2.8.2 (`4c89b69`). Meshtastic has withdrawn that build because of a fault in its environment telemetry, which units do not use. 2.8.4 is marked as an alpha too; the 2.8 line has no stable release yet. Two of its changes needed an answer. It relays a packet exactly as received, still encrypted, while our filter in front of the radio has to read what goes out: every relay would have stopped, although everything compiled and the core tests passed. And it lets an answer to an alert no longer stop its relay, which was a hole until then, but it leaves the same hole for questions.

**Forged answers.** Stock Meshtastic takes a packet out of the send queue when it hears an answer to it. An answer needs only the channel key, which is in every unit, so one short packet at the right moment kept a neighbour from passing on an alert. A unit ignores answers to packets of others altogether. It never learns a route from them either; questions and reports are flooded like everything else.

**Reports to the crisis centre.** The project owner chose the content: firmware version, battery, last alerts, signal and hops, restarts and errors, about once a day. He also decided that the household sees all this but cannot switch it off, that a unit which does not report an alert counts as broken, and that a person has to confirm it separately. The rest came up while building it:

- *Nobody can see who is at home.* The packets show the number of the unit in the open. If a press of the button sent something, everybody with a receiver could tell the homes where somebody has just read the alert from the others. So the times of the reports are fixed when the alert arrives, and their length does not depend on the confirmation. The price is a delay of at most one window, later of as long as the alert is old.
- *No repeats.* Two reports in the first two windows and one in each of the doubling periods after that do the same job: each has everything the one before had. A regular report that nobody confirms is followed by another one after 1 and after 4 hours.
- *The window.* 30 minutes unless the alert says otherwise, which is enough for 60 units. In the flooding simulator one report makes 10 transmissions, and the crisis centre hears 7 of them, 0.7 s each. More units need more time; the centre knows how many there are, the units do not.
- *Power cut.* When the power comes back, all units start at once. So a restart is reported within six hours only, but an update within ten minutes.
- *Battery.* Every packet that passes by wakes a sleeping unit for ten seconds. Calculated, the daily reports of 100 homes cost each unit about 15 mAh a day, a tenth of what it needs anyway. **Measure it together with the sleep.**
- *Personal data.* A report belongs to a household, and a confirmation says that somebody was there. The operator needs a legal basis for it, has to tell the households, and should delete it when the event is over. See [`protocol/CRISIS-CENTRE.md`](protocol/CRISIS-CENTRE.md).

**Receipts without a signature.** A RECEIPT could be signed like an FAQ entry. But then the machine that answers every report within a minute would need an alert key, and the packet would be a third larger. A reference that only the unit and the centre can compute proves the same to the one unit it is for.

**Confirming with a short press.** Until somebody has confirmed the alert on the screen, a short press confirms it; after that it leads to the next screen, as before. The screen says so in a black bar. Presses in the first four seconds after an alert has come to the screen do not count: they were meant for what was there before.

**Alerts first.** Meshtastic gives all Holdline packets the same priority. Now that units also relay reports, the send queue is sorted: alerts and cancellations, questions, FAQ and keys, reports and receipts. When it is full, the last ones give way.

**Remote administration stays off.** The project owner wants it on SHA-512 and ML-DSA-65, and ready for ML-DSA-87. Meshtastic's own cannot be brought there: it protects a packet with a key from X25519 and SHA-256 and signs nothing. It also reaches nobody. Relays drop admin packets, because these are PKI-encrypted and cannot be classified (SPEC 5.3), and a crisis-centre radio built from this code sends none to a household (`holdlineSendAllowed`). So bundles leave `admin_key` out. What a locked unit still takes is a key bulletin by radio, and a newer bundle or a signed update over its local link. Planned instead are commands of our own protocol, signed like alerts with Ed25519 and ML-DSA-65. They wait for the new signature of alerts, whose keys and limits they use, and for the owner to choose the commands.

**If a bundle carries an admin key all the same, it cannot erase or re-key a unit.** All units share one admin key, so whoever gets hold of it could disable every unit in range. Refused when they come by radio: factory reset, node database reset, deleting files, restoring or removing a backup, changing the channel or the security settings, ham mode, and starting a firmware update past the signed path. Reading and changing other settings, restart and shutdown work. New keys come in a bundle, by cable.

**What a connected client gets.** Whoever plugs a cable into a locked household unit, or pairs a phone with it, gets the local link and nothing that helps against other units: no channel key (it is the same everywhere), no node key, no file access. The unit is `managed` also when its bundle carries no admin key. A crisis-centre build is not affected; see [`household/README.md`](household/README.md).

**The question counter after a loss.** It is the AES-GCM nonce. A unit that finds no valid counter goes on from a random value instead of 1.

**Display.** The screens are InkHUD applets, because only InkHUD's Windows-1250 fonts show Czech and Polish at the same time. One button: short press = next screen, long press = that screen's action (next alert or page, otherwise the text size; next page or FAQ entry; ask / language / reports). A text that is longer than the screen is split into pages and never cut off. Two minutes after the last press on another screen a valid alert comes back. Which screens there are is fixed: InkHUD's own settings are not read, because those of stock Meshtastic would leave out screens, and its tutorials ("Tip: Shutdown") covered an alert until somebody pressed the button.

**Predefined questions.** Four categories with a fixed sentence each (water and food, power and heating, evacuation and shelter, other). A fifth one, "I need medical help", existed up to 0.0.2. The project owner removed it: a question can wait for hours, nobody promises to read it at once, and the answer goes to everybody. Its number 1 is not used again. Free text comes from the Braille keyboard, the haptic band or the phone.

**Phone.** A text the paired phone sends to a crisis-centre node becomes a question; any other text is dropped. The phone receives alerts as client notifications. An app asks with ALERT for those that are valid: a notification has no level, no expiry and no sign that it is an alert at all, and an alert that came while the phone was away would never reach it. The unit verifies the alert again and hands over the text it shows, so that the phone needs no keys.

**SHA-512 everywhere, without a transition.** NIST accepts SHA-256 with no end date, so this is not a repair. The project owner wants one hash, and the larger one: CNSA 2.0 asks for SHA-384 or SHA-512, and Ed25519 needs SHA-512 in the unit anyway. It was changed while no unit was in use, so manifests carry no second hash and the protocol has no old mode. What remains is not ours to change: Meshtastic's own key for messages between nodes and its proof of receipt, the image format and Secure Boot of the ESP32-S3, and the way Android and GitHub name certificates and files.

**Updates.** Versions are `major.minor.patch`; a suffix (`-rc1`) marks a pre-release, which only development builds install. Reinstalling the same version is refused. The version floor is kept in NVS. A new firmware is on trial: after a minute with a working radio the unit keeps it and raises the floor. If it crashes, loses power or finds no radio before that, the bootloader starts the previous one, and the update can be repeated.

**A locked unit starts from the defaults.** Locking stops everybody from changing the settings, so what was set before it would stay for good: a foreign frequency, a list of ignored senders that holds the crisis centre, pairing without a code, phones that are paired already. When a unit is locked, it goes back to Meshtastic's defaults once and forgets all phones; its own key and node number stay. A unit that was locked by an earlier firmware does the same at the first start of this one, so its phone has to be paired again. Phones always pair with the code on the screen.

**Power.** A locked unit uses upstream's light sleep in the way a router does: awake for ten seconds after a packet, for two minutes after a press of the button, and while a phone talks to it or an update runs. Upstream leaves all of this out of builds without Wi-Fi, so before this the processor ran at full speed all the time. Bluetooth is therefore off most of the time, and a phone needs a press of the unit's button first. Calculated from the data sheets, one 18650 cell then lasts well over the 6 days of SPEC 5.7 instead of 2 to 3; **measure it on a board**, from its battery (with a computer on the USB port some boards stay awake). `is_power_saving` in `applyLockedConfig()` switches the sleep off. An empty battery: upstream switches off under 3.1 V, but wakes up again only after 24 days, without looking at the battery. This unit looks once an hour, before anything else is switched on, and starts from 3.4 V.

## Not done, and why

- **Hardware tests.** Nothing here has run on a board. The core is tested on a host, and CI runs the whole firmware as a program on a computer, with a simulated radio and screen (`household/unit-test`). By hand, its image was run in an ESP32-S3 emulator, for the start and for the trial of a new firmware. None of these has a radio, Bluetooth, a battery or sleep.
- **Secure Boot V2 and flash encryption.** Burning eFuses is irreversible and is listed as the authority's decision. See [`README.md`](README.md), "Production units".
- **Reproducible builds: only in the folders CI uses.** The inputs are pinned (upstream commit, dependency commits, build tools in `household/requirements-build.txt`, `SOURCE_DATE_EPOCH`). Two independent CI builds of commit `69c231c`, on different days and runners, produced byte-identical images for all five boards. Both ran on the same runner image and the same absolute paths. On 31 December 2026 clean containers with Debian 13 and Ubuntu 26.04 followed the steps on the website and got the signed `heltec-wireless-paper` image of `0.0.4-dev`, byte for byte. That takes the paths of the runner (`/home/runner/work/Holdline/Holdline` and `/home/runner/.platformio`), because the compiler writes them into the image. In another folder, and on macOS, the image differs. Mapping the paths in `build.sh` (`-ffile-prefix-map`) would lift this limit.
- **Real root keys.** `household/keys/roots.json` does not exist; builds pin the throwaway root and say so at boot.
- **KEYS re-broadcast schedule** is the authority's choice; the unit accepts a bulletin whenever it arrives.
