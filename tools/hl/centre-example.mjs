// The crisis centre's side of reports and receipts, as a small working example and as a test.
// SPDX-License-Identifier: GPL-3.0-only
//
//   node tools/hl/centre-example.mjs <hl_unit_sim> [vectors.txt]
//
// It talks to a simulated unit (firmware/household/core/test/hl_unit_sim.cpp: the real unit engine without a radio),
// with the THROWAWAY keys of the test vectors: sends an alert, reads the unit's reports, confirms them, and follows
// what the unit's owner does. firmware/protocol/CRISIS-CENTRE.md explains what the real software has to do besides.
import { ed25519 } from '@noble/curves/ed25519.js';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import * as hl from './codec.mjs';

const vectorsFile = process.argv[3] ?? fileURLToPath(new URL('../../firmware/protocol/test-vectors/vectors.txt', import.meta.url));
const V = Object.fromEntries(readFileSync(vectorsFile, 'utf8').split('\n').map((l) => l.split(' = ')).filter((x) => x.length === 2));
const NOW = Number(V.now);

// ---- what a crisis centre keeps
export class Centre {
  /** `units`: unit_id -> per-unit key. `sign`: signs bytes with the operational alert key `key_id` of `epoch`. */
  constructor({ units, sign, key_id, epoch }) {
    Object.assign(this, { sign, key_id, epoch, alerts: new Map(), pending: [], receipts: 0 });
    this.units = new Map([...units].map(([unit_id, key]) => [unit_id, { unit_id, key, seen: new Set(), last: null, alerts: new Map() }]));
  }

  /** The packets of an alert. The more units there are, the more time they get to report. */
  alert(msg_id, fields) {
    const body = hl.encodeAlert({ template_code: 0, original_lang: fields.texts[0].lang, report_window_s: hl.reportWindow(this.units.size), ...fields });
    const h = { type: hl.Type.ALERT, msg_id, key_id: this.key_id, epoch: this.epoch };
    this.alerts.set(msg_id, { sent_at: fields.issued_at, window: hl.decodeAlert(body).report_window_s });
    return hl.split(h, hl.signMessage(h, body, this.sign));
  }

  /** A packet on port 300 that is addressed to one of the centre's radios. `at`: seconds since 1970. */
  receive(packet, at) {
    const h = hl.decodeHeader(packet);
    const unit = this.units.get(h.epoch); // QUESTION and STATUS carry the unit_id here
    if (!unit || (h.type !== hl.Type.QUESTION && h.type !== hl.Type.STATUS)) return null;
    let message;
    try { message = h.type === hl.Type.STATUS ? hl.openStatus(packet, unit.key) : hl.openQuestion(packet, unit.key); } catch { return null; } // forged or damaged
    // Confirm it also when it has come before: then the unit has missed the first receipt.
    this.pending.push(hl.receiptRef(unit.key, h.type, unit.unit_id, h.msg_id));
    const id = `${h.type}:${h.msg_id}`;
    if (unit.seen.has(id)) return null; // a repeat, or somebody has recorded and sent it again
    unit.seen.add(id);
    if (h.type === hl.Type.STATUS) {
      unit.last = { ...message, at, details: message.details ?? unit.last?.details };
      for (const a of message.alerts) unit.alerts.set(a.msg_id, (unit.alerts.get(a.msg_id) ?? 0) | a.state);
    }
    return message;
  }

  /** The RECEIPT for everything received since the last one. Collect for half a minute, then send it as a broadcast. */
  receipt() {
    const refs = [...new Set(this.pending.splice(0, hl.MAX_RECEIPTS))];
    return refs.length ? hl.encodeReceipt(refs, (0x52000000 + this.receipts++) >>> 0) : null;
  }

  /** What has become of an alert in every unit. Nobody heard after two windows and a bit: something is wrong there. */
  reach(msg_id, at) {
    const { sent_at, window } = this.alerts.get(msg_id);
    return [...this.units.values()].map((u) => {
      const state = u.alerts.get(msg_id) ?? 0;
      const text = state & ~hl.AlertState.RECEIVED ? 'confirmed' : state ? 'received' : at - sent_at > 2.5 * window + 120 ? 'no answer' : 'waiting';
      return { unit_id: u.unit_id, state: text };
    });
  }

  /** Units that do not run `version` (packed) yet, and units that have been silent for a day and a half. */
  outdated(version) { return [...this.units.values()].filter((u) => u.last?.details && u.last.details.version_packed < version).map((u) => u.unit_id); }
  silent(at) { return [...this.units.values()].filter((u) => !u.last || at - u.last.at > 36 * 3600).map((u) => u.unit_id); }
}

