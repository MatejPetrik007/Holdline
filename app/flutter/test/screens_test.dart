// SPDX-License-Identifier: GPL-3.0-only
import 'package:flutter_test/flutter_test.dart';
import 'package:holdline/bluetooth.dart';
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
    'danger': UiState(link: Connected(unit()), alert: AlertShown(alert()), update: const UpToDate()),
    'warning': UiState(
      link: Connected(unit()),
      alert: AlertShown(alert(severity: Severity.warning)),
      ask: const AskDone(),
      update: Available(release('1.3.0')),
    ),
    'info': UiState(
      link: Connected(unit(), demo: true),
      alert: AlertShown(alert(severity: Severity.info)),
      ask: AskFailed((t) => t.askWait(10)),
      update: UpdateFailed((t) => t.errorOffline),
    ),
    'expired': UiState(
      link: Connected(unit(testKeys: true, activated: false)),
      alert: AlertShown(alert(expired: true, original: true)),
      update: const Sending(37),
    ),
    'unsupported': UiState(link: Connected(unit()), alert: const AlertUnsupported(), update: const UpdateDone(Version(1, 3, 0))),
    'failed': UiState(link: Connected(unit()), alert: const NoAlert(), update: UpdateFailed((t) => t.errorSignature, release('1.3.0'))),
  };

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
      for (final MapEntry(key: name, value: state) in states.entries) {
        model.value = state;
        await tester.pump();
        await tester.pump(const Duration(seconds: 1));
        for (final guideline in [
          androidTapTargetGuideline,
          iOSTapTargetGuideline,
          labeledTapTargetGuideline,
          // While an update runs, the language is switched off, and what is switched off may be pale.
          if (!state.update.busy) textContrastGuideline,
        ]) {
          final result = await guideline.evaluate(tester);
          if (!result.passed) problems.add('$name: ${result.reason}');
        }
      }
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
      for (final MapEntry(key: name, value: state) in states.entries) {
        model.value = state;
        await tester.pump();
        await tester.pump(const Duration(seconds: 1));
        expect(tester.takeException(), isNull, reason: name);
      }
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
    expect(find.text(cs.askSend), findsNothing);
  });

  testWidgets('while an update runs, a screen reader hears what is switched off', (tester) async {
    final semantics = tester.ensureSemantics();
    final model = await tester.start();
    model.value = UiState(link: Connected(unit()), alert: const NoAlert(), update: const Sending(37));
    await tester.pump();
    for (final text in [cs.disconnect, 'Polski', cs.askSend]) {
      expect(tester.getSemantics(find.text(text)), isSemantics(hasEnabledState: true, isEnabled: false), reason: text);
    }
    semantics.dispose();
  });

  testWidgets('a question has at most 200 bytes, and own words are not replaced', (tester) async {
    final model = await tester.start();
    model.value = UiState(link: Connected(unit()), alert: const NoAlert());
    await tester.pump();
    bool canSend() => tester.widget<FilledButton>(find.widgetWithText(FilledButton, cs.askSend)).onPressed != null;
    expect(canSend(), isFalse);
    await tester.enterText(find.byType(TextField), 'ř' * 100);
    await tester.pump();
    expect((canSend(), find.text(cs.askLength(200, 200)).evaluate().length), (true, 1));
    await tester.enterText(find.byType(TextField), '${'ř' * 100}.');
    await tester.pump();
    expect((canSend(), find.text(cs.askLength(201, 200)).evaluate().length), (false, 1));

    await tester.enterText(find.byType(TextField), 'Kde je lékař?');
    await tester.choose(cs.topic1);
    expect(find.text('Kde je lékař?'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '');
    await tester.choose(cs.topic3);
    await tester.choose(cs.topic4);
    expect(find.text(cs.topic4Text), findsOneWidget);
    await tester.choose(cs.topic4);
    expect(find.text(cs.topic4Text), findsNothing);
  });

  testWidgets('a phone in another language gets English', (tester) async {
    await tester.start();
    tester.platformDispatcher.localesTestValue = const [Locale('de')];
    await tester.pumpAndSettle();
    expect(find.text('Your unit'), findsOneWidget);
  });
}
