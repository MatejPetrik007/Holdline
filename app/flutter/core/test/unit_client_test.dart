// SPDX-License-Identifier: GPL-3.0-only
import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:crypto/crypto.dart' show Hmac, sha256;
import 'package:cryptography/cryptography.dart' show SimpleKeyPair, SimplePublicKey;
import 'package:cryptography/dart.dart' show DartEd25519;
import 'package:holdline_core/holdline_core.dart';
import 'package:holdline_core/src/release.dart' show toHex;
import 'package:holdline_core/src/wire.dart' show LittleEndian, Wire, le32;
import 'package:pqcrypto/pqcrypto.dart' show DilithiumParams, MlDsa;
import 'package:test/test.dart';

import 'support.dart';

/// A publisher with keys of its own, in the place of tools/sign.mjs.
class Publisher {
  Publisher._(this._ed, this._pq, this.keys);

  static Future<Publisher> create() async {
    final ed = await DartEd25519().newKeyPair();
    final SimplePublicKey edPublic = await ed.extractPublicKey();
    final (pqPublic, pq) = MlDsa.generateKeyPair(DilithiumParams.mlDsa65);
    return Publisher._(ed, pq, PublisherKeys(ed25519: Uint8List.fromList(edPublic.bytes), mldsa65: pqPublic));
  }

  final SimpleKeyPair _ed;
  final Uint8List _pq;
  final PublisherKeys keys;

  Future<Firmware> release(String version, String board, Uint8List image) async {
    final manifest = utf8.encode(
      jsonEncode({
        'name': 'holdline',
        'version': version,
        'board': board,
        'files': [
          {'name': 'firmware.bin', 'size': image.length, 'sha256': Firmware.hashOf(image)},
        ],
      }),
    );
    final signature = utf8.encode(
      jsonEncode({
        'ML-DSA-65': toHex(MlDsa.sign(_pq, manifest, DilithiumParams.mlDsa65)),
        'Ed25519': toHex((await DartEd25519().sign(manifest, keyPair: _ed)).bytes),
      }),
    );
    return Firmware.verify(manifest: manifest, signature: signature, image: image, keys: keys);
  }

  Future<void> install(SimUnit sim) => sim.command('publisher ${toHex(keys.ed25519)} ${toHex(keys.mldsa65)} test-board 1.0.0');
}

/// What a crisis centre broadcasts when a message of the simulated unit has reached it (firmware/protocol/README.md,
/// section 9). [type]: 3 for a question, 7 for a report.
String receipt(int type, int id) {
  final unit = le32(int.parse(vectors['unit.unit_id']!));
  final code = Hmac(sha256, unhex(vectors['unit.key']!)).convert([...ascii.encode('HLv1-rcpt'), type, ...unit, ...le32(id)]);
  return toHex(Uint8List.fromList([1, 8, ...le32(id + 1000), 0, 1, ...Uint8List(6), ...code.bytes.take(4)]));
}

