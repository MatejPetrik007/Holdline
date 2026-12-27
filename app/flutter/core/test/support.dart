// SPDX-License-Identifier: GPL-3.0-only
import 'dart:async';
import 'dart:collection';
import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';

import 'package:holdline_core/holdline_core.dart';
import 'package:holdline_core/src/local_link.dart';
import 'package:holdline_core/src/release.dart';
import 'package:holdline_core/src/wire.dart';

final Directory repo = () {
  var dir = Directory.current;
  while (!File('${dir.path}/firmware/protocol/holdline.proto').existsSync()) {
    if (dir.path == dir.parent.path) throw StateError('run the tests inside the repository');
    dir = dir.parent;
  }
  return dir;
}();

File inRepo(String path) => File('${repo.path}/$path');

Uint8List unhex(String s) => hexOrNull(s)!;

Uint8List randomBytes(int seed, int length) {
  final random = Random(seed);
  return Uint8List.fromList(List.generate(length, (_) => random.nextInt(256)));
}

/// vectors.txt: `key = value` lines, strings in hex.
final Map<String, String> vectors = {
  for (final line in inRepo('firmware/protocol/test-vectors/vectors.txt').readAsLinesSync())
    if (line.split(' = ') case [final key, final value]) key: value,
};

/// HL_UNIT_SIM names the simulator (app/build-simulator.sh). Without it these tests are skipped, except in CI.
final String? simulator = Platform.environment['HL_UNIT_SIM'];
final String? skipWithoutSimulator = simulator == null && Platform.environment['CI'] == null ? 'HL_UNIT_SIM is not set' : null;

/// The unit's real code on the other end: firmware/household/core/test/hl_unit_sim.cpp, with this class in the place of
/// Meshtastic.
class SimUnit implements UnitPort {
  SimUnit._(this._process) {
    _process.stdout.transform(utf8.decoder).transform(const LineSplitter()).listen(_line);
    _process.stderr.listen(stderr.add);
  }

  static const node = 0x51a70001;

  static Future<SimUnit> start() async {
    final program = simulator ?? (throw StateError('HL_UNIT_SIM is not set'));
    return SimUnit._(await Process.start(program, [inRepo('firmware/protocol/test-vectors/vectors.txt').path]));
  }

  final Process _process;
  final _waiting = Queue<(String, Completer<String>)>();
  final _incoming = StreamController<Uint8List>();

  /// The answer to this request gets lost on the way to the phone.
  bool Function(Request request)? loses;

  void _line(String line) {
    if (line.startsWith('event ')) return say(Wire.notification());
    if (_waiting.isNotEmpty && line.startsWith(_waiting.first.$1)) {
      _waiting.removeFirst().$2.complete(line.substring(line.indexOf(' ') + 1));
    }
  }

  Future<String> command(String line) {
    final answer = Completer<String>();
    _waiting.add((line.split(' ').first, answer));
    _process.stdin.writeln(line);
    return answer.future;
  }

  void say(Uint8List fromRadio) {
    if (!_incoming.isClosed) _incoming.add(fromRadio);
  }

  @override
  Stream<Uint8List> get incoming => _incoming.stream;

  @override
  void poll() {}

  @override
  Future<void> hurry(bool on) async {}

  @override
  Future<void> send(Uint8List toRadio) async {
    final message = Wire.parseToRadio(toRadio)!;
    if (message.nonce case final nonce?) {
      say(Wire.myInfo(node));
      say(Wire.configComplete(nonce));
      return;
    }
    final payload = message.packet!.payload;
    final answer = unhex(await command('local ${toHex(payload)}'));
    if (loses?.call(LocalLink.parseRequest(payload)!) != true) say(Wire.packetFrom(node, answer));
  }

  @override
  void close() {
    _process.kill();
    unawaited(_incoming.close());
  }
}

/// Meshtastic's Bluetooth service in front of a [SimUnit], with the habits that matter to the app
/// (src/nimble/NimbleBluetooth.cpp and src/mesh/PhoneAPI.cpp in the pinned firmware): a queue for three messages that drops
/// a fourth without a word, a message with an id it has just seen is dropped as well, and one message for each read.
class SimGatt implements Gatt {
  SimGatt(this._unit) {
    _unit.incoming.listen((message) {
      _out.add(message);
      if (!_signals.isClosed) _signals.add(null);
    });
  }

  final SimUnit _unit;
  final _signals = StreamController<void>();
  final _queue = Queue<Uint8List>();
  final _out = Queue<Uint8List>();
  final _seen = <int>{};
  bool _working = false;
  bool hurried = false;
  int dropped = 0;
  int most = 0;

  /// Fails from now on, like a phone that has walked away.
  bool broken = false;

  @override
  Stream<void> get signals => _signals.stream;

  @override
  Future<void> write(Uint8List toRadio) async {
    if (broken) throw const SocketException('gone');
    if (_queue.length == 3) {
      dropped++;
      return;
    }
    _queue.add(toRadio);
    most = max(most, _queue.length);
    if (!_working) unawaited(_work());
  }

  Future<void> _work() async {
    _working = true;
    while (_queue.isNotEmpty) {
      await Future<void>.delayed(Duration.zero);
      final message = _queue.first;
      if (Wire.parseToRadio(message)?.packet == null || _seen.add(_packetId(message))) await _unit.send(message);
      _queue.removeFirst();
    }
    _working = false;
  }

  /// MeshPacket.id is the last field that the app writes.
  static int _packetId(Uint8List toRadio) => toRadio.u32(toRadio.length - 4);

  @override
  Future<Uint8List> read() async {
    if (broken) throw const SocketException('gone');
    return _out.isEmpty ? Uint8List(0) : _out.removeFirst();
  }

  @override
  Future<void> hurry(bool on) async => hurried = on;

  @override
  Future<void> disconnect() async {
    if (!_signals.isClosed) await _signals.close();
    _unit.close();
  }
}
