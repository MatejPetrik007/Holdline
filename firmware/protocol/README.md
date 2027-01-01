# Holdline protocol, version 1

The application protocol shared by the public household firmware and the authority firmware. This document and [`holdline.proto`](holdline.proto) are normative; [`test-vectors/`](test-vectors/) fixes the bytes.

| File | Contents |
|---|---|
| `holdline.proto` | Message bodies (ALERT, FAQ, CANCEL, KEYS, BUNDLE) |
| `test-vectors/vectors.json` | Encoded packets, signatures, a key agreement and negative cases, made with **throwaway** keys |
| `test-vectors/vectors.txt` | The same data as flat `key = value` lines, for implementations without a JSON parser |
| [`../../tools/hl/codec.mjs`](../../tools/hl/codec.mjs) | Reference codec (JavaScript). `node tools/hl-vectors.mjs` regenerates the vectors from it |
| [`CRISIS-CENTRE.md`](CRISIS-CENTRE.md) | What the crisis centre's software has to do with reports, receipts and confirmations |

Every key in the vectors is derived from a public seed string. Never use them on a real unit.

## 1. Transport

A Holdline packet is the payload of one Meshtastic data packet on port **300** (private application range). The payload limit is **231 bytes**: the Data payload field holds 233 (`DATA_PAYLOAD_LEN`), but Meshtastic adds a 2-byte `bitfield` to every packet a node originates, and with it 233 bytes no longer fit in a 255-byte LoRa frame. All multi-byte integers are little-endian.

- ALERT, FAQ, CANCEL, KEYS and RECEIPT are sent as a **broadcast** on the authority channel.
- QUESTION and STATUS are sent to the **node number of a crisis-centre radio**, taken from the key bulletin.
- Holdline packets are encrypted with the channel key only, never wrapped in Meshtastic's per-peer PKI: relays must be able to read the header.

## 2. Packet header (14 bytes, every radio packet)

| Offset | Field | Size | Notes |
|---|---|---|---|
| 0 | `version` | 1 | 1 |
| 1 | `type` | 1 | 1 ALERT, 2 FAQ, 3 QUESTION, 4 CANCEL, 5 KEYS, 6 BUNDLE (wired only), 7 STATUS, 8 RECEIPT |
| 2 | `msg_id` | 4 | unique per sender; reassembly and dedup key |
| 6 | `part` | 1 | 0-based |
| 7 | `parts` | 1 | total; at most 8 for ALERT / FAQ / CANCEL, 24 for KEYS, 1 for QUESTION / STATUS / RECEIPT |
| 8 | `key_id` | 2 | operational key (ALERT / FAQ / CANCEL), root id (KEYS / BUNDLE), 0 (QUESTION / STATUS / RECEIPT) |
| 10 | `epoch` | 4 | key epoch (ALERT / FAQ / CANCEL), bulletin serial (KEYS / BUNDLE), `unit_id` (QUESTION / STATUS), 0 (RECEIPT) |

Up to 217 bytes of chunk follow. Every part except the last carries exactly 217 bytes, so a message can be split in only one way. The chunks in order form the **message**.

KEYS needs more than 8 parts because a hybrid root signature is 3,373 bytes; the limit of 8 in SPEC 6.1 applies to the frequent message types.

**Sealed form** (at rest and on wired links): one header with `part` = 0, followed by the whole message.

## 3. Signed messages

| Type | Message | Signed by |
|---|---|---|
| ALERT, FAQ, CANCEL | `body \|\| ed25519_sig(64)` | an operational key from a key bulletin |
| KEYS, BUNDLE | `body \|\| ed25519_sig(64) \|\| mldsa65_sig(3309)` | a root key; **both** signatures must verify |

`body` is the protobuf message from `holdline.proto`. The signed bytes are

```
context || version(1) || type(1) || msg_id(4) || key_id(2) || epoch(4) || body
```

with `context` = ASCII `HLv1-msg` for operational signatures and `HLv1-root` for root signatures. `part` and `parts` are not signed. Signatures cover the body bytes as sent; a verifier never re-encodes. ML-DSA-65 is used in FIPS 204 pure mode with an empty context string.

### What a unit checks before it shows anything

