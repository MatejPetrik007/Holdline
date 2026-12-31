// Drives a Holdline unit that runs as a program on this computer (nicheGraphics.h).
// SPDX-License-Identifier: GPL-3.0-only
import { ed25519 } from '@noble/curves/ed25519.js';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, openSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import * as hl from '../../../tools/hl/codec.mjs';

const vectors = readFileSync(new URL('../../protocol/test-vectors/vectors.txt', import.meta.url), 'utf8');
export const V = Object.fromEntries(vectors.split('\n').map((l) => l.split(' = ')).filter((x) => x.length === 2));
export const NOW = Number(V.now), UNIT_ID = Number(V['unit.unit_id']), KEY = hl.unhex(V['unit.key']);
export const EVERYBODY = 0xffffffff, CENTRE = 0x43430001, OWN_CENTRE = 0x43430011; // the crisis centres of the key bulletins
const hex8 = (n) => (n >>> 0).toString(16).padStart(8, '0');

/** The packets of an alert, signed with the throwaway key of the test vectors. */
export function alert(msg_id, text, { severity = 3, issued_at = NOW - 10, expires_at = NOW + 6 * 3600, ...more } = {}) {
  const h = { type: hl.Type.ALERT, msg_id, key_id: 0x0201, epoch: 7 };
  const body = hl.encodeAlert({ severity, issued_at, expires_at, template_code: 0, original_lang: 'cs', texts: [{ lang: 'cs', text }], ...more });
  return hl.split(h, hl.signMessage(h, body, (bytes) => ed25519.sign(bytes, hl.unhex(V['operational.cieszyn.secret']))));
}

export class Unit {
  static async start({ binary = process.env.UNIT, home = mkdtempSync(join(process.env.UNIT_OUT ?? tmpdir(), 'unit-')), clock = NOW } = {}) {
    const unit = new Unit();
    Object.assign(unit, { binary, home, starts: 0 });
    await unit.switchOn(clock);
    return unit;
  }

  /** A unit that a crisis centre has activated. */
  static async activated(options) {
    const unit = await Unit.start(options);
    const answer = await unit.run(['activate', V['bundle.sealed'], V['kem.unit_mlkem_coins'] + V['kem.unit_x25519_secret'], V['kem.station_mlkem_ciphertext'],
      V['kem.station_x25519_public'], hex8(UNIT_ID)].join(' '));
    if (answer !== 'ok') throw new Error(`activation: ${answer}`);
    await unit.restart();
    await unit.skip(10); // the logo is gone
    return unit;
  }

  async switchOn(clock) {
    const out = join(this.home, `start-${++this.starts}`);
    mkdirSync(out, { recursive: true });
    this.log = join(out, 'log.txt');
    const log = openSync(this.log, 'w');
    Object.assign(this, { sent: [], pictures: [], fromRadio: [], answers: [], clock, skipped: 0, on: Date.now() });
    this.child = spawn(this.binary, ['-s', '-h', '0xa0b1c2d3'], { env: { ...process.env, HOME: this.home, UNIT_PICTURES: out }, stdio: ['ignore', log, log, 'pipe', 'pipe'] });
    this.ended = new Promise((resolve) => this.child.on('exit', (code, signal) => { this.answers.splice(0).forEach((a) => a.reject(new Error(`the unit has ended (${code ?? signal}), see ${this.log}`))); resolve(code ?? signal); }));
    this.child.stdio[3].on('error', () => {});
    createInterface({ input: this.child.stdio[4] }).on('line', (line) => {
      const [kind, ...w] = line.split(' ');
      if (kind === '=') this.answers.shift().resolve(line.slice(2));
      else if (kind === 'phone') this.fromRadio.push(hl.unhex(w[0]));
      else if (kind === 'picture') this.pictures.push(join(out, w[0]));
      else if (kind === 'sent') this.sent.push({ from: parseInt(w[0], 16), to: parseInt(w[1], 16), id: parseInt(w[2], 16), hops: Number(w[3]), port: Number(w[4]), payload: hl.unhex(w[5]) });
    });
    if (clock && (await this.run(`clock ${clock}`)) !== 'ok') throw new Error(`the unit refuses the time, see ${this.log}`);
  }
  async switchOff() { this.child.stdio[3].end(); return this.ended; }
  async restart() { const { now } = this; await this.switchOff(); await this.switchOn(now); }
  get now() { return this.clock && this.clock + this.skipped + Math.floor((Date.now() - this.on) / 1000); }

