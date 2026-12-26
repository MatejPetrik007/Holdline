// SPDX-License-Identifier: GPL-3.0-only
import 'dart:async';
import 'dart:typed_data';

import 'unit_client.dart';

/// The three characteristics of Meshtastic's GATT service, on a connection that is already paired.
abstract interface class Gatt {
  static const service = '6ba1b218-15a8-461f-9fa8-5dcae273eafd';

  /// The phone writes ToRadio messages here.
  static const toRadio = 'f75c76d2-129e-4dad-a1dd-7866124401e7';

  /// And reads FromRadio messages here, until it gets an empty one.
  static const fromRadio = '2c55e69e-4993-11ed-b878-0242ac120002';

  /// Says when there is something to read.
  static const fromNum = 'ed9da18c-a800-4f66-a670-aa7547e34453';

  Future<void> write(Uint8List toRadio);
  Future<Uint8List> read();

  /// An event for every notification of [fromNum]; done when the connection has ended.
  Stream<void> get signals;
  Future<void> hurry(bool on);
  Future<void> disconnect();
}

/// A unit over Bluetooth (src/nimble/NimbleBluetooth.cpp in the pinned Meshtastic firmware).
final class BluetoothPort implements UnitPort {
  BluetoothPort(this._gatt) {
    _signals = _gatt.signals.listen((_) => poll(), onError: (Object _) => _end(), onDone: _end);
  }

  final Gatt _gatt;
  final _incoming = StreamController<Uint8List>();
  late final StreamSubscription<void> _signals;
  bool _wanted = false;
  bool _reading = false;

  @override
  Stream<Uint8List> get incoming => _incoming.stream;

  @override
  Future<void> send(Uint8List toRadio) async {
    if (_incoming.isClosed) throw const Disconnected();
    try {
      await _gatt.write(toRadio);
    } on Exception {
      // Nobody knows whether the unit has it, and a phone that cannot write does not recover on its own.
      close();
      throw const Disconnected();
    }
  }

  @override
  void poll() {
    _wanted = true;
    if (!_reading) unawaited(_read());
  }

  Future<void> _read() async {
    _reading = true;
    try {
      while (_wanted && !_incoming.isClosed) {
        _wanted = false;
        while (true) {
          final message = await _gatt.read();
          if (message.isEmpty || _incoming.isClosed) break;
          _incoming.add(message);
        }
      }
    } on Exception {
      close();
    } finally {
      _reading = false;
    }
  }

  @override
  Future<void> hurry(bool on) async {
    try {
      await _gatt.hurry(on);
    } on Exception {
      // Slower, but it works.
    }
  }

  @override
  void close() {
    if (_incoming.isClosed) return;
    _end();
    unawaited(_gatt.disconnect().catchError((Object _) {}));
  }

  void _end() {
    if (_incoming.isClosed) return;
    unawaited(_incoming.close());
    unawaited(_signals.cancel());
  }
}
