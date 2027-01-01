# Reports, receipts and confirmations: the crisis centre's side

The units in this repository report to the crisis centre (STATUS), expect it to confirm what has arrived (RECEIPT), and tell it who has read an alert. The software of the crisis centre is not public. This document says what it has to do, so that whoever maintains it can add it without reading the unit's code. The bytes are in [`README.md`](README.md), sections 8 and 9.

[`tools/hl/centre-example.mjs`](../../tools/hl/centre-example.mjs) is a crisis centre in 100 lines that does all of this, against a simulated unit. [`tools/hl/codec.mjs`](../../tools/hl/codec.mjs) has every function that is named here.

## What there is to do

| # | Where | What |
|---|---|---|
| 1 | Firmware of the centre's radio | Rebuild it on this version, and let it send RECEIPT |
| 2 | Server | Open and store packets of type 7 |
| 3 | Server | Confirm every question and every report with packets of type 8 |
| 4 | Server | Put `report_window_s` into every alert |
| 5 | Console | For each alert: which units have it, where somebody has confirmed it, which ones do not answer |
| 6 | Console | For each unit: firmware version, battery, signal, last report |
| 7 | Server and activation | SHA-512 in place of SHA-256 (section 10) |
| 8 | Server and keys | Get ready for ML-DSA in the signature of alerts (section 11) |

Nothing changes for alerts, cancellations, key bulletins and the packets of questions. A centre that leaves out 1 to 6 still works with the new units: they send each question three times as before and their reports in vain. Without 7 it can activate no new unit, and units do not recognise its answers and receipts. 8 is preparation: units do not verify that signature yet.

## 1. The radio

The private build replaces `holdlineGatewayMayOriginate()`. It has to let type 8 pass:

```cpp
bool holdlineGatewayMayOriginate(const meshtastic_MeshPacket *p)
{
    hl::Header h;
    if (!hl::parseHeader(hl::Bytes(p->decoded.payload.bytes, p->decoded.payload.size), h))
        return false;
    switch (h.type) {
    case hl::kAlert: case hl::kFaq: case hl::kCancel: case hl::kKeys: // as before
    case hl::kReceipt: // new
        return p->to == NODENUM_BROADCAST;
    default:
        return false;
    }
}
```

Packets of type 7 that are addressed to the radio reach the program on its USB port by themselves, like questions. If the private build has patches of its own for Meshtastic, move them to the version in [`../household/UPSTREAM`](../household/UPSTREAM). Two of our patches are new and the private build needs them too: `NextHopRouter::sniffReceived` and `useReceivedPayload` ([`../household/README.md`](../household/README.md), "The hooks").

Every node number of the centre has to be in the key bulletin, as for questions. Units send their reports only to those, and relay receipts only from those. A radio computes its number from its own key. One that has been erased or replaced has another number, so keep a backup of the key (`security.private_key`), or plan a new bulletin.

For the packets that the server hands to the radio:

- **Set `hop_limit` to 3.** A packet without it leaves the radio with 0 hops: only direct neighbours hear it, and none of them relays it. Meshtastic fills the field in by itself only when `want_ack` is set.
- **Repeat the same bytes.** To send a message again, hand over the stored packets with the same `msg_id`, each with a new Meshtastic packet id. Units fill the gaps of the first broadcast with them. A bulletin with a new `msg_id` starts from nothing.
- **Watch the queue.** It holds 16 packets, and `QueueStatus.free` says how many more fit. One too many is refused (`res` 32). An alert goes ahead of all others, and when the queue is full, it pushes one of them out without telling you. So after an alert, send again what was waiting.

## 2. Reports (type 7)

```js
const s = openStatus(payload, unitKey(decodeHeader(payload).epoch)); // throws when it is forged or damaged
```

`epoch` in the header is the `unit_id`; it selects the key from the activation. Rules:

- **Once.** Store each pair of `unit_id` and `report_id` once. The same packet can arrive several times, through several radios, or be recorded and sent again. The report number of one unit grows, but after a loss of its counter it goes on from a high random number, so do not reject smaller or larger ones; only repeated ones.
- **`details` may be missing.** Reports after an alert (`reason` 3) have none. Keep the last ones you know.
- **`alerts`** lists up to four alerts the unit holds, with their state: 1 = has it, 2 = confirmed with the button, 4 = confirmed in the app. States only add up. Combine them over all reports of the unit.
- **An alert that is missing** in a later report was cancelled or replaced on the unit. If you have cancelled an alert and a unit still lists it, that unit has not heard the cancellation. Send it again.
- **The time** of a report is when it arrives. Units do not send one.

A possible table:

```sql
CREATE TABLE unit_report (
  unit_id     INTEGER NOT NULL,
  report_id   INTEGER NOT NULL,
  received_at INTEGER NOT NULL,          -- seconds since 1970, the server's clock
  reason      INTEGER NOT NULL,          -- 1 regular, 2 first, 3 after an alert
  battery     INTEGER,                   -- percent, NULL = unknown (255)
  version     INTEGER,                   -- packed; a higher number is newer. NULL without details
  details     TEXT,                      -- JSON of the rest
  PRIMARY KEY (unit_id, report_id)
);
CREATE TABLE unit_alert (
  unit_id INTEGER NOT NULL, alert_msg_id INTEGER NOT NULL,
  state   INTEGER NOT NULL,              -- bits, only ever added: state = state | new
  first_at INTEGER NOT NULL, confirmed_at INTEGER,
  PRIMARY KEY (unit_id, alert_msg_id)
);
```

## 3. Receipts (type 8)

```js
const ref = receiptRef(unitKey, 3 /* or 7 */, unit_id, msg_id); // msg_id from the header of the question or report
const packet = encodeReceipt(refs, anyNewNumber); // 1 to 54 references; send it as a broadcast on port 300
```

- Confirm **every** question and every report that could be opened, also one that has come before: the unit repeats because it has missed the first receipt.
- Confirm only what is safely stored. The unit shows "question reached the centre" to a person who relies on it.
- Collect. One packet confirms up to 54 messages. Send it 30 seconds after the first message in it. After an alert that is a few packets instead of hundreds.
- Not more than one RECEIPT in 30 seconds, and none while the parts of an alert are being sent. Relays pass 20 at once and then 120 an hour. With one every 20 seconds they begin to drop them after 19 minutes.
- No signature, no alert key, no operator. The machine can do this alone.

## 4. Alerts

Set `report_window_s` in the signed body of every alert:

```js
report_window_s: reportWindow(numberOfActiveUnits) // 30 s for each, at least 60 s, at most a day
```

Without it the units take 30 minutes. That is enough for 60 of them; with more, reports get lost in the crowd and healthy units look broken. For a test with a few units on the table use 60: then the first reports come within a minute. `0xffffffff` switches the reports about this alert off, for example for a repeated test of the siren.

## 5. Who has the alert

For each unit in the alert's area:

| Show | When |
|---|---|
| confirmed | bit 2 or 4 is set |
| received, nobody has confirmed it | bit 1 is set |
| waiting | no report about it yet, and less than 2.5 windows and two minutes have passed |
| **no answer** | the same, later than that. Two reports were due by then |
| does not report | it runs firmware older than 0.0.4 (no report ever, and no flag 16 in HELLO at its activation), its reports are switched off, or it is a relay without a key |

"No answer" means that the unit does not work, has no power, or is out of reach. It does not say which. The last regular report often does: a battery at 5 %, or many hops with a weak signal.

Relays report as well, if they have a key. So do the key agreement with every device, not only with households. A relay can be locked without it, but then it never reports, and a locked unit takes no key any more: it has to be erased and activated again.

A confirmation takes a while on purpose: at most one window while the alert is new, later at most about as long as the alert is old. The console should say so, or operators will call people who have pressed the button a minute ago. The reason is in [`README.md`](README.md), section 8.

## 6. The units

- **Not updated:** `version < packVersion(0, 0, 6, true)`, which is everything before `0.0.6-dev`, the first version with SHA-512 (section 10). Compare the packed numbers, not texts. A pre-release such as `0.0.6-dev` counts as older than `0.0.6`, and an ordinary CI build calls itself `0.0.0-dev`.
- **Silent:** no report for 36 hours. Regular ones come every 18 to 30 hours.
- **Keys not up to date:** `bulletin` is smaller than the serial of the bulletin you sent last. Such a unit will refuse alerts signed with a newer key. `refused` greater than 0 with `refused_why` 6 (unknown key) says that this has happened already.
- **Unstable:** `crashes` has grown since the last report, or `starts` grows by several a day.
- **Cannot hear you:** `silent_min` is large although you have sent something, or `hops` is `null`. The unit reaches the centre, but the centre does not reach the unit.

The interval of the regular reports is `report_interval_s` in the bundle: 0 = about once a day, `0xffffffff` = the units of this bundle report nothing. It takes effect when a unit gets the bundle, by cable.

## 7. Moving over

1. Update the centre's own radio, then the relay routers, then the households. A unit with older firmware does not relay types 7 and 8, so the reports of the homes behind it do not arrive.
2. Until a home has been updated, show "does not report", not "no answer".
3. Units that are updated need no new activation. The key from their activation is used for the reports too, and it stays valid with SHA-512 (section 10).

## 8. Personal data

A report belongs to a household, and a confirmation says that somebody was at home and at what time, more or less. For whoever runs the network that means at least: a legal basis and an assessment of the risks before the first unit reports, a clear notice to the households when they get the unit, access only for those who need it during an event, and an end: delete confirmations when the event is closed, and keep the regular reports for weeks, not years. The unit shows its owner what it reports (Ask the crisis centre → Report to the centre); the notice should say the same.

## 9. Testing without hardware

```bash
node tools/hl/centre-example.mjs build/core/hl_unit_sim
```

