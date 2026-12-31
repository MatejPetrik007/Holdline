// The whole firmware, not only its core: Meshtastic, the patches, the module and the screens in one program. The core
// tests cannot see whether Meshtastic really relays what the core lets through; this has gone wrong once with a new
// upstream version while everything else passed.
// SPDX-License-Identifier: GPL-3.0-only
//
//   UNIT=$(firmware/household/unit-test/build.sh | tail -1) node --test firmware/household/unit-test/unit.test.mjs
//
// UNIT_OUT=<dir> keeps the logs and the pictures of the display there.
import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import * as hl from '../../../tools/hl/codec.mjs';
import { alert, CENTRE, EVERYBODY, isOwn, KEY, NOW, OWN_CENTRE, same, Unit, UNIT_ID, V } from './unit.mjs';

const { RECEIVED, CONFIRMED, CONFIRMED_IN_APP } = hl.AlertState;
const NEIGHBOUR = 0x11223344, STRANGER = 0x55667788;
const status = (report_id) => hl.receiptRef(KEY, hl.Type.STATUS, UNIT_ID, report_id);
const text = 'Únik chloru v areálu železáren. Zavřete okna, vypněte větrání a nevycházejte. Sledujte tento displej a rozhlas.';
const parts = (id, more) => { const p = alert(id, text + ' ' + text, more); assert.ok(p.length > 1, 'an alert of several packets'); return p; };
const otherUnit = hl.sealStatus({ unit_id: 0x0e0e0e0e, report_id: 9, reason: 3, alerts: [{ msg_id: 1, state: 1 }] }, KEY);
/** A unit for one test, switched off at the end of it. */
const activated = async (t, options) => { const unit = await Unit.activated(options); t.after(() => unit.switchOff()); return unit; };

