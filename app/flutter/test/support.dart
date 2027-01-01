// SPDX-License-Identifier: GPL-3.0-only
import 'dart:async';
import 'dart:collection';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:holdline/bluetooth.dart';
import 'package:holdline/language.dart';
import 'package:holdline/model.dart';
import 'package:holdline/release_store.dart';
import 'package:holdline/strings.g.dart';
import 'package:holdline/ui/app.dart';
import 'package:holdline_core/holdline_core.dart';
import 'package:material_ui/material_ui.dart';
import 'package:universal_ble/universal_ble.dart';

const cs = Strings('cs');

Release release(String version) =>
    Release(board: 'heltec-wireless-paper', version: Version.parse(version)!, versionText: version, size: 1457904, sha512: '');

UnitInfo unit({bool activated = true, bool router = false, bool testKeys = false, bool reports = true, String language = 'cs'}) => UnitInfo(
  activated: activated,
  router: router,
  reports: reports,
  testKeys: testKeys,
  unitId: 0x0a0b0c0d,
  version: const Version(1, 2, 0),
  language: language,
  versionFloor: const Version(1, 2, 0),
  board: 'heltec-wireless-paper',
);

UnitAlert alert({
  Severity severity = Severity.danger,
  bool expired = false,
  bool original = false,
  bool confirmed = false,
  bool known = false,
}) => UnitAlert(
  id: 1,
  severity: severity,
  expired: expired,
  original: original,
  confirmed: confirmed,
  known: known,
  issuedAt: DateTime.utc(2026, 12, 25, 16, 57),
  expiresAt: DateTime.utc(2026, 12, 25, 22),
  language: original ? 'pl' : 'cs',
  text: original ? 'Wyciek chloru. Zamknij okna i nie wychodź z domu.' : 'Únik chloru. Zavřete okna a nevycházejte ven.',
);

/// The website, with the release that the demo unit takes.
class DemoStore extends ReleaseStore {
  DemoStore() : super(folder: () async => Directory.systemTemp, keys: () => throw UnimplementedError());

  @override
  Future<List<Release>> list() async => [DemoUnit.firmware().release];

  @override
  Future<Firmware> download(Release release) async => DemoUnit.firmware();
}

/// The website over a slow connection: a download ends when the test says so.
class SlowStore extends DemoStore {
  final loaded = Completer<Firmware>();

  @override
  Future<Firmware> download(Release release) => loaded.future;
}

/// A phone's Bluetooth with one unit nearby: the demo unit behind Meshtastic's three characteristics. The app's own
/// Bluetooth code and the plugin's queue run as they do on a phone. It is called while a test lets time pass, where only
/// expectSync() is allowed.
class FakeRadio extends UniversalBlePlatform {
  FakeRadio() {
    UniversalBle.setInstance(this);
  }

  static const id = 'aa:bb:cc:dd:ee:ff';
  static const _allowed = [CharacteristicProperty.read, CharacteristicProperty.write, CharacteristicProperty.notify];

  final flash = DemoFlash();
  final _out = Queue<Uint8List>();
  UnitPort? unit;
  bool scanning = false;
  int connections = 0;
  int written = 0;
  int reading = 0;

  AvailabilityState state = AvailabilityState.poweredOn;
  bool allowed = true;
  bool wrongCode = false;

  /// The answer to this many further messages gets lost, once.
  int? losesAfter;
  bool gone = false;

  @override
  Future<AvailabilityState> getBluetoothAvailabilityState() async => state;

  @override
  Future<void> requestPermissions({bool withAndroidFineLocation = false}) async {
    if (!allowed) throw UniversalBleException(code: UniversalBleErrorCode.bluetoothUnauthorized, message: 'no');
  }

  @override
  Future<void> startScan({ScanFilter? scanFilter, PlatformConfig? platformConfig}) async {
    expectSync(scanFilter!.withServices, [Gatt.service]);
    scanning = true;
    updateScanResult(BleDevice(deviceId: id, name: 'Meshtastic_a1b2', rssi: -52));
    updateScanResult(BleDevice(deviceId: '11:22:33:44:55:66', name: null, rssi: 127));
  }

  @override
  Future<void> stopScan() async => scanning = false;

