// SPDX-License-Identifier: GPL-3.0-only
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:holdline/bluetooth.dart';
import 'package:holdline/language.dart';
import 'package:holdline/model.dart';
import 'package:holdline/strings.g.dart';
import 'package:holdline/ui/common.dart';
import 'package:holdline/ui/theme.dart';
import 'package:holdline_core/holdline_core.dart';
import 'package:material_ui/material_ui.dart';

import 'support.dart';

void main() {
  final states = <String, UiState>{
    'start': const UiState(),
    'denied': UiState(link: Idle((t) => t.bluetoothDenied, true)),
    'searching': const UiState(link: Searching()),
    'found': const UiState(link: Searching([FoundUnit('1', 'Meshtastic_a1b2', -52), FoundUnit('2', 'Meshtastic_09ff', -88)])),
    'connecting': const UiState(link: Connecting('Meshtastic_a1b2')),
    'loading': UiState(link: Connected(unit())),
    'danger': UiState(
      link: Connected(unit()),
      alert: AlertShown(alert()),
      update: const UpToDate(),
      report: ReportState.at(on: true, next: DateTime.utc(2026, 12, 25, 17, 5)),
    ),
    'warning': UiState(
      link: Connected(unit()),
      alert: AlertShown(alert(severity: Severity.warning, confirmed: true)),
      ask: const AskDone(),
      update: Available(release('1.3.0')),
      report: ReportState.at(on: true, last: DateTime.utc(2026, 12, 25, 17), next: DateTime.utc(2026, 12, 26, 15)),
    ),
    'info': UiState(
      link: Connected(unit(), demo: true),
      alert: AlertShown(alert(severity: Severity.info, confirmed: true, known: true)),
      ask: AskFailed((t) => t.askWait(10)),
      update: UpdateFailed((t) => t.errorOffline),
      report: ReportState.at(on: true, received: true, last: DateTime.utc(2026, 12, 25, 17), next: DateTime.utc(2026, 12, 26, 15)),
    ),
    'asked': UiState(
      link: Connected(unit()),
      alert: const NoAlert(),
      ask: const AskDone(QuestionState.arrived),
      report: const ReportState.at(on: false),
    ),
    'expired': UiState(
      link: Connected(unit(testKeys: true, activated: false)),
      alert: AlertShown(alert(expired: true, original: true)),
      update: const Sending(37),
    ),
    'unsupported': UiState(link: Connected(unit()), alert: const AlertUnsupported(), update: const UpdateDone(Version(1, 3, 0))),
    'failed': UiState(link: Connected(unit()), alert: const NoAlert(), update: UpdateFailed((t) => t.errorSignature, release('1.3.0'))),
  };

  /// Shows every state on every page of the menu.
  Future<void> everywhere(WidgetTester tester, HoldlineModel model, Strings t, Future<void> Function(String name) look) async {
    for (final MapEntry(key: name, value: state) in states.entries) {
      model.value = state;
      await tester.pump();
      for (final page in [t.alertTitle, t.tabAsk, t.tabUnit, t.tabSettings]) {
        await tester.open(page);
        await tester.pump(const Duration(seconds: 1));
        await look('$name, $page');
      }
    }
  }

  for (final brightness in Brightness.values) {
    testWidgets('every screen is readable and easy to hit, ${brightness.name}', (tester) async {
      final semantics = tester.ensureSemantics();
      tester.platformDispatcher.platformBrightnessTestValue = brightness;
      addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
      tester.view.physicalSize = const Size(390, 2400);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final model = await tester.start();
      final problems = <String>[];
      await everywhere(tester, model, cs, (name) async {
        for (final guideline in [
          androidTapTargetGuideline,
          iOSTapTargetGuideline,
          labeledTapTargetGuideline,
          // While an update runs, the language is switched off, and what is switched off may be pale.
          if (!model.value.update.busy) textContrastGuideline,
        ]) {
          final result = await guideline.evaluate(tester);
          if (!result.passed) problems.add('$name: ${result.reason}');
        }
      });
      expect(problems, isEmpty);
      semantics.dispose();
    });
  }

  for (final language in Strings.languages) {
    testWidgets('large letters on a small phone fit, $language', (tester) async {
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      tester.view.physicalSize = const Size(320, 568);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final model = await tester.start();
      tester.platformDispatcher.localesTestValue = [Locale(language)];
      await tester.pump();
      await everywhere(tester, model, Strings(language), (name) async => expect(tester.takeException(), isNull, reason: name));
    });
  }

  testWidgets('letters may grow while the app is open', (tester) async {
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    final model = await tester.start();
    model.value = states['danger']!;
    await tester.pump();
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    await tester.pump();
    expect(tester.takeException(), isNull);
  });

  testWidgets('nothing about the app looks like an alert', (tester) async {
    final model = await tester.start();
    model.value = UiState(link: Connected(unit(testKeys: true, activated: false)), alert: const NoAlert());
    await tester.pump();
    final banners = tester.widgetList<Block>(find.descendant(of: find.byType(NoteBanner), matching: find.byType(Block)));
    expect(banners, hasLength(2));
    final colors = tester.element(find.byType(NoteBanner).first).colors;
    for (final banner in banners) {
      expect(banner.color, colors.onSurface);
      expect([AlertColors.light.danger, AlertColors.light.warning, colors.errorContainer], isNot(contains(banner.color)));
    }
    // A unit that is not activated sends no questions, so the app does not offer any.
    await tester.open(cs.tabAsk);
    expect(find.text(cs.ask112), findsOneWidget);
    expect(find.text(cs.askSend), findsNothing);
  });

  testWidgets('only a valid alert that nobody has confirmed asks for a confirmation', (tester) async {
    final model = await tester.start();
    Future<void> shows(UnitAlert alert, {bool reports = true, bool button = false, String? text}) async {
      model.value = UiState(
        link: Connected(unit(reports: reports)),
        alert: AlertShown(alert),
      );
      await tester.pump();
      expect(find.widgetWithText(FilledButton, cs.alertConfirm), button ? findsOneWidget : findsNothing);
      for (final t in [cs.alertConfirmed, cs.alertKnown]) {
        expect(find.text(t), t == text ? findsOneWidget : findsNothing);
      }
    }

    await shows(alert(), button: true);
    await shows(alert(confirmed: true), text: cs.alertConfirmed);
    await shows(alert(confirmed: true, known: true), text: cs.alertKnown);
    await shows(alert(expired: true));
    // Older firmware knows no confirmations. A button without an effect would be a lie.
    await shows(alert(), reports: false);
  });

  testWidgets('the person sees when the unit reports what to the crisis centre', (tester) async {
    final model = await tester.start();
    model.value = UiState(link: Connected(unit()), alert: const NoAlert());
    await tester.pump();
    await tester.open(cs.tabUnit);
    expect(find.text(cs.reportTitle), findsNothing); // the unit has not told yet
    final last = DateTime(2026, 12, 25, 18, 5), next = DateTime(2026, 12, 26, 9, 30);
    for (final (report, text) in [
      (const ReportState.at(on: false), cs.reportOff),
      (ReportState.at(on: true, next: next), '${cs.reportNone} ${cs.reportNext('26. 12. 9:30')}'),
      (ReportState.at(on: true, last: last), '${cs.reportLast('25. 12. 18:05')} ${cs.reportUnconfirmed}'),
      (ReportState.at(on: true, last: last, received: true), '${cs.reportLast('25. 12. 18:05')} ${cs.reportReceived}'),
    ]) {
      model.value = model.value.copyWith(report: report);
      await tester.pump();
      expect(find.text(cs.reportTitle), findsOneWidget);
      expect(find.text(text), findsOneWidget);
      expect(find.text(cs.reportNote), report.on ? findsOneWidget : findsNothing);
    }
  });

  testWidgets('while an update runs, a screen reader hears what is switched off', (tester) async {
    final semantics = tester.ensureSemantics();
    final model = await tester.start();
    model.value = UiState(link: Connected(unit()), alert: AlertShown(alert()), update: const Sending(37));
    await tester.pump();
    for (final (page, texts) in [
      (cs.alertTitle, [cs.alertConfirm]),
      (cs.tabAsk, [cs.askSend]),
      (cs.tabUnit, [cs.disconnect, 'Polski']),
    ]) {
      await tester.open(page);
      for (final text in texts) {
        expect(tester.getSemantics(find.text(text)), isSemantics(hasEnabledState: true, isEnabled: false), reason: text);
      }
    }
    semantics.dispose();
  });

  testWidgets('a question has at most 200 bytes, and own words are not replaced', (tester) async {
    final model = await tester.start();
    model.value = UiState(link: Connected(unit()), alert: const NoAlert());
    await tester.pump();
    await tester.open(cs.tabAsk);
    bool canSend() => tester.widget<FilledButton>(find.widgetWithText(FilledButton, cs.askSend)).onPressed != null;
    expect(canSend(), isFalse);
    await tester.enterText(find.byType(TextField), 'ř' * 100);
    await tester.pump();
    expect((canSend(), find.text(cs.askLength(200, 200)).evaluate().length), (true, 1));
    await tester.enterText(find.byType(TextField), '${'ř' * 100}.');
    await tester.pump();
    expect((canSend(), find.text(cs.askLength(201, 200)).evaluate().length), (false, 1));

    await tester.enterText(find.byType(TextField), 'Kde je lékař?');
    await tester.choose(cs.topic2);
    expect(find.text('Kde je lékař?'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '');
    await tester.choose(cs.topic3);
    await tester.choose(cs.topic4);
    expect(find.text(cs.topic4Text), findsOneWidget);
    await tester.choose(cs.topic4);
    expect(find.text(cs.topic4Text), findsNothing);
  });

  testWidgets('a half-written question survives a look at another page', (tester) async {
    final model = await tester.start();
    model.value = UiState(link: Connected(unit()), alert: const NoAlert());
    await tester.pump();
    await tester.open(cs.tabAsk);
    await tester.enterText(find.byType(TextField), 'Kde je lékař?');
    await tester.open(cs.alertTitle);
    expect(tester.testTextInput.isVisible, isFalse); // the keyboard is gone
    await tester.open(cs.tabAsk);
    expect(find.text('Kde je lékař?'), findsOneWidget);
  });

  testWidgets('a relay sends no questions', (tester) async {
    final model = await tester.start();
    model.value = UiState(link: Connected(unit(router: true)), alert: const NoAlert());
    await tester.pump();
    await tester.open(cs.tabAsk);
    expect(find.text(cs.askRelay), findsOneWidget);
    expect(find.text(cs.askSend), findsNothing);
  });

  testWidgets('an alert is not missed on the other pages', (tester) async {
    final model = await tester.start();
    final strip = find.text('${cs.alertDanger}: ${alert().text}');
    Future<void> shows(UnitAlert alert, Matcher matcher) async {
      model.value = UiState(link: Connected(unit()), alert: AlertShown(alert));
      await tester.pump();
      for (final page in [cs.tabAsk, cs.tabUnit, cs.tabSettings]) {
        await tester.open(page);
        expect(strip, matcher, reason: page);
      }
    }

    await shows(alert(expired: true), findsNothing);
    await shows(alert(confirmed: true), findsNothing);
    await shows(alert(), findsOneWidget);
    await tester.tap(strip);
    await tester.pump();
    expect(find.text(alert().text), findsOneWidget);
    expect(find.text(cs.alertConfirm), findsOneWidget);
    expect(strip, findsNothing);
  });

  testWidgets('back leads to the first page before it leads away', (tester) async {
    final model = await tester.start();
    model.value = UiState(link: Connected(unit()), alert: const NoAlert());
    await tester.pump();
    await tester.open(cs.tabSettings);
    await tester.binding.handlePopRoute();
    await tester.pump();
    expect(find.text(cs.alertNone), findsOneWidget);
    await tester.binding.handlePopRoute();
    await tester.pump();
    expect(find.text(cs.connectSearch), findsOneWidget);
  });

  testWidgets('a phone in another language gets English, a Slovak one Slovak', (tester) async {
    await tester.start();
    for (final (locale, title) in const [(Locale('de'), 'Your unit'), (Locale('sk', 'SK'), 'Vaša jednotka')]) {
      tester.platformDispatcher.localesTestValue = [locale];
      await tester.pumpAndSettle();
      expect(find.text(title), findsOneWidget);
    }
  });

  testWidgets('the person chooses the language of the app, and the phone keeps it', (tester) async {
    String? kept;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('cz.holdline.app/phone'), (call) async {
      if (call.method == 'setLanguage') kept = call.arguments as String?;
      return switch (call.method) {
        'language' => kept,
        'version' => '1.2.3',
        _ => null,
      };
    });
    final language = AppLanguage();
    await language.load();
    final model = await tester.start(language: language);
    tester.platformDispatcher.localesTestValue = const [Locale('de')];
    await tester.pumpAndSettle();
    // From the first page, for somebody who does not understand it. Each language has its own name.
    await tester.choose('English');
    expect(find.text('1.2.3'), findsOneWidget);
    await tester.choose('Slovenčina');
    await tester.pump();
    expect((kept, find.text('Jazyk aplikácie').evaluate().length), ('sk', 1));
    await tester.open('Výstraha');
    expect(find.text('Vaša jednotka'), findsOneWidget);

    // The unit has its own language, and the app does not touch it.
    model.value = UiState(
      link: Connected(unit(language: 'pl')),
      alert: const NoAlert(),
    );
    await tester.pump();
    await tester.open('Jednotka');
    expect(tester.widget<SegmentedButton<String>>(find.byType(SegmentedButton<String>)).selected, {'pl'});

    // The next start, and a change in the phone's settings while the app is in the background.
    final again = AppLanguage();
    await again.load();
    expect(again.value, 'sk');
    kept = 'pl';
    tester.leave();
    tester.comeBack();
    await tester.pumpAndSettle();
    expect(find.text('Język urządzenia'), findsOneWidget);
    await tester.open('Ustawienia');
    await tester.choose('Taki jak w telefonie');
    await tester.pump();
    expect((kept, find.text('App language').evaluate().length), (null, 1));
  });
}
