// SPDX-License-Identifier: GPL-3.0-only
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:holdline/model.dart';
import 'package:holdline_core/holdline_core.dart';
import 'package:material_ui/material_ui.dart';
import 'package:universal_ble/universal_ble.dart';

import 'support.dart';

/// Goes through the app with a unit on the other end of a make-believe Bluetooth.
void main() {
  Future<(FakeRadio, HoldlineModel)> connected(WidgetTester tester, {SlowStore? store}) async {
    final radio = FakeRadio();
    final model = await tester.start(store: store);
    await tester.choose(cs.connectSearch);
    await tester.until(find.text('Meshtastic_a1b2'));
    expect(find.text('11:22:33:44:55:66'), findsOneWidget);
    expect(radio.scanning, isTrue);
    await tester.choose('Meshtastic_a1b2');
    await tester.until(find.textContaining('Ukázka: Voda'));
    expect(radio.scanning, isFalse);
    return (radio, model);
  }

  testWidgets('search, connect, language, question', (tester) async {
    final (radio, _) = await connected(tester);
    expect(find.text(cs.bannerDemo), findsNothing); // the unit is real as far as the app knows
    await tester.open(cs.tabUnit);
    expect(find.text('51a7de30'), findsNothing);
    expect(find.text('de300001'), findsOneWidget);

    await tester.choose('English');
    await tester.until(find.textContaining('Example: Tap water'));
    expect(radio.flash.language, 'en');

    await tester.open(cs.tabAsk);
    await tester.choose(cs.topic2);
    expect(find.text(cs.topic2Text), findsOneWidget);
    await tester.choose(cs.askSend);
    await tester.until(find.text(cs.askAccepted));
    await tester.choose(cs.askAgain);
    expect(find.text(cs.topic2Text), findsNothing);
    await tester.choose(cs.topic5);
    await tester.choose(cs.askSend);
    await tester.until(find.text(cs.askWait(10)));

    await tester.open(cs.tabUnit);
    await tester.choose(cs.disconnect);
    await tester.until(find.text(cs.connectSearch));
    expect(radio.unit, isNull);
  });

  testWidgets('without a unit, the pages that need one lead to the search', (tester) async {
    final radio = FakeRadio();
    await tester.start();
    await tester.open(cs.tabUnit);
    expect(find.text(cs.noUnit), findsOneWidget);
    await tester.open(cs.tabAsk);
    expect(find.text(cs.ask112), findsOneWidget);
    await tester.choose(cs.connectSearch);
    await tester.until(find.text('Meshtastic_a1b2'));
    // A look at another page does not stop the search, and coming back does not start a second one.
    await tester.open(cs.tabUnit);
    expect(radio.scanning, isTrue);
    await tester.choose(cs.connectSearch);
    await tester.choose('Meshtastic_a1b2');
    await tester.until(find.textContaining('Ukázka: Voda'));
    expect(radio.connections, 1);
  });

  testWidgets('a confirmation and a question reach the crisis centre', (tester) async {
    await connected(tester);
    await tester.open(cs.tabUnit);
    await tester.until(find.textContaining(cs.reportReceived));
    await tester.open(cs.alertTitle);
    await tester.choose(cs.alertConfirm);
    await tester.until(find.text(cs.alertConfirmed));
    expect(find.text(cs.alertConfirm), findsNothing);
    await tester.until(find.text(cs.alertKnown), within: const Duration(minutes: 1));

    await tester.open(cs.tabAsk);
    await tester.choose(cs.topic5);
    await tester.choose(cs.askSend);
    await tester.until(find.text(cs.askAccepted));
    await tester.until(find.text(cs.askArrived), within: const Duration(seconds: 12));
  });

  testWidgets('an update: progress on every page, restart, version confirmed', (tester) async {
    final screenOn = <Object?>[];
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('cz.holdline.app/phone'), (call) async {
      if (call.method == 'keepScreenOn') screenOn.add(call.arguments);
      return null;
    });
    final (radio, model) = await connected(tester);
    await tester.choose(cs.alertConfirm); // an alert that waits for this comes before an update
    await tester.open(cs.tabUnit);
    await tester.until(find.text(cs.updateStart('1.1.0')));
    await tester.choose(cs.updateStart('1.1.0'));
    final progress = find.textContaining('Posílám do jednotky').hitTestable();
    await tester.until(progress);
    expect(tester.widget<TextButton>(find.widgetWithText(TextButton, cs.disconnect)).onPressed, isNull);
    // Back does not end it, neither from this page nor from the first one.
    await tester.binding.handlePopRoute();
    await tester.pump();
    expect(find.textContaining('Ukázka: Voda'), findsOneWidget);
    await tester.binding.handlePopRoute();
    await tester.pump();
    expect(model.value.update.busy, isTrue);
    // The other pages show how far it is, and lead back.
    for (final page in [cs.tabAsk, cs.tabSettings, cs.alertTitle]) {
      await tester.open(page);
      expect(progress, findsOneWidget, reason: page);
    }

    await tester.until(find.text(cs.updateRestarting), within: const Duration(minutes: 2));
    await tester.until(find.text(cs.updateDone('1.1.0')), within: const Duration(minutes: 1));
    expect(radio.connections, 2);
    // The phone's screen stayed on the whole time, and no longer.
    expect(screenOn, [true, false]);
    expect(radio.flash.version, const Version(1, 1, 0));
    await tester.choose(cs.updateDone('1.1.0'));
    expect(find.text('1.1.0'), findsOneWidget); // in the details
    // Seen once is enough.
    await tester.open(cs.alertTitle);
    expect(find.text(cs.updateDone('1.1.0')), findsNothing);
    // The new connection works: the alert is asked for again.
    await tester.open(cs.tabUnit);
    await tester.choose('Polski');
    await tester.open(cs.alertTitle);
    await tester.until(find.textContaining('Przykład: Woda'));
  });

  testWidgets('an update starts over once after a lost answer, and then lets the person decide', (tester) async {
    final (radio, _) = await connected(tester);
    await tester.open(cs.tabUnit);
    await tester.until(find.text(cs.updateStart('1.1.0')));
    await tester.choose(cs.updateStart('1.1.0'));
    final halfWay = find.textContaining(RegExp(r'jednotky, [45]\d'));
    await tester.until(halfWay);
    radio.losesAfter = 5;
    await tester.until(find.textContaining(RegExp(r'jednotky, 1?\d ')), within: const Duration(seconds: 30));
    await tester.until(halfWay);
    radio.losesAfter = 5;
    await tester.until(find.text(cs.errorNoAnswer), within: const Duration(seconds: 30));
    expect(radio.flash.version, const Version(1, 0, 0));
    await tester.choose(cs.retry);
    await tester.until(find.text(cs.updateDone('1.1.0')), within: const Duration(minutes: 1));
  });

  testWidgets('a unit that does not come back after its update', (tester) async {
    final (radio, _) = await connected(tester);
    await tester.open(cs.tabUnit);
    await tester.until(find.text(cs.updateStart('1.1.0')));
    await tester.choose(cs.updateStart('1.1.0'));
    await tester.until(find.text(cs.updateRestarting), within: const Duration(minutes: 1));
    radio.gone = true;
    await tester.until(find.text(cs.updateUnconfirmed), within: const Duration(minutes: 3));
  });

  testWidgets('a connection that breaks', (tester) async {
    final (radio, _) = await connected(tester);
    await tester.open(cs.tabUnit);
    radio.unit!.close();
    // The first page says so, wherever the person is.
    await tester.until(find.text(cs.errorLost));
    expect(find.text(cs.connectSearch), findsOneWidget);
  });

  testWidgets('a connection that breaks while the update is still being downloaded', (tester) async {
    final store = SlowStore();
    final (radio, _) = await connected(tester, store: store);
    await tester.open(cs.tabUnit);
    await tester.until(find.text(cs.updateStart('1.1.0')));
    await tester.choose(cs.updateStart('1.1.0'));
    await tester.until(find.text(cs.updateDownloading));
    radio.unit!.close();
    await tester.until(find.text(cs.errorLost));
    // The end of the download changes nothing any more.
    store.loaded.completeError(const SocketException('offline'));
    await tester.pump(const Duration(seconds: 1));
    expect(find.text(cs.connectSearch), findsOneWidget);
    expect(find.text(cs.errorOffline), findsNothing);
  });

  testWidgets('the list of units holds still while the strength changes', (tester) async {
    final radio = FakeRadio();
    await tester.start();
    await tester.choose(cs.connectSearch);
    await tester.until(find.text('Meshtastic_a1b2'));
    void hear(String id, String name, int rssi) => radio.updateScanResult(BleDevice(deviceId: id, name: name, rssi: rssi));
    double top(String name) => tester.getTopLeft(find.text(name)).dy;

    hear('22:22:22:22:22:22', 'Meshtastic_09ff', -50);
    await tester.until(find.text('Meshtastic_09ff'));
    expect(top('Meshtastic_a1b2'), lessThan(top('Meshtastic_09ff')));
    for (final rssi in [-45, -58, -44, -66, -47]) {
      hear('22:22:22:22:22:22', 'Meshtastic_09ff', rssi);
      await tester.pump(const Duration(milliseconds: 50));
      expect(top('Meshtastic_a1b2'), lessThan(top('Meshtastic_09ff')));
    }
    // A unit that is really closer comes to the top.
    for (var i = 0; i < 12; i++) {
      hear(FakeRadio.id, 'Meshtastic_a1b2', -90);
    }
    await tester.pump(const Duration(milliseconds: 50));
    expect(top('Meshtastic_09ff'), lessThan(top('Meshtastic_a1b2')));
  });

  testWidgets('off the screen, the app neither searches nor asks the unit', (tester) async {
    final radio = FakeRadio();
    await tester.start();
    await tester.choose(cs.connectSearch);
    await tester.until(find.text('Meshtastic_a1b2'));
    tester.leave();
    await tester.pump(const Duration(seconds: 1));
    expect(radio.scanning, isFalse);
    tester.comeBack();
    await tester.pump(const Duration(seconds: 1));
    expect(radio.scanning, isTrue);

    await tester.choose('Meshtastic_a1b2');
    await tester.until(find.textContaining('Ukázka: Voda'));
    await tester.pump(const Duration(seconds: 1));
    tester.leave();
    final before = radio.written;
    await tester.pump(const Duration(minutes: 3));
    expect(radio.written, before);
    // Back again, it asks at once.
    tester.comeBack();
    await tester.pump(const Duration(seconds: 1));
    expect(radio.written, greaterThan(before));
    expect(find.textContaining('Ukázka: Voda'), findsOneWidget);
  });

  testWidgets('a wrong code from the unit\'s screen', (tester) async {
    final radio = FakeRadio()..wrongCode = true;
    await tester.start();
    await tester.choose(cs.connectSearch);
    await tester.until(find.text('Meshtastic_a1b2'));
    await tester.choose('Meshtastic_a1b2');
    await tester.until(find.text(cs.errorPairing));
    expect(radio.unit, isNull);
  });

  testWidgets('a unit that does not answer, and giving up', (tester) async {
    FakeRadio().gone = true;
    await tester.start();
    await tester.choose(cs.connectSearch);
    await tester.until(find.text('Meshtastic_a1b2'));
    await tester.choose('Meshtastic_a1b2');
    await tester.until(find.text(cs.connectConnecting('Meshtastic_a1b2')));
    await tester.choose(cs.cancel);
    await tester.until(find.text(cs.connectSearch));
    // What was given up does not come back as an error.
    await tester.pump(const Duration(minutes: 1));
    expect(find.text(cs.errorConnect), findsNothing);

    await tester.choose(cs.connectSearch);
    await tester.until(find.text('Meshtastic_a1b2'));
    await tester.choose('Meshtastic_a1b2');
    await tester.until(find.text(cs.errorConnect), within: const Duration(minutes: 1));
  });

  testWidgets('no permission, no Bluetooth, Bluetooth off', (tester) async {
    final radio = FakeRadio()..allowed = false;
    await tester.start();
    await tester.choose(cs.connectSearch);
    await tester.until(find.text(cs.bluetoothDenied));
    await tester.choose(cs.openSettings);
    radio
      ..allowed = true
      ..state = AvailabilityState.unsupported;
    await tester.choose(cs.connectSearch);
    await tester.until(find.text(cs.bluetoothMissing));
    expect(find.text(cs.openSettings), findsNothing);
    radio.state = AvailabilityState.poweredOff;
    await tester.choose(cs.connectSearch);
    await tester.until(find.text(cs.bluetoothOff));
  });

  testWidgets('the demo says that it is one', (tester) async {
    await tester.start();
    await tester.choose(cs.connectDemo);
    await tester.until(find.textContaining('Ukázka: Voda'));
    expect(find.text(cs.bannerDemo), findsOneWidget);
  });
}