`hl_unit_sim` is the real unit engine on stdin and stdout, with the published test keys. For the tests of your own software these commands matter most:

| Command | Does |
|---|---|
| `provision` | activates the unit with the bundle and the key of the test vectors |
| `radio <packet>` | the unit hears a broadcast: an alert, a RECEIPT |
| `report` | lets time pass until the unit sends its next report, and prints it |
| `confirm <msg_id>` | somebody presses the button |
| `tx` | the next question packet |
| `questions` | the state of the questions: `1:sent`, `1:arrived` |
| `board <battery> <hops> <snr> <rssi>` | what the next reports say |

`status`, `status_alert` and `receipt` in the test vectors fix the bytes for an implementation in another language.

A change is finished when these pass:

1. An alert to a simulated unit: the console shows "waiting", then "received", after `confirm` and the next report "confirmed".
2. A second unit that is switched off: "no answer" after 2.5 windows and two minutes, not earlier.
3. The same report twice: stored once, confirmed twice.
4. A report with one changed bit, or with the key of another unit: neither stored nor confirmed.
5. A question: after the RECEIPT the unit says `arrived`, and `tx` does not give it again.
6. A report from `0.0.5-dev` on the list of units that need an update, one from `0.0.6-dev` not.

## 10. SHA-512 in place of SHA-256

From the first firmware after 0.0.5-dev on, units use SHA-512 for everything they share with the centre. Four things change; the packets keep their form and length.

| What | Before | Now |
|---|---|---|
| Activation: `salt`, `unit_key`, `confirm` | SHA-256, HKDF and HMAC with it; labels `HLv1 unit-key`, `holdline unit key v1`, `HLv1-kc` | SHA-512, HKDF and HMAC with it; labels `HLv2 unit-key`, `holdline unit key v2`, `HLv2-kc`. `salt` is 64 bytes long, `unit_key` still 32, `confirm` still 16 |
| `Faq.answers_question_ref` | `HMAC-SHA-256`, label `HLv1-qref` | `HMAC-SHA-512`, label `HLv2-qref` |
| References in a RECEIPT | `HMAC-SHA-256`, label `HLv1-rcpt` | `HMAC-SHA-512`, label `HLv2-rcpt` |
| Test vectors, with the development root key | seeds from SHA-256 | seeds from SHA-512, cut to 32 bytes. All throwaway keys are new |

The labels of the signatures, `HLv1-msg` and `HLv1-root`, stay: nothing about them has changed. So does the encryption of questions and reports.

`deriveUnitKey`, `questionRef` and `receiptRef` in `codec.mjs` do all of this. Check your own code against `kem.*`, `question.*` and `receipt.*` in the new test vectors.

There is no transition. Update the centre and the units together:

- **Keys that the centre has stored stay valid.** They are 32 random-looking bytes, whatever hash they came from. An activated unit keeps its key through the update too.
- **A unit with older firmware** gets its alerts as before, and the centre can still read its reports. But it takes no answer and no receipt from the new centre, and the new centre cannot activate it: `confirm` differs. Update it first, by cable, because it also refuses the new release manifests.

## 11. Signatures: get ready for ML-DSA

Alerts, FAQ entries and cancellations are signed with Ed25519 alone today. ML-DSA-65 is going to be added, so that both signatures must verify, and it has to be possible to use ML-DSA-87 in its place later ([`../crypto.json`](../crypto.json), `target`). Key bulletins and bundles carry Ed25519 and ML-DSA-65 already.

| Signed with | Public key | Signature | The alert of the website demo in three languages (LongFast) |
|---|---|---|---|
| Ed25519, as today | 32 B | 64 B | 2 packets, 4 s |
| Ed25519 and ML-DSA-65 | 32 + 1,952 B | 64 + 3,309 B | 17 packets, 36 s |
| Ed25519 and ML-DSA-87 | 32 + 2,592 B | 64 + 4,627 B | 24 packets, 50 s |

The form on the air is not fixed yet. Units of today neither show nor relay an alert of more than 8 parts. So send nothing of this before it is in [`README.md`](README.md) and the units have firmware that knows it. This much can be done now:

- **Keys.** An alert key is a set of key pairs, one for each algorithm, each from random bytes of its own. Leave room for all three algorithms.
- **No fixed sizes** for public keys, signatures and the number of parts, also in the database. `maxParts()` in the codec has the limit.
- **The bulletin decides.** `KeyEntry.alg` tells the units how to verify a key. Sign with exactly that, and refuse to sign when you do not know the number.
- **Sign once and keep the packets.** ML-DSA gives other bytes each time it signs the same alert, and parts of two signatures do not fit together.
- **Hand the packets over in portions**, as `QueueStatus.free` allows. An alert of 24 packets does not fit into the radio's queue of 16.

Meshtastic's remote administration cannot move with the rest: it rests on X25519 and SHA-256. Leave `admin_key` out of the bundles. What is to replace it: [`../DECISIONS.md`](../DECISIONS.md), "Remote administration stays off".