void main() {
  void withSim(String name, Future<void> Function(SimUnit sim, UnitClient client) body) => test(name, () async {
    final sim = await SimUnit.start();
    addTearDown(sim.close);
    await body(sim, UnitClient(sim));
  }, skip: skipWithoutSimulator);

  Matcher refused(Status status) => throwsA(isA<Refused>().having((e) => e.status, 'status', status));
  void ignore(int _, int _) {}

  withSim('an activated unit', (sim, client) async {
    expect(await sim.command('provision'), 'ok');
    final info = await client.open();
    expect((info.activated, info.testKeys, info.router), (true, true, false));
    expect(info.board, 'host-sim');
    expect(await client.alert(), isNull);

    // An alert in three languages arrives by radio.
    final news = client.news.first;
    for (var i = 0; i < int.parse(vectors['alerts.all_langs.packets.#']!); i++) {
      await sim.command('radio ${vectors['alerts.all_langs.packets.$i']}');
    }
    await news;
    await client.setLanguage('pl');
    final alert = (await client.alert())!;
    expect(alert.severity, Severity.danger);
    expect('${alert.issuedAt.millisecondsSinceEpoch ~/ 1000}', vectors['alerts.all_langs.fields.issued_at']);
    expect(alert.language, 'pl');
    expect(toHex(utf8.encode(alert.text)), (await sim.command('show')).split(' ').last);
    await client.setLanguage('cs');
    expect((await client.info()).language, 'cs');
    expect((await client.alert())!.text, isNot(alert.text));
    await expectLater(client.setLanguage('C1'), refused(Status.malformed));

    // A question goes out once; the next one has to wait.
    expect(await client.ask(2, 'Kde je cisterna s vodou?'), isA<AskAccepted>());
    expect(await sim.command('questions'), '1:waiting');
    final later = await client.ask(0, 'A ještě?') as AskLater;
    expect(later.wait.inSeconds, inInclusiveRange(1, 600));
    await sim.command('advance 601');
    expect(await client.ask(0, 'ř' * 100), isA<AskAccepted>());
    await expectLater(client.ask(0, '${'ř' * 100}.'), throwsArgumentError);
    await expectLater(client.ask(6, '?'), throwsArgumentError);
  });

  withSim('what the crisis centre gets to know', (sim, client) async {
    await sim.command('provision');
    expect((await client.open()).reports, isTrue);
    var report = await client.report();
    expect((report.on, report.received, report.sentAgo), (true, false, null));
    expect(report.next!.inSeconds, inInclusiveRange(1, 600));

    await sim.command('radio ${vectors['alerts.with_window.packets.0']}');
    var alert = (await client.alert())!;
    expect((alert.confirmed, alert.known), (false, false));
    await client.confirm(alert);
    alert = (await client.alert())!;
    expect((alert.confirmed, alert.known), (true, false));
    expect((await client.report()).sentAgo, isNull, reason: 'whoever listens must not learn that somebody is at home');
    // Its next report carries the confirmation.
    final [_, _, packet] = (await sim.command('report')).split(' ');
    expect(await sim.command('radio ${receipt(7, unhex(packet).u32(2))}'), 'ok');
    expect((await client.alert())!.known, isTrue);
    report = await client.report();
    expect((report.received, report.sentAgo), (true, Duration.zero));

    Future<QuestionState> state() async => (await client.questions()).single.state;
    expect(await client.questions(), isEmpty);
    await client.ask(2, 'Kde je cisterna s vodou?');
    expect(await state(), QuestionState.waiting);
    await sim.command('tx');
    expect(await state(), QuestionState.sent);
    await sim.command('radio ${receipt(3, (await client.questions()).single.id)}');
    expect(await state(), QuestionState.arrived);

    // The alert is over: there is nothing left to confirm.
    await sim.command('advance ${7 * 86400}');
    await expectLater(client.confirm(alert), throwsA(isA<Refused>()));
  });

  withSim('a unit that is not activated', (_, client) async {
    expect((await client.open()).activated, isFalse);
    await expectLater(client.ask(0, 'Haló?'), refused(Status.notProvisioned));
  });

  withSim('a signed update', (sim, client) async {
    final publisher = await Publisher.create();
    await publisher.install(sim);
    final info = await client.open();
    expect(info.board, 'test-board');
    expect(info.versionFloor, const Version(1, 0, 0));

    // About the size of the real image, and not a multiple of the piece size.
    final image = randomBytes(5, 1457905);
    final next = await publisher.release('1.1.0', 'test-board', image);
    expect(next.release.installableOn(info), isTrue);
    final seen = <int>[];
    await client.update(next, (sent, total) {
      expect(total, image.length);
      seen.add(sent);
    });
    expect(await sim.command('image'), '1.1.0 ${image.length} ${Firmware.hashOf(image)}');
    expect(seen, [...seen]..sort());
    expect(seen.last, image.length);
    expect((await client.info()).version, const Version(1, 1, 0));

    final small = randomBytes(7, 5000);
    await expectLater(client.update(await publisher.release('1.0.5', 'test-board', small), ignore), refused(Status.rollback));
    await expectLater(client.update(await publisher.release('1.1.0', 'test-board', small), ignore), refused(Status.rollback));
    await expectLater(client.update(await publisher.release('2.0.0', 'other-board', small), ignore), refused(Status.unsupported));
    final stranger = await Publisher.create();
    await expectLater(client.update(await stranger.release('2.0.0', 'test-board', small), ignore), refused(Status.badSignature));
    expect(await sim.command('image'), startsWith('1.1.0'));
  });

  withSim('a lost answer ends the update, and a second try works', (sim, client) async {
    final publisher = await Publisher.create();
    await publisher.install(sim);
    await client.open();
    final firmware = await publisher.release('1.1.0', 'test-board', randomBytes(6, 100000));
    sim.loses = (request) => request.op == Op.updateData && request.seq == 100;
    await expectLater(client.update(firmware, ignore), throwsA(isA<NoAnswer>()));
    expect(await sim.command('image'), 'none');
    sim.loses = null;
    await client.update(firmware, ignore);
    expect(await sim.command('image'), startsWith('1.1.0'));
  });

  withSim('what the unit has heard on the radio is not an answer', (sim, client) async {
    await client.open();
    // Somebody broadcasts a frame that looks like an answer to ALERT.
    sim.say(Wire.packetFrom(0x99, unhex('a18b0000000100')));
    await pumpEventQueue();
    expect(await client.alert(), isNull);
  });

  test('over Bluetooth, no more than three messages are on the way', () async {
    final sim = await SimUnit.start();
    final gatt = SimGatt(sim);
    final client = UnitClient(BluetoothPort(gatt));
    addTearDown(client.close);
    final publisher = await Publisher.create();
    await publisher.install(sim);
    await client.open();
    final image = randomBytes(8, 300001);
    await client.update(await publisher.release('1.1.0', 'test-board', image), ignore);
    expect(await sim.command('image'), '1.1.0 ${image.length} ${Firmware.hashOf(image)}');
    expect((gatt.dropped, gatt.most, gatt.hurried), (0, 3, true));

    // After an update that the unit has refused, the connection goes on at the ordinary speed.
    final stranger = await Publisher.create();
    await expectLater(client.update(await stranger.release('2.0.0', 'test-board', image), ignore), refused(Status.badSignature));
    expect(gatt.hurried, isFalse);
  }, skip: skipWithoutSimulator);

  test('a Bluetooth connection that breaks ends everything at once', () async {
    final gatt = SimGatt(await SimUnit.start());
    final client = UnitClient(BluetoothPort(gatt));
    await client.open();
    gatt.broken = true;
    await expectLater(client.info(), throwsA(isA<Disconnected>()));
    await client.ended;
    await expectLater(client.alert(), throwsA(isA<Disconnected>()));
    await expectLater(client.news, emitsDone);
  }, skip: skipWithoutSimulator);

  test('the demo unit', () async {
    final flash = DemoFlash();
    var now = DateTime.now();
    final client = UnitClient(DemoUnit(flash, pace: Duration.zero, now: () => now));
    final info = await client.open();
    expect((info.language, info.reports), ('cs', true));
    await client.setLanguage('en');
    final alert = (await client.alert())!;
    expect((alert.language, alert.confirmed), ('en', false));
    await client.confirm(alert);
    expect((await client.alert())!.confirmed, isTrue);
    expect(await client.questions(), isEmpty);
    expect(await client.ask(0, '?'), isA<AskAccepted>());
    expect(await client.ask(0, '?'), isA<AskLater>());
    expect((await client.questions()).single.state, QuestionState.waiting);
    now = now.add(const Duration(seconds: 10));
    expect((await client.questions()).single.state, QuestionState.arrived);
    expect((await client.alert())!.known, isTrue);
    expect((await client.report()).received, isTrue);
    final firmware = DemoUnit.firmware();
    expect(firmware.release.installableOn(info), isTrue);
    await client.update(firmware, ignore);
    await client.ended.timeout(const Duration(seconds: 5));
    expect((await UnitClient(DemoUnit(flash, pace: Duration.zero)).open()).version, firmware.release.version);
  });
}
