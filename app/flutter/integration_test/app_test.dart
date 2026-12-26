// SPDX-License-Identifier: GPL-3.0-only
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:holdline/bluetooth.dart';
import 'package:holdline/main.dart' as app;
import 'package:holdline/model.dart';
import 'package:holdline/strings.g.dart';
import 'package:holdline/ui/app.dart';
import 'package:integration_test/integration_test.dart';
import 'package:material_ui/material_ui.dart';

import '../test/support.dart';

/// Goes through the whole app with the demo unit, on an emulator or in the iOS simulator, and leaves pictures behind.
void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  late bool ready;
  setUp(() => ready = !Platform.isAndroid);

  Future<void> picture(WidgetTester tester, String name) async {
    if (!ready) {
      await binding.convertFlutterSurfaceToImage();
      ready = true;
    }
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    await binding.takeScreenshot(name);
  }

  testWidgets('the whole way: alert, language, question, update, restart', (tester) async {
    tester.platformDispatcher.localesTestValue = const [Locale('cs')];
    addTearDown(tester.platformDispatcher.clearLocalesTestValue);
    app.main();
    await tester.until(find.text(cs.connectDemo));
    await picture(tester, '1-connect');
    await tester.choose(cs.connectDemo);
    await tester.until(find.textContaining('Ukázka: Voda'));
    expect(find.text(cs.bannerDemo), findsOneWidget);
    await picture(tester, '2-unit');

    await tester.choose('English');
    await tester.until(find.textContaining('Example: Tap water'));

    await tester.choose(cs.topic2);
    await tester.ensureVisible(find.text(cs.askSend));
    await picture(tester, '3-question');
    await tester.choose(cs.askSend);
    await tester.until(find.text(cs.askAccepted));

    await tester.ensureVisible(find.text(cs.updateStart('1.1.0')));
    await picture(tester, '4-update');
    await tester.choose(cs.updateStart('1.1.0'));
    // The progress and the result have to be on the screen without any scrolling.
    await tester.until(find.textContaining(RegExp(r'jednotky, [3-9]\d')).hitTestable(), within: const Duration(seconds: 60));
    await picture(tester, '5-sending');
    await tester.until(find.text(cs.updateDone('1.1.0')).hitTestable(), within: const Duration(seconds: 90));
    await picture(tester, '6-done');
    await tester.choose(cs.disconnect);
    await tester.until(find.text(cs.connectSearch));

    // No unit is near, and the iOS simulator has no Bluetooth at all. The app says so, whatever it is.
    await tester.choose(cs.connectSearch);
    await tester.pump(const Duration(seconds: 3));
    await picture(tester, '7-search');
    if (find.text(cs.cancel).evaluate().isNotEmpty) await tester.choose(cs.cancel);
    await tester.until(find.text(cs.connectSearch));
  });

  testWidgets('what the demo unit does not reach', (tester) async {
    final model = HoldlineModel(PhoneBluetooth(), DemoStore());
    addTearDown(model.dispose);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.pumpWidget(HoldlineApp(model));
    Future<void> show(
      String name,
      UiState state, {
      String language = 'cs',
      Brightness brightness = Brightness.light,
      double letters = 1,
      String? at,
    }) async {
      tester.platformDispatcher.localesTestValue = [Locale(language)];
      tester.platformDispatcher.platformBrightnessTestValue = brightness;
      tester.platformDispatcher.textScaleFactorTestValue = letters;
      model.value = state;
      await tester.pump();
      if (at != null) await tester.ensureVisible(find.text(at));
      await picture(tester, name);
    }

    const dark = Brightness.dark;
    const pl = Strings('pl');
    await show('8-found', const UiState(link: Searching([FoundUnit('1', 'Meshtastic_a1b2', -52), FoundUnit('2', 'Meshtastic_09ff', -88)])));
    await show('9-denied', UiState(link: Idle((t) => t.bluetoothDenied, true)), brightness: dark);
    final danger = UiState(link: Connected(unit()), alert: AlertShown(alert()), update: const UpToDate());
    await show('a-danger', danger);
    await show('b-danger-dark', danger, brightness: dark);
    await show(
      'c-expired',
      UiState(
        link: Connected(unit(testKeys: true)),
        alert: AlertShown(alert(expired: true, original: true)),
        update: UpdateFailed((t) => t.errorOffline),
      ),
      brightness: dark,
    );
    await show(
      'd-sending',
      UiState(link: Connected(unit()), alert: const NoAlert(), update: const Sending(37)),
      brightness: dark,
      language: 'pl',
    );
    await show(
      'e-question',
      UiState(link: Connected(unit()), alert: const NoAlert()),
      brightness: dark,
      language: 'pl',
      at: pl.askSend,
    );
    await show(
      'f-not-activated',
      UiState(link: Connected(unit(activated: false)), alert: const NoAlert(), update: const UpToDate()),
      language: 'en',
    );
    final all = UiState(link: Connected(unit()), alert: const NoAlert(), update: Available(release('1.3.0')));
    await show('g-large', all, letters: 2);
    await show('h-large', all, letters: 2, at: cs.languageTitle);
  });
}
