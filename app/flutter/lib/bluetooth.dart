// SPDX-License-Identifier: GPL-3.0-only
import 'dart:async';
import 'dart:io' show Platform;
import 'dart:typed_data';

import 'package:holdline_core/holdline_core.dart';
import 'package:universal_ble/universal_ble.dart';

final class FoundUnit {
  const FoundUnit(this.id, this.name, this.rssi);
  final String id;
  final String name;
  final int rssi;

  /// The reception, from 1 to 4.
  int get bars => switch (rssi) {
    > -60 => 4,
    > -72 => 3,
    > -84 => 2,
    _ => 1,
  };
}

/// Why the phone has no connection to a unit.
enum BluetoothProblem implements Exception { off, denied, missing, pairing, failed }

/// Finds units and connects to them. Everything here fails with a [BluetoothProblem].
abstract interface class Bluetooth {
  /// Units nearby, strongest first, for as long as somebody listens. A pause stops the search as well.
  Stream<List<FoundUnit>> search();

  /// Connects and, the first time, pairs.
  Future<UnitPort> connect(FoundUnit unit);

  /// Gives up a [connect] that is still running.
  Future<void> giveUp(FoundUnit unit);
}

class PhoneBluetooth implements Bluetooth {
  static Future<void> _ready() async {
    try {
      // The first time, the phone asks the person here.
      await UniversalBle.requestPermissions();
    } on Exception catch (e) {
      throw e is UniversalBleException && e.code == UniversalBleErrorCode.notSupported ? BluetoothProblem.missing : BluetoothProblem.denied;
    }
    switch (await UniversalBle.getBluetoothAvailabilityState()) {
      case AvailabilityState.poweredOn:
        return;
      case AvailabilityState.unauthorized:
        throw BluetoothProblem.denied;
      case AvailabilityState.unsupported || AvailabilityState.unknown:
        throw BluetoothProblem.missing;
      case AvailabilityState.poweredOff || AvailabilityState.resetting:
        // An iPhone lets nobody but the person turn Bluetooth on.
        if (!Platform.isAndroid || !await UniversalBle.enableBluetooth(timeout: const Duration(minutes: 2))) throw BluetoothProblem.off;
    }
  }

  @override
  Stream<List<FoundUnit>> search() {
    final found = <String, FoundUnit>{};
    final listening = <StreamSubscription<void>>[];
    late final StreamController<List<FoundUnit>> out;
    Object? running; // the start that counts; null when the search is over or pauses

    void see(BleDevice device) {
      final id = device.deviceId;
      final before = found[id];
      // CoreBluetooth says 127 when it does not know.
      final heard = device.rssi == null || device.rssi == 127 ? before?.rssi ?? -100 : device.rssi!;
      // The strength jumps with every message. The average, compared by bars, keeps the rows still under the finger.
      final rssi = before == null ? heard : ((3 * before.rssi + heard) / 4).round();
      final now = found[id] = FoundUnit(id, device.name ?? before?.name ?? id, rssi);
      if (before != null && (before.name, before.bars) == (now.name, now.bars)) return;
      out.add([for (var bars = 4; bars > 0; bars--) ...found.values.where((unit) => unit.bars == bars)]);
    }

    Future<void> start() async {
      final mine = running = Object();
      try {
        await _ready();
        if (running != mine) return;
        listening.add(UniversalBle.scanStream.listen(see));
        listening.add(
          UniversalBle.availabilityStream
              .where((state) => state == AvailabilityState.poweredOff)
              .listen((_) => out.addError(BluetoothProblem.off)),
        );
        await UniversalBle.startScan(scanFilter: ScanFilter(withServices: [Gatt.service]));
        if (running == null) await UniversalBle.stopScan();
      } on Exception catch (e) {
        if (running == mine) out.addError(e is BluetoothProblem ? e : BluetoothProblem.failed);
      }
    }

    Future<void> stop() async {
      running = null;
      for (final subscription in listening) {
        unawaited(subscription.cancel());
      }
      listening.clear();
      try {
        await UniversalBle.stopScan();
      } on Exception {
        // Bluetooth was turned off in the meantime.
      }
    }

    out = StreamController(onListen: start, onPause: stop, onResume: start, onCancel: stop);
    return out.stream;
  }

  /// The [connect] that is wanted now.
  Object? _attempt;

  @override
  Future<UnitPort> connect(FoundUnit unit) async {
    final mine = _attempt = Object();
    // Android often drops the first attempt for no reason (status 133).
    for (var left = Platform.isAndroid ? 3 : 1; left > 0 && _attempt == mine; left--) {
      final gatt = _UnitGatt(unit.id);
      try {
        await gatt.start();
        return BluetoothPort(gatt);
      } on Exception catch (e) {
        await gatt.disconnect();
        if (gatt.keyLost || _isPairing(e)) throw BluetoothProblem.pairing;
        await Future<void>.delayed(const Duration(milliseconds: 700));
      }
    }
    throw BluetoothProblem.failed;
  }