1. All parts are present; the message reassembles.
2. `key_id` and `epoch` name a key in a root-verified bulletin (a key missing from the newest bulletin is revoked).
3. The Ed25519 signature verifies.
4. The body decodes: valid UTF-8, 1 to 4 languages, the original language is among them.
5. `issued_at` (or `published_at`) lies inside the key's validity window; an alert lives at most 7 days.
6. The key's `scope` covers one of the unit's region codes (empty scope = any).
7. ALERT: not expired, not cancelled, not already held. CANCEL: signed by the same `key_id` as the alert. FAQ: newer than a stored entry with the same `faq_id`.

A stored alert is verified again every time it is read for the screen. The screen shows when the alert was issued.

A part of a longer message is relayed **before** all of this, on the header alone (section 6).

### Forged parts

A part cannot be verified alone, and the channel cipher (AES-CTR) does not notice a changed bit. So that forged or altered parts do not block a real message, a unit

- recognises a duplicate by its content. Stock Meshtastic drops every packet whose sender and packet id it has heard before; a unit accepts up to 4 different contents under one sender and id.
- keeps several different chunks per part: up to 4 when the message has at most 4 parts, otherwise up to 2. It tries the combinations, the newest chunks first and at most 16, until one verifies.
- keeps the parts of a KEYS bulletin for 24 hours (of other messages for 15 minutes), so that a repeated broadcast fills the gaps of the first. There is room for 3 bulletins in progress; when a fourth arrives, the one with the fewest parts gives way.

This makes the attack more expensive, not impossible: whoever sends more altered copies of a part than a unit keeps, each time ahead of the genuine one, still blocks the message for the units in his range.

### Time without a clock

Most units have no battery-backed clock. A unit's time is the maximum of its RTC (if set by GPS or the phone) and the newest authentic timestamp it has seen plus the uptime since. A timestamp counts if a root signed it, or an operational key whose `scope` covers the unit. The time is stored in flash, separately for each signer, with every new timestamp and otherwise every six hours. Through a restart and through deep sleep the unit goes on counting; after a power cut it goes on from the stored time. It goes back in one case only: when a bulletin no longer lists an operational key, the time that key has set is forgotten, and the newest one of the other signers counts. Without any clock a unit may accept an alert that expired after the newest message it knows; the time of issue on the screen tells the reader.

## 4. QUESTION (type 3)

A single packet; `msg_id` is the unit's question counter and `epoch` carries the `unit_id`.

```
header(14) || AES-256-GCM ciphertext || tag(12)
plaintext = lang(2 ASCII) || category(1) || battery(1; 0..100, 255 = unknown) || text (UTF-8, at most 200 bytes)
nonce     = unit_id(4) || question_id(4) || 00 00 00 01
AAD       = the 14 header bytes
key       = the per-unit key from provisioning (section 5)
```

The language and the category are inside the ciphertext. The question counter is the nonce counter: a unit reserves counter values in flash in blocks of 16 before using them, so a power cut cannot make it reuse one. If the stored counter is lost, the unit goes on from a random value of at least 2^24. Question ids of one unit are therefore unique, but not always consecutive.

**Question reference.** The authority answers by publishing an FAQ entry. `Faq.answers_question_ref` = the first 4 bytes (little-endian; 0 is replaced by 1) of `HMAC-SHA-512(unit_key, "HLv2-qref" || unit_id(4) || question_id(4))`. Only the asking unit and the authority can compute it, so the public FAQ does not say who asked.

Limits (defaults; the bundle can change the first two): 1 question per 10 minutes and 10 per 24 hours per unit; each question is transmitted at most 3 times (at once, after 10 minutes, after 1 hour), and not again once a RECEIPT has confirmed it (section 9).

## 5. Provisioning (wired)

### Key agreement

Hybrid ML-KEM-768 + X25519. The unit generates both key pairs and sends the public keys; the station encapsulates and sends `mlkem_ct(1088) || x25519_station_pub(32) || unit_id(4)`.