  @override
  Future<void> connect(
    String deviceId, {
    Duration? connectionTimeout,
    bool autoConnect = false,
    ConnectionPlatformConfig? platformConfig,
  }) async {
    if (gone) return; // no answer, like a unit that is off
    connections++;
    _out.clear();
    final now = unit = DemoUnit(flash, now: TestWidgetsFlutterBinding.instance.clock.now);
    now.incoming.listen((message) {
      if (losesAfter case final left?) {
        losesAfter = left == 0 ? null : left - 1;
        if (left == 0) return;
      }
      _out.add(message);
      updateCharacteristicValue(id, Gatt.fromNum, Uint8List(4), null, serviceId: Gatt.service);
    }, onDone: () => updateConnection(id, false));
    Timer.run(() => updateConnection(id, true));
  }

  @override
  Future<void> disconnect(String deviceId) async {
    unit?.close();
    unit = null;
    updateConnection(id, false);
  }

  @override
  Future<BleConnectionState> getConnectionState(String deviceId) async =>
      unit == null ? BleConnectionState.disconnected : BleConnectionState.connected;

  @override
  Future<List<BleService>> discoverServices(
    String deviceId,
    bool withDescriptors, {
    DiscoverServicesPlatformConfig? platformConfig,
  }) async => [
    BleService('180a', []),
    BleService(Gatt.service, [
      for (final uuid in [Gatt.toRadio, Gatt.fromRadio, Gatt.fromNum]) BleCharacteristic(uuid, _allowed, []),
    ]),
  ];

  @override
  Future<Uint8List> readValue(String deviceId, String service, String characteristic, {Duration? timeout}) async {
    if (characteristic == Gatt.fromNum) {
      if (wrongCode) throw UniversalBleException(code: UniversalBleErrorCode.insufficientAuthentication, message: 'no');
      return Uint8List(4);
    }
    expectSync(++reading, 1, reason: 'one read at a time');
    await Future<void>.delayed(const Duration(milliseconds: 1));
    reading--;
    return _out.isEmpty ? Uint8List(0) : _out.removeFirst();
  }

  @override
  Future<void> writeValue(
    String deviceId,
    String service,
    String characteristic,
    Uint8List value,
    BleOutputProperty bleOutputProperty,
  ) async {
    expectSync((characteristic, bleOutputProperty), (Gatt.toRadio, BleOutputProperty.withResponse));
    written++;
    await unit!.send(value);
  }

  @override
  Future<void> setNotifiable(String deviceId, String service, String characteristic, BleInputProperty bleInputProperty) async =>
      expectSync((characteristic, bleInputProperty), (Gatt.fromNum, BleInputProperty.notification));

  @override
  dynamic noSuchMethod(Invocation invocation) => throw UnimplementedError('${invocation.memberName}');
}

extension Going on WidgetTester {
  /// Starts the app in Czech. The model ends with the test.
  Future<HoldlineModel> start({ReleaseStore? store, AppLanguage? language}) async {
    platformDispatcher.localesTestValue = const [Locale('cs')];
    addTearDown(platformDispatcher.clearLocalesTestValue);
    final model = HoldlineModel(PhoneBluetooth(), store ?? DemoStore());
    await pumpWidget(_Owner(model, language ?? AppLanguage()));
    return model;
  }

  /// Chooses a page in the menu at the bottom.
  Future<void> open(String page) async {
    await tap(find.descendant(of: find.byType(NavigationBar), matching: find.text(page)));
    await pump(const Duration(milliseconds: 600));
  }

  /// The person goes to another app, or comes back.
  void leave() => [AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.paused].forEach(_pass);
  void comeBack() => [AppLifecycleState.hidden, AppLifecycleState.inactive, AppLifecycleState.resumed].forEach(_pass);
  void _pass(AppLifecycleState state) => binding.handleAppLifecycleStateChanged(state);

  /// Lets time pass until [finder] finds something.
  Future<void> until(Finder finder, {Duration within = const Duration(seconds: 10)}) async {
    for (var waited = Duration.zero; waited < within; waited += const Duration(milliseconds: 50)) {
      if (finder.evaluate().isNotEmpty) return;
      await pump(const Duration(milliseconds: 50));
    }
    fail('${finder.describeMatch(Plurality.zero)} after $within');
  }

  Future<void> choose(String text) async {
    final it = find.text(text);
    await ensureVisible(it);
    await pump(const Duration(milliseconds: 400));
    await tap(it);
    await pump();
  }
}

/// Ends the model together with its app: a test may leave no timer behind.
class _Owner extends StatefulWidget {
  const _Owner(this.model, this.language);
  final HoldlineModel model;
  final AppLanguage language;

  @override
  State<_Owner> createState() => _OwnerState();
}

class _OwnerState extends State<_Owner> {
  @override
  void dispose() {
    widget.model.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => HoldlineApp(widget.model, widget.language);
}