// ---- the simulated unit
class SimulatedUnit {
  constructor(binary) {
    this.child = spawn(binary, [vectorsFile], { stdio: ['pipe', 'pipe', 'inherit'] });
    this.lines = createInterface({ input: this.child.stdout })[Symbol.asyncIterator]();
    this.events = [];
  }
  async run(command) {
    this.child.stdin.write(command + '\n');
    for (;;) {
      const { value, done } = await this.lines.next();
      if (done) throw new Error('the simulated unit has ended');
      if (value.startsWith('event ')) this.events.push(value.slice(6));
      else return value.split(' ').slice(1);
    }
  }
  close() { this.child.stdin.end(); }
}

const unit = new SimulatedUnit(process.argv[2]);
const unit_id = Number(V['unit.unit_id']);
const secret = hl.unhex(V['operational.cieszyn.secret']);
const centre = new Centre({
  units: [[unit_id, hl.unhex(V['unit.key'])], [0x0b0b0b0b, new Uint8Array(32).fill(1)]], // the second one never answers
  sign: (bytes) => ed25519.sign(bytes, secret), key_id: 0x0201, epoch: 7,
});
let clock = NOW;
const wait = async (seconds) => { clock += seconds; await unit.run(`advance ${seconds}`); };
/** The next report, received and confirmed. */
const report = async () => {
  const [waited, , packet] = await unit.run('report');
  clock += Number(waited);
  const message = centre.receive(hl.unhex(packet), clock);
  assert.ok(message, 'the centre can read the report');
  assert.equal(centre.receive(hl.unhex(packet), clock), null, 'a second copy is not news');
  unit.events.length = 0;
  assert.deepEqual(await unit.run(`radio ${hl.hex(centre.receipt())}`), ['ok']);
  assert.deepEqual(unit.events, ['receipt 0'], 'the unit knows that its report has arrived');
  return { ...message, waited: Number(waited) };
};

// Activation: the unit introduces itself within ten minutes.
await unit.run(`publisher ${V['roots.cz.ed25519_public']} ${V['roots.cz.mldsa65_public']} host-sim 0.0.5-dev`);
await unit.run('board 80 2 -7 -105');
assert.deepEqual(await unit.run('provision'), ['ok']);
await unit.run('reboot');
let r = await report();
assert.equal(r.reason, hl.StatusReason.FIRST);
assert.equal(r.battery, 80);
assert.deepEqual([r.details.version, r.details.hops, r.details.snr, r.details.rssi], ['0.0.5-pre', 2, -7, -105]);
assert.deepEqual(centre.outdated(hl.packVersion(0, 0, 6, true)), [unit_id]); // 0.0.6-dev: the first version with SHA-512
assert.deepEqual(centre.silent(clock), [0x0b0b0b0b]);
console.log(`first report after ${r.waited} s: version ${r.details.version}, battery ${r.battery} %, ${r.details.hops} hops away`);

// An alert: the unit has it, then somebody presses the button, and the unit that never answers stands out.
const alertId = 0xa7000001;
const packets = centre.alert(alertId, { severity: 3, issued_at: clock, expires_at: clock + 6 * 3600, texts: [{ lang: 'cs', text: 'Zkouška: jděte do krytu.' }] });
for (const p of packets) assert.deepEqual(await unit.run(`radio ${hl.hex(p)}`), ['ok']);
const states = () => centre.reach(alertId, clock).map((x) => x.state);
assert.deepEqual(states(), ['waiting', 'waiting']);
do r = await report(); while (r.reason !== hl.StatusReason.ALERT);
assert.deepEqual(states(), ['received', 'waiting']);
console.log(`alert received, reported after ${clock - NOW} s in all`);
assert.deepEqual(await unit.run(`confirm ${alertId.toString(16)}`), ['1']);
do r = await report(); while (r.reason !== hl.StatusReason.ALERT);
assert.deepEqual(states()[0], 'confirmed');
await wait(600);
assert.deepEqual(states(), ['confirmed', 'no answer']);
console.log(`confirmed by a person, reported ${r.waited} s later; the other unit: ${states()[1]}`);

// A question: once the centre has confirmed it, the unit does not send it again.
const text = new TextEncoder().encode('Kdy půjde proud?');
await unit.run(`local ${hl.hex(new Uint8Array([0xa1, 0x09, 0, 0, 0, 0, 3, ...text]))}`);
const [, question] = await unit.run('tx');
assert.equal(centre.receive(hl.unhex(question), clock).text, 'Kdy půjde proud?');
assert.deepEqual(await unit.run('questions'), ['1:sent']);
await unit.run(`radio ${hl.hex(centre.receipt())}`);
assert.deepEqual(await unit.run('questions'), ['1:arrived']);
await wait(7200);
assert.deepEqual(await unit.run('tx'), ['none']);
console.log('question arrived, the unit shows it and does not repeat it');
unit.close();