```
salt     = SHA-512("HLv2 unit-key" || mlkem_pub || x25519_unit_pub || mlkem_ct || x25519_station_pub)
unit_key = HKDF-SHA-512(ikm = mlkem_ss || x25519_ss, salt, info = "holdline unit key v2" || unit_id(4), 32 bytes)
confirm  = HMAC-SHA-512(unit_key, "HLv2-kc" || salt)[0..16]
```

The unit returns `confirm`; the station compares it with its own. `salt` is the whole hash, 64 bytes. Firmware up to 0.0.5-dev did the same with SHA-256 and the labels `HLv1`/`v1`; the two do not agree on a key, and the station notices it here.

### Bundle

Type 6, root-signed, sealed form. It carries the regions, the channel name and key, the modem preset, the remote-admin key, additional roots, the current key bulletins, the role, the question limits and how often the units report. A unit accepts a bundle only from a root **compiled into its firmware**; roots added by a bundle are trusted for key bulletins, not for bundles. After `LOCK` a unit refuses a new key agreement; a bundle with a higher serial from the same root is still accepted.

### Local link

Requests and replies travel in the Meshtastic client API (USB serial or the paired phone) as data packets on port 300 addressed to the unit's own node number. A unit accepts them from that API only, never from the radio. In a locked household unit the rest of the API returns neither the channel key nor the node's private key, and no files.

```
request:  A1 | op      | seq u16 | total u16 | data (at most 227 B)
reply:    A1 | op|0x80 | status  | seq u16   | total u16 | data (at most 226 B)
```

| Op | Name | Request | Reply data |
|---|---|---|---|
| 01 | HELLO | | flags, `unit_id`, version, language, node number, version floor, board |
| 02 | KEM_BEGIN | | `total` = number of chunks to read |
| 03 | READ | `seq` | chunk of what KEM_BEGIN or ALERT has prepared |
| 04 | WRITE | `seq`, `total`, data | upload buffer, at most 24 KiB |
| 05 | KEM_FINISH | (upload) | `confirm(16)` |
| 06 | BUNDLE | (upload: sealed bundle) | |
| 07 | SET_LANG | 2-letter code | |
| 08 | LOCK | | unit restarts |
| 09 | ASK | `category(1) \|\| text` | seconds to wait, if rate limited |
| 0a | SEALED | (upload: sealed KEYS) | |
| 0b | ALERT | nothing, or `index(1)` | `total` = number of chunks to read; 0 = no such alert |
| 0c | CONFIRM | `msg_id(4)` of an alert that somebody has read | |
| 0d | REPORT | | `flags(1) \|\| seconds since the last report(4) \|\| seconds until the next one(4)` |
| 0e | QUESTIONS | | for each of the unit's questions, newest first: `question_id(4) \|\| state(1)` |
| 10 | UPDATE_BEGIN | manifest length; upload = `manifest.json \|\| manifest.sig` | |
| 11 | UPDATE_DATA | image bytes | |
| 12 | UPDATE_END | | unit restarts |

After KEM_BEGIN, READ returns `mlkem_pub(1184) || x25519_pub(32)`. After ALERT it returns one of the alerts that are valid now, verified again and in the unit's language: `msg_id(4) || severity(1) || flags(1) || issued_at(4) || expires_at(4) || language(2) || text`. Index 0, or no index, is the newest one. Flag 2 = original text, no translation was sent. Flag 4 = somebody has confirmed the alert, flag 8 = the crisis centre knows that. Flag 1 (no longer valid) came only from firmware up to 0.0.2, which had no index either and showed an alert after its end.

The flags of HELLO: 1 activated, 2 has its unit key, 4 has a bundle, 8 relay router, 16 knows CONFIRM, REPORT and QUESTIONS, 128 trusts the published test keys. The flags of REPORT: 1 the unit reports at all, 2 the crisis centre has the last report; a time of 0xffffffff means never. The state of a question: 1 waiting to be sent, 2 sent, 3 answered, 4 arrived at the crisis centre. CONFIRM returns `EXPIRED` for an alert that is not valid any more.

UPDATE_DATA has no offset: the unit appends what it gets. Whoever sends an update and misses a reply starts again with UPDATE_BEGIN.

`status` is the result code of the unit engine (`hl::Result` in [`../household/core/hl_base.h`](../household/core/hl_base.h)); 0 is success.