  run(command) {
    return new Promise((resolve, reject) => { this.answers.push({ resolve, reject }); this.child.stdio[3].write(command + '\n'); });
  }
  async state() { return JSON.parse(await this.run('state')); }
  async skip(seconds) { await this.run(`skip ${Math.ceil(seconds)}`); this.skipped += Math.ceil(seconds); await sleep(120); }
  press(how = 'short') { return this.run(`press ${how}`); }

  /** Waits until the display shows something new. */
  async shows() {
    const before = this.pictures.length;
    for (let s = 0; s < 20 && this.pictures.length === before; s++) await this.skip(1);
    if (this.pictures.length === before) throw new Error(`the display does not change, see ${this.log}`);
  }

  /** The unit's radio hears this packet. */
  hear(payload, { from = CENTRE, to = EVERYBODY, id = this.packetId = (this.packetId ?? 0x5000) + 1, hops = 3, port = hl.PORTNUM, request = 0 } = {}) {
    return this.run(`hear ${hex8(from)} ${hex8(to)} ${hex8(id)} ${hops} ${port} ${hex8(request)} ${payload.length ? hl.hex(payload) : '-'}`);
  }
  async receipt(...refs) { return this.hear(hl.encodeReceipt(refs, this.packetId = (this.packetId ?? 0x5000) + 1)); }

  /** Everything the unit transmits in the next `seconds` that `wanted` picks. Ends early when there are `count`. */
  async transmits(wanted, { seconds = 60, count = Infinity, step = 2 } = {}) {
    const found = () => this.sent.filter(wanted);
    for (let s = 0; s < seconds && found().length < count; s += step) await this.skip(step);
    return found();
  }
  /** Skips to the next report. Returns it opened, as the crisis centre does, with the packet. */
  async report() {
    const before = this.sent.length;
    await this.skip((await this.state()).report.next + 6);
    const [packet] = await this.transmits((p) => this.sent.indexOf(p) >= before && p.payload[1] === hl.Type.STATUS && p.payload.length > 14 && isOwn(p), { count: 1 });
    if (!packet) throw new Error(`no report, see ${this.log}`);
    return { packet, ...hl.openStatus(packet.payload, KEY) };
  }

  // ---- a phone: Meshtastic's client API with Holdline's local link (firmware/protocol/README.md, section 5)
  async local(op, data = [], seq = 0) {
    const node = this.node ??= (await this.state()).node;
    const inner = new hl.Writer().uint(1, hl.PORTNUM).bytes(2, new Uint8Array([0xa1, op, seq & 255, seq >> 8, 0, 0, ...data])).done();
    await this.toRadio(new hl.Writer().fixed32(2, node).msg(4, inner).fixed32(6, this.phoneId = (this.phoneId ?? 0x100) + 1).done());
    for (let i = 0; i < 100; i++) {
      for (const p of this.packets())
        if (p.port === hl.PORTNUM && p.from === node && p.payload[0] === 0xa1 && p.payload[1] === (op | 0x80)) {
          this.fromRadio.length = 0;
          return { status: p.payload[2], total: p.payload[5] | p.payload[6] << 8, data: p.payload.subarray(7) };
        }
      await sleep(30);
    }
    throw new Error(`no answer to ${op.toString(16)}`);
  }
  toRadio(packet) { return this.run(`phone ${hl.hex(new hl.Writer().msg(1, packet).done())}`); }
  /** The handshake. A unit hands out no packets before it. */
  async connect() {
    await this.run(`phone ${hl.hex(new hl.Writer().uint(3, 69420).done())}`);
    for (let i = 0; i < 200; i++) {
      if (this.fromRadio.some((m) => [...hl.fields(m)].some((f) => f.field === 7 && f.value === 69420))) return;
      await sleep(30);
    }
    throw new Error('the handshake does not end');
  }
  /** The packets the phone has got. */
  *packets() {
    for (const message of this.fromRadio)
      for (const f of hl.fields(message)) {
        if (f.field !== 2 || f.wt !== 2) continue;
        const packet = Object.fromEntries([...hl.fields(f.value)].map((x) => [x.field, x.value]));
        const data = packet[4] ? Object.fromEntries([...hl.fields(packet[4])].map((x) => [x.field, x.value])) : {};
        yield { from: packet[1], to: packet[2], port: data[1], payload: data[2] ?? new Uint8Array(0) };
      }
  }
}
/** A report or question of this unit, not one that it relays. */
export const isOwn = (p) => hl.decodeHeader(p.payload).epoch === UNIT_ID;
export const same = (a, b) => hl.hex(a) === hl.hex(b);