describe('a Holdline unit', { concurrency: 4 }, () => {
  test('says nothing about itself until it is activated, and then introduces itself to the crisis centre', async (t) => {
    const unit = await Unit.start();
    t.after(() => unit.switchOff());
    const [packet] = alert(1, 'Zkouška.');
    await unit.hear(packet);
    const sent = await unit.transmits(() => true, { seconds: 1200, step: 15 });
    assert.deepEqual(sent.map((x) => [x.from, same(x.payload, packet)]), [[CENTRE, true]], 'only the alert, for its neighbours');
    const { activated: before, node, report } = await unit.state();
    assert.deepEqual([before, report.on], [false, false]);
    const answer = await unit.run(['activate', V['bundle.sealed'], V['kem.unit_mlkem_coins'] + V['kem.unit_x25519_secret'], V['kem.station_mlkem_ciphertext'], V['kem.station_x25519_public'], UNIT_ID.toString(16)].join(' '));
    assert.equal(answer, 'ok');
    await unit.restart();
    const state = await unit.state();
    assert.deepEqual([state.activated, state.managed, state.node], [true, true, node], 'locked, and still the same node');
    assert.ok(state.report.next <= 600);
    const first = await unit.report();
    assert.equal(first.reason, hl.StatusReason.FIRST);
    assert.deepEqual([first.packet.to, first.packet.hops], [OWN_CENTRE, 3]);
    assert.deepEqual([first.details.starts, first.details.hops, first.alerts], [1, null, []]);
    assert.equal((await unit.state()).report.received, false);
    await unit.receipt(status(first.report_id));
    await unit.skip(1);
    assert.equal((await unit.state()).report.received, true);
  });

  for (const role of ['household', 'relay router'])
    test(`relays an alert, also when somebody forges an answer to it: ${role}`, async (t) => {
      const unit = await activated(t);
      if (role !== 'household') await unit.run('router');
      for (const forged of [false, true]) {
        const packets = parts(forged ? 11 : 10);
        for (const p of packets) {
          await unit.hear(p);
          // "Routing: no error", for this very packet. Meshtastic would then no longer relay it.
          if (forged) await unit.hear(hl.unhex('1800'), { from: STRANGER, to: CENTRE, hops: 0, port: 5, request: unit.packetId });
        }
        const relayed = await unit.transmits((x) => packets.some((p) => same(p, x.payload)), { count: packets.length });
        assert.equal(relayed.length, packets.length, forged ? 'after a forged answer' : 'every part');
        assert.ok(relayed.every((x) => x.hops === 2 && x.from === CENTRE && x.to === EVERYBODY));
      }
      assert.deepEqual((await unit.state()).alerts.map((a) => a.id), [11, 10]);
      // The same for a neighbour's question on its way to the crisis centre.
      const question = hl.unhex(V['question.packet']);
      await unit.hear(question, { from: NEIGHBOUR, to: CENTRE });
      await unit.hear(hl.unhex('1800'), { from: CENTRE, to: NEIGHBOUR, hops: 0, port: 5, request: unit.packetId });
      assert.equal((await unit.transmits((x) => same(question, x.payload), { count: 1 })).length, 1);
    });

  test('relays reports and receipts, and nothing that people send each other', async (t) => {
    const unit = await activated(t);
    const hello = new TextEncoder().encode('ahoj');
    await unit.hear(hello, { from: NEIGHBOUR, port: 1 }); // a text to everybody
    await unit.hear(hello, { from: NEIGHBOUR, port: hl.PORTNUM }); // the same on Holdline's port
    await unit.hear(otherUnit, { from: NEIGHBOUR, to: STRANGER }); // a "report" to somebody else
    await unit.hear(hl.encodeReceipt([1, 2], 7), { from: STRANGER }); // a receipt that no crisis centre has sent
    await unit.hear(alert(20, 'Zkouška.')[0], { hops: 0 }); // no hops left
    assert.deepEqual((await unit.transmits((x) => !isOwn(x), { seconds: 40 })), []);
    const receipt = hl.encodeReceipt([1, 2], 8);
    await unit.hear(otherUnit, { from: NEIGHBOUR, to: CENTRE });
    await unit.hear(receipt);
    const relayed = await unit.transmits((x) => !isOwn(x) || x.payload[1] === hl.Type.RECEIPT, { count: 2 });
    assert.deepEqual(relayed.map((x) => [x.to, x.hops]).sort(), [[CENTRE, 2], [EVERYBODY, 2]].sort());
    assert.ok(relayed.some((x) => same(x.payload, otherUnit)) && relayed.some((x) => same(x.payload, receipt)));
  });

  test('sends alerts before reports, and keeps the air free for them', async (t) => {
    const unit = await activated(t);
    const [urgent] = alert(30, 'Evakuace.');
    for (let i = 0; i < 4; i++) await unit.hear(hl.sealStatus({ unit_id: 0x0f000000 + i, report_id: 1, reason: 3 }, KEY), { from: NEIGHBOUR + i, to: CENTRE });
    await unit.hear(urgent);
    const order = await unit.transmits((x) => !isOwn(x), { count: 5 });
    assert.equal(order.length, 5);
    assert.ok(order.findIndex((x) => same(x.payload, urgent)) <= 1, 'at most the one that was already on its way goes first');
    // More than half of the hour's air time is used up: no more reports, but alerts.
    await unit.run('airtime tx 190');
    await unit.skip(70); // the channel is free again
    const [next] = alert(31, 'Odvolání evakuace.');
    await unit.hear(otherUnit, { from: NEIGHBOUR, to: CENTRE });
    await unit.hear(next);
    const later = await unit.transmits((x) => same(x.payload, next) || same(x.payload, otherUnit), { seconds: 40 });
    assert.deepEqual(later.map((x) => x.payload[1]), [hl.Type.ALERT]);
  });

  test('waits with its own report while the channel is busy', async (t) => {
    const unit = await activated(t);
    const { next } = (await unit.state()).report;
    await unit.skip(next - 30);
    await unit.run('airtime rx 20'); // a third of the last minute
    await unit.skip(32);
    assert.deepEqual(unit.sent, []);
    const wait = (await unit.state()).report.next;
    assert.ok(wait > 20 && wait <= 180, `it tries again in ${wait} s`);
    assert.equal((await unit.report()).reason, hl.StatusReason.FIRST);
  });

  test('tells the crisis centre that somebody has confirmed an alert, but nobody else', async (t) => {
    const unit = await activated(t);
    await unit.hear(alert(40, text, { report_window_s: 600 })[0]);
    await unit.shows();
    assert.equal((await unit.state()).screen, 'Holdline');
    await unit.press(); // meant for the screen before this one: nobody reads that fast
    assert.equal((await unit.state()).alerts[0].state, RECEIVED);
    await unit.skip(5);
    const { report: { next }, alerts } = await unit.state();
    assert.equal(alerts[0].state, RECEIVED);
    const sent = unit.sent.length;
    await unit.press();
    const after = await unit.state();
    assert.equal(after.alerts[0].state, RECEIVED | CONFIRMED);
    assert.ok(next - after.report.next <= 3, 'the next report comes when it would have come anyway');
    if (next > 25) {
      await unit.skip(20);
      assert.deepEqual(unit.sent.slice(sent).filter(isOwn), [], 'the press itself sends nothing');
    }
    let report;
    do report = await unit.report(); while (report.reason !== hl.StatusReason.ALERT);
    assert.deepEqual(report.alerts, [{ msg_id: 40, state: RECEIVED | CONFIRMED }]);
    assert.equal((await unit.state()).alerts[0].known, 0);
    await unit.receipt(status(report.report_id));
    await unit.skip(1);
    assert.equal((await unit.state()).alerts[0].known, RECEIVED | CONFIRMED);
    // Now the button leads to the next screen again. After a power cut the unit still knows all that.
    await unit.press();
    await unit.shows();
    assert.equal((await unit.state()).screen, 'Holdline FAQ');
    await unit.restart();
    const { alerts: kept } = await unit.state();
    assert.deepEqual(kept, [{ id: 40, state: RECEIVED | CONFIRMED, known: RECEIVED | CONFIRMED }]);
  });

  test('sends a question until the crisis centre has it', async (t) => {
    const unit = await activated(t);
    await unit.press(); // questions and answers
    await unit.shows();
    await unit.press(); // the unit's own questions
    await unit.shows();
    assert.equal((await unit.state()).screen, 'Holdline Ask');
    await unit.press('long'); // the list
    await unit.shows();
    await unit.press('long'); // its first item: water and food
    const isQuestion = (x) => x.payload[1] === hl.Type.QUESTION;
    const [first] = await unit.transmits(isQuestion, { count: 1 });
    assert.equal(first.to, OWN_CENTRE);
    const question = hl.openQuestion(first.payload, KEY);
    assert.deepEqual([question.lang, question.category, question.text], ['cs', 2, 'Kde je pitná voda a jídlo?']);
    await unit.skip(610);
    const [, second] = await unit.transmits(isQuestion, { count: 2 });
    assert.ok(same(first.payload, second.payload), 'nobody has confirmed it: once more');
    assert.equal(second.to, CENTRE, 'to the other crisis centre');
    assert.deepEqual((await unit.state()).questions, [{ id: question.question_id, state: 2 }]);
    await unit.receipt(hl.receiptRef(KEY, hl.Type.QUESTION, UNIT_ID, question.question_id));
    await unit.skip(1);
    assert.deepEqual((await unit.state()).questions, [{ id: question.question_id, state: 4 }]);
    await unit.skip(4000);
    assert.equal((await unit.transmits(isQuestion, { seconds: 20 })).length, 2, 'no third time');
  });

  test('answers a phone', async (t) => {
    const unit = await activated(t);
    await unit.hear(alert(50, 'Převařujte vodu.', { severity: 2 })[0]);
    await unit.skip(1);
    await unit.connect();
    const hello = await unit.local(0x01);
    assert.equal(hello.status, 0);
    assert.equal(hello.data[0] & 0x91, 0x91, 'activated, knows CONFIRM, trusts the test keys');
    const shown = async () => { const { total } = await unit.local(0x0b); assert.equal(total, 1); return Buffer.from((await unit.local(0x03)).data); };
    let a = await shown();
    assert.deepEqual([a.readUInt32LE(0), a[5], a.subarray(16).toString()], [50, 0, 'Převařujte vodu.']);
    assert.equal((await unit.local(0x0c, a.subarray(0, 4))).status, 0);
    a = await shown();
    assert.equal(a[5], 4, 'confirmed');
    assert.equal((await unit.state()).alerts[0].state, RECEIVED | CONFIRMED_IN_APP);
    const report = Buffer.from((await unit.local(0x0d)).data);
    assert.deepEqual([report.length, report[0], report.readUInt32LE(1)], [9, 1, 0xffffffff]);
    assert.equal((await unit.local(0x09, [3, ...new TextEncoder().encode('Kdy půjde proud?')])).status, 0);
    const questions = Buffer.from((await unit.local(0x0e)).data);
    assert.equal(questions.length, 5);
    // What a phone must not do through a locked unit: write to everybody.
    const before = unit.fromRadio.length;
    await unit.toRadio(new hl.Writer().fixed32(2, EVERYBODY).msg(4, new hl.Writer().uint(1, 1).str(2, 'ahoj').done()).fixed32(6, 0x777).done());
    await unit.skip(30);
    const envelope = new TextEncoder().encode('ahoj');
    assert.ok(![...unit.packets()].slice(before).some((p) => p.port === 69 && Buffer.from(p.payload).includes(Buffer.from(envelope))), 'the text does not go on the air');
  });
});