## 6. Relay policy

A unit rebroadcasts a received packet only if it is on port 300, its header is well formed and it is either

- type ALERT, FAQ, CANCEL or KEYS, sent as a broadcast,
- type RECEIPT, a single part, sent as a broadcast from a crisis-centre node number, or
- type QUESTION or STATUS, a single part, addressed to a crisis-centre node number from a verified bulletin.

Everything else is dropped, also what the unit cannot decrypt. A forged alert may therefore be relayed, but it is never displayed.

Rate limits, per relaying unit:

| Packets | Burst | Then |
|---|---|---|
| ALERT and CANCEL | 40 | 120 per hour |
| FAQ | 40 | 120 per hour |
| KEYS | 40 | 120 per hour |
| QUESTION, all together | 20 | 60 per hour, and 6 per hour per source node |
| STATUS, all together | 60 | 360 per hour, and 12 per hour per source node |
| RECEIPT | 20 | 120 per hour |
| ALERT and CANCEL that the unit has verified, in addition | 24 | 60 per hour |

The same packet is relayed at most twice. A unit stops relaying STATUS and RECEIPT when half of its duty cycle is used up; the last quarter is kept for parts of alerts and cancellations the unit has verified. Where several packets wait to be sent, ALERT and CANCEL go first, then QUESTION, and STATUS and RECEIPT last. Parts that the limits held back are relayed as soon as the whole message verifies. All this keeps the way free for a real alert while somebody repeats recorded packets.

A household drops its pending rebroadcast after it has heard **two** other rebroadcasts of the same packet (stock Meshtastic: one); altered copies do not count. The hop count is not authenticated, so when a copy without hops left comes first, a later one with more hops is still relayed. See [`../DECISIONS.md`](../DECISIONS.md).

## 7. Sizes

The alert of the website demo, as real packets (header and signature included):

| Languages | Body | Signed message | Packets |
|---|---|---|---|
| PL | 111 B | 175 B | 1 |
| PL + CS | 207 B | 271 B | 2 |
| PL + CS + EN | 303 B | 367 B | 2 |

The website demo counts text bytes only (89 / 182 / 275 B) and therefore shows PL + CS as one packet. A KEYS bulletin with two keys is 3,527 bytes: 17 packets.

## 8. STATUS (type 7)

What a unit reports about itself: whether it works, which firmware it runs, and what has become of the alerts. Only the crisis centre can read it. It never contains the unit's position.

A single packet, addressed like a QUESTION. `msg_id` is the number of the report, from a counter of its own, and `epoch` carries the `unit_id`.

```
header(14) || AES-256-GCM ciphertext || tag(12)
nonce     = unit_id(4) || report number(4) || 00 00 00 02
AAD       = the 14 header bytes
key       = the per-unit key from provisioning (section 5)
```

The counter is handled like the one of the questions (section 4): reserved in flash before use, and when it is lost, the unit goes on from a random value of at least 2^24. Every transmission has a new number, so nothing is ever encrypted twice with one nonce.

### Plaintext

| Offset | Field | Size | Notes |
|---|---|---|---|
| 0 | `format` | 1 | 1 |
| 1 | `reason` | 1 | 1 regular, 2 the first one after the activation or with a new firmware, 3 an alert has arrived |
| 2 | `battery` | 1 | 0..100 %, 255 = unknown |
| 3 | `flags` | 1 | 1 = on external power, 2 = relay router |
| 4 | `n` | 1 | number of alerts that follow, 0 to 4 |
| 5 | alerts | 5 n | newest first, for each: `msg_id(4) \|\| state(1)`. State bits: 1 the unit has it and shows it, 2 confirmed on the unit, 4 confirmed in the app |

With `reason` 3 it ends here. Otherwise it goes on:

| Offset | Field | Size | Notes |
|---|---|---|---|
| +0 | `version` | 4 | `major << 22 \| minor << 12 \| patch << 1 \| release`; `release` is 0 for a pre-release such as `0.0.4-dev`. A higher number is a newer version |
| +4 | `uptime_h` | 2 | hours since the start |
| +6 | `starts` | 2 | since the activation; the start right after it is the first |
| +8 | `crashes` | 1 | those of them that followed a crash |
| +9 | `restart_reason` | 1 | of the last start: 0 unknown, 1 switched on, 2 restart on purpose (update, settings), 3 crash, 4 the supply voltage collapsed, 5 woken after it had been off or the battery empty |
| +10 | `error` | 1 | Meshtastic's last critical error since the start (`CriticalErrorCode`), 0 = none |
| +11 | `refused` | 1 | messages the unit has refused since the last regular report that was confirmed, at most 255 |
| +12 | `refused_why` | 1 | result code of the last one (`hl::Result`), e.g. 6 = signed with a key the unit does not know |
| +13 | `hops` | 1 | that the last packet of a crisis-centre radio needed to get here, 255 = none heard since the start |
| +14 | `snr` | 1 | of that packet, signed, in dB |
| +15 | `rssi` | 1 | of that packet, in -dBm |
| +16 | `silent_min` | 2 | minutes since that packet, 65535 = more, or none |
| +18 | `bulletin` | 4 | serial of the key bulletin the unit uses, of the root that signed its bundle |

`starts` and `crashes` wrap around; the difference to the previous report counts. SNR and RSSI are those of the last hop, so they describe the nearest relay unless `hops` is 0. A reader ignores bytes after the ones it knows: later firmware may append fields.

`reason` 3 has no details because a whole town reports at once after an alert, and 22 bytes less save a fifth of the air time.

### When a unit reports

| Reason | When |
|---|---|
| first | 1 to 10 minutes after the start |
| regular | at a random time in the first 6 hours after any other start, then every 18 to 30 hours. While nobody confirms, the next two come after 1 to 1.5 and 4 to 6 hours |
| alert | once in each of these periods after the alert: 0 to 1, 1 to 2, 2 to 4, 4 to 8, ... windows; at a random moment in the first one, and at about the same place in the others. The last period begins less than a day after the alert. From the third report on, only while an alert is valid |

`Bundle.report_interval_s` changes the regular interval, `Alert.report_window_s` the window (30 minutes unless the alert says otherwise). Both can switch the reports off. A unit waits while the radio channel is busy for more than a quarter of the time or half of its duty cycle is used up.

**The air shows who sends and when.** The content is encrypted, but every packet carries the number of the unit in the open, and whoever listens can count packets. So nothing a person does causes a report, moves one or changes its length: a confirmation waits for the next report that is due anyway. Otherwise a listener would learn in which homes somebody has just pressed the button. The price is a delay. The next report is never further away than one window or, later on, about as long as the alert is old: a confirmation two hours after the alert is with the centre within two hours, mostly sooner.

**The window follows from the number of units.** One report after an alert takes 0.7 s of air time (LongFast), and the busiest place, usually the crisis centre itself, hears about seven copies of it (`core/test/test_sim.cpp`). With 30 s for each unit, the reports take a sixth of the channel there. The default of 30 minutes is therefore enough for 60 units; for a larger network the crisis centre sets `report_window_s`, for a test with three units 60 s. With about 2,900 units the window reaches its maximum of a day; such a network needs more crisis-centre radios or a faster modem preset.

## 9. RECEIPT (type 8)

The crisis centre confirms questions and reports. Without it a unit repeats a question twice more and cannot tell its owner whether anybody has it.

A single packet, sent as a broadcast: `header(14) || n × ref(4)`, 1 to 54 references. `msg_id` is any number the centre has not used lately, `key_id` and `epoch` are 0.

```
ref = first 4 bytes (little-endian) of HMAC-SHA-512(unit_key, "HLv2-rcpt" || type(1) || unit_id(4) || msg_id(4))
```

`type` is 3 for a QUESTION and 7 for a STATUS, `msg_id` the number of that question or report. Only the unit and the crisis centre can compute a reference. So a RECEIPT needs no signature and no alert key, and nobody can tell from it whose message has arrived. A made-up one hits a pending message of a unit with a probability of about 1 in 10^7 per packet, and all it can do is stop the repetition of that message. The reference differs from the question reference in the FAQ (section 4), which would otherwise show who asked.

A unit ignores references it does not know. After a RECEIPT it marks the question as arrived and does not send it again.
