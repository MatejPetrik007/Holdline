// SPDX-License-Identifier: GPL-3.0-only
import 'dart:convert';
import 'dart:typed_data';

import 'package:holdline_core/src/release.dart';
import 'package:holdline_core/src/wire.dart';
import 'package:test/test.dart';

import 'support.dart';

/// Against bytes from the official Meshtastic protobuf definitions.
void main() {
  final golden = jsonDecode(inRepo('app/testdata/meshtastic-wire.json').readAsStringSync()) as Map<String, Object?>;
  Map<String, Object?> vector(String direction, String name) => (golden[direction]! as Map<String, Object?>)[name]! as Map<String, Object?>;
  Uint8List bytes(String direction, String name, [String key = 'hex']) => unhex(vector(direction, name)[key]! as String);
  FromRadio? parse(String name) => Wire.parse(bytes('from_radio', name));

  test('writes what Meshtastic writes', () {
    expect(Wire.wantConfig(vector('to_radio', 'want_config')['nonce']! as int), bytes('to_radio', 'want_config'));
    for (final name in ['hello', 'full_frame']) {
      final v = vector('to_radio', name);
      final packet = Wire.packet(to: v['to']! as int, id: v['id']! as int, payload: bytes('to_radio', name, 'payload'));
      expect(packet, bytes('to_radio', name));
      expect(Wire.parseToRadio(packet)!.packet!.payload, bytes('to_radio', name, 'payload'));
    }
  });

  test('reads what Meshtastic writes', () {
    expect((parse('my_info')! as MyNode).node, golden['node']);
    expect((parse('config_complete')! as ConfigComplete).nonce, 69420);
    expect(parse('notification'), isA<ClientNotification>());
    expect(parse('queue_status'), isA<OtherMessage>());
    for (final name in ['reply', 'mesh_packet']) {
      final packet = parse(name)! as RadioPacket;
      expect(packet.from, vector('from_radio', name)['from']);
      expect(packet.port, holdlinePort);
      expect(packet.payload, bytes('from_radio', name, 'payload'));
    }
  });

  test('survives damaged messages', () {
    final whole = bytes('from_radio', 'reply');
    for (var n = 1; n < whole.length; n++) {
      Wire.parse(Uint8List.sublistView(whole, 0, n)); // null or a shorter message, never an exception
    }
    expect(Wire.parse(unhex('12ffffffff0f')), isNull);
    expect(Wire.parse(unhex('ffffffffffffffffffffffff')), isNull);
    expect(Wire.parse(unhex('1005')), isNull); // a number where a message belongs
  });

  test('hex', () {
    expect(toHex(unhex('00ff10')), '00ff10');
    for (final bad in ['0', 'zz', 'FF', '00\n', 7, null]) {
      expect(hexOrNull(bad), isNull, reason: '$bad');
    }
  });
}
