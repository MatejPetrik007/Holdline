// SPDX-License-Identifier: GPL-3.0-only
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:holdline/bluetooth.dart';
import 'package:holdline/language.dart';
import 'package:holdline/main.dart' as app;
import 'package:holdline/model.dart';
import 'package:holdline/phone.dart';
import 'package:holdline/strings.g.dart';
import 'package:holdline/ui/app.dart';
import 'package:holdline/ui/home.dart' show Place;
import 'package:holdline_core/holdline_core.dart' show QuestionState;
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

  testWidgets('the whole way: alert, confirmation, language, question, update, restart', (tester) async {
    tester.platformDispatcher.localesTestValue = const [Locale('cs')];
    addTearDown(tester.platformDispatcher.clearLocalesTestValue);
    await app.main();
    await tester.until(find.text(cs.connectDemo));
    await picture(tester, '1-connect');

    // The button on the first page has the name of the language. This phone really has to keep the choice.
    await tester.choose('Čeština');
    await picture(tester, '2-settings');
    await tester.choose('Slovenčina');
    await tester.until(find.text('Jazyk aplikácie'));
    expect(await Phone.language(), 'sk');
    await picture(tester, '3-slovak');
    await tester.choose('Podľa telefónu');
    await tester.until(find.text(cs.appLanguage));
    expect(await Phone.language(), isNull);
    await tester.until(find.text(await Phone.version() ?? '?'));

    await tester.open(cs.alertTitle);
    await tester.choose(cs.connectDemo);
    await tester.until(find.textContaining('Ukázka: Voda'));
    expect(find.text(cs.bannerDemo), findsOneWidget);
    await picture(tester, '4-alert');
    await tester.choose(cs.alertConfirm);
    await tester.until(find.text(cs.alertConfirmed));

    await tester.open(cs.tabUnit);
    await picture(tester, '5-unit');
    await tester.choose('English');
    await tester.open(cs.alertTitle);
    await tester.until(find.textContaining('Example: Tap water'));

    await tester.open(cs.tabAsk);
    await tester.choose(cs.topic2);
    await tester.ensureVisible(find.text(cs.askSend));
    await picture(tester, '6-question');
    await tester.choose(cs.askSend);
    await tester.until(find.text(cs.askAccepted));
    // Ten seconds later the app looks at what has become of both.
    await tester.until(find.text(cs.askArrived), within: const Duration(seconds: 20));
    await tester.open(cs.alertTitle);
    expect(find.text(cs.alertKnown), findsOneWidget);

    await tester.open(cs.tabUnit);
    await tester.choose(cs.updateStart('1.1.0'));
    // The progress and the result have to be on the screen without any scrolling.
    await tester.until(find.textContaining(RegExp(r'jednotky, [3-9]\d')).hitTestable(), within: const Duration(seconds: 60));
    await picture(tester, '7-sending');
    await tester.until(find.text(cs.updateDone('1.1.0')).hitTestable(), within: const Duration(seconds: 90));
    await picture(tester, '8-done');
    await tester.choose(cs.disconnect);
    await tester.until(find.text(cs.connectSearch));

    // No unit is near, and the iOS simulator has no Bluetooth at all. The app says so, whatever it is.
    await tester.choose(cs.connectSearch);
    await tester.pump(const Duration(seconds: 3));
    await picture(tester, '9-search');
    if (find.text(cs.cancel).evaluate().isNotEmpty) await tester.choose(cs.cancel);
    await tester.until(find.text(cs.connectSearch));
  });

  testWidgets('what the demo unit does not reach', (tester) async {
    final model = HoldlineModel(PhoneBluetooth(), DemoStore());
    addTearDown(model.dispose);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.pumpWidget(HoldlineApp(model, AppLanguage()));
    Future<void> show(
      String name,
      UiState state, {
      Place page = Place.alert,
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
      await tester.tap(find.byType(NavigationDestination).at(page.index));
      await tester.pump(const Duration(milliseconds: 600));
      if (at != null) await tester.ensureVisible(find.text(at));
      await picture(tester, name);
    }

    const dark = Brightness.dark;
    const pl = Strings('pl');
    const sk = Strings('sk');
    await show('a-found', const UiState(link: Searching([FoundUnit('1', 'Meshtastic_a1b2', -52), FoundUnit('2', 'Meshtastic_09ff', -88)])));
    await show('b-denied', UiState(link: Idle((t) => t.bluetoothDenied, true)), brightness: dark);
    await show('c-no-unit', const UiState(), page: Place.ask, language: 'sk');
    final report = ReportState.at(on: true, received: true, last: DateTime(2026, 12, 25, 18, 5), next: DateTime(2026, 12, 26, 16, 40));
    final danger = UiState(link: Connected(unit()), alert: AlertShown(alert()), update: const UpToDate(), report: report);
    await show('d-danger', danger, language: 'sk');
    await show('e-danger-dark', danger, brightness: dark);
    await show('f-strip', danger, page: Place.ask, language: 'sk');
    await show('g-strip-dark', danger, page: Place.settings, brightness: dark);
    await show(
      'h-expired',
      UiState(
        link: Connected(unit(testKeys: true)),
        alert: AlertShown(alert(expired: true, original: true)),
        update: UpdateFailed((t) => t.errorOffline),
      ),
      brightness: dark,
    );
    final sending = UiState(link: Connected(unit()), alert: const NoAlert(), update: const Sending(37));
    await show('i-sending', sending, page: Place.unit, brightness: dark, language: 'pl');
    await show('j-sending-strip', sending, language: 'pl');
    final calm = UiState(link: Connected(unit()), alert: const NoAlert());
    await show('k-question', calm, page: Place.ask, brightness: dark, language: 'pl', at: pl.askSend);
    await show(
      'l-not-activated',
      UiState(link: Connected(unit(activated: false)), alert: const NoAlert(), update: const UpToDate()),
      language: 'en',
    );
    final all = danger.copyWith(update: Available(release('1.3.0')));
    await show('m-large', all, letters: 2, language: 'sk');
    await show('n-large', all, letters: 2, language: 'sk', page: Place.unit);
    await show('o-large', all, letters: 2, language: 'sk', page: Place.unit, at: sk.languageTitle);
    await show('p-large', all, letters: 2, language: 'sk', page: Place.settings);
    final confirmed = danger.copyWith(alert: AlertShown(alert(confirmed: true)), ask: const AskDone(QuestionState.arrived));
    await show('q-confirmed', confirmed);
    await show('r-report', confirmed, page: Place.unit, at: cs.reportNote);
  });
}