  @override
  Future<void> giveUp(FoundUnit unit) async {
    _attempt = null;
    await UniversalBle.disconnect(unit.id);
  }

  static bool _isPairing(Exception e) {
    if (e == BluetoothProblem.pairing || e is ConnectionException && _isKeyLost(e.details)) return true;
    return e is UniversalBleException &&
        const {
          UniversalBleErrorCode.insufficientAuthentication,
          UniversalBleErrorCode.insufficientAuthorization,
          UniversalBleErrorCode.insufficientEncryption,
          UniversalBleErrorCode.insufficientKeySize,
          UniversalBleErrorCode.authenticationFailure,
          UniversalBleErrorCode.notPaired,
        }.contains(e.code);
  }
}

/// The end of a connection because of the pairing: CBError.peerRemovedPairingInformation and .encryptionTimedOut, which have
/// no name in the plugin.
bool _isKeyLost(Object? end) => Platform.isIOS && end is BleConnectionChange && (end.nativeErrorCode == 14 || end.nativeErrorCode == 15);

class _UnitGatt implements Gatt {
  _UnitGatt(this._id);

  final String _id;
  final _signals = StreamController<void>();
  final _listening = <StreamSubscription<void>>[];
  bool keyLost = false;

  Future<void> start() async {
    await UniversalBle.connect(_id, timeout: const Duration(seconds: 20));
    _listening.add(
      UniversalBle.connectionChangeStream(_id).where((change) => !change.isConnected).listen((end) {
        keyLost = _isKeyLost(end);
        _end();
      }),
    );
    if (Platform.isAndroid) {
      try {
        await UniversalBle.requestMtu(_id, 517);
      } on Exception {
        // A small MTU is slower but works.
      }
    }
    final services = await UniversalBle.discoverServices(_id, timeout: const Duration(seconds: 20));
    final has = {
      for (final service in services)
        if (service.uuid == Gatt.service)
          for (final characteristic in service.characteristics) characteristic.uuid,
    };
    if (!has.containsAll(const [Gatt.toRadio, Gatt.fromRadio, Gatt.fromNum])) throw BluetoothProblem.failed;
    await _pair();
    _listening.add(
      UniversalBle.characteristicValueStream(_id, Gatt.fromNum, serviceId: Gatt.service).listen((_) {
        if (!_signals.isClosed) _signals.add(null);
      }),
    );
    await UniversalBle.subscribeNotifications(_id, Gatt.service, Gatt.fromNum, timeout: const Duration(seconds: 15));
  }

  /// The unit shows a six-digit code and the phone asks for it. Doing this first keeps reads from failing half-way.
  Future<void> _pair() async {
    const patience = Duration(seconds: 90);
    if (!Platform.isAndroid) {
      // The first protected read makes iOS ask.
      await UniversalBle.read(_id, Gatt.service, Gatt.fromNum, timeout: patience);
    } else if (await UniversalBle.isPaired(_id) != true) {
      try {
        await UniversalBle.pair(_id, timeout: patience);
      } on Exception {
        throw BluetoothProblem.pairing;
      }
    }
  }

  @override
  Stream<void> get signals => _signals.stream;

  @override
  Future<void> write(Uint8List toRadio) =>
      UniversalBle.write(_id, Gatt.service, Gatt.toRadio, toRadio, timeout: const Duration(seconds: 15));

  @override
  Future<Uint8List> read() async {
    try {
      // The unit holds this back until it has something to say during the handshake.
      return await UniversalBle.read(_id, Gatt.service, Gatt.fromRadio, timeout: const Duration(seconds: 30));
    } on UniversalBleException catch (e) {
      // How the plugin reports a value that CoreBluetooth has left out: there is nothing to read.
      if (e.code == UniversalBleErrorCode.readFailed && e.message == 'No value') return Uint8List(0);
      rethrow;
    }
  }

  @override
  Future<void> hurry(bool on) async {
    // iOS decides about the speed on its own.
    if (!Platform.isAndroid) return;
    await UniversalBle.requestConnectionPriority(_id, on ? BleConnectionPriority.highPerformance : BleConnectionPriority.balanced);
  }

  void _end() {
    for (final subscription in _listening) {
      unawaited(subscription.cancel());
    }
    _listening.clear();
    if (!_signals.isClosed) unawaited(_signals.close());
  }

  @override
  Future<void> disconnect() async {
    _end();
    await UniversalBle.disconnect(_id);
  }
}
