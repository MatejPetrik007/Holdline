// SPDX-License-Identifier: GPL-3.0-only
import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../model.dart';
import '../strings.g.dart';
import 'common.dart';
import 'connect_screen.dart';
import 'theme.dart';
import 'unit_screen.dart';

class HoldlineApp extends StatelessWidget {
  const HoldlineApp(this.model, {super.key});
  final HoldlineModel model;

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Holdline',
    debugShowCheckedModeBanner: false,
    theme: holdlineTheme(Brightness.light),
    darkTheme: holdlineTheme(Brightness.dark),
    supportedLocales: [for (final language in Strings.languages) Locale(language)],
    localizationsDelegates: const [StringsDelegate(), ...GlobalMaterialLocalizations.delegates],
    home: ValueListenableBuilder(
      valueListenable: model,
      builder: (context, state, _) => PopScope(
        canPop: state.link is Idle,
        // Back would end a running update, so it does nothing then.
        onPopInvokedWithResult: (popped, _) {
          if (!popped && !state.update.busy) unawaited(model.disconnect());
        },
        child: AnnotatedRegion(
          value: _bars(Theme.of(context).brightness),
          child: Scaffold(
            body: switch (state.link) {
              final Connected link => UnitScreen(model, state, link),
              final link => ConnectScreen(model, link),
            },
          ),
        ),
      ),
    ),
  );

  /// The system bars lie over the app without a veil of their own.
  static SystemUiOverlayStyle _bars(Brightness brightness) =>
      (brightness == Brightness.dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark).copyWith(
        statusBarColor: const Color(0x00000000),
        systemNavigationBarColor: const Color(0x00000000),
        systemNavigationBarIconBrightness: brightness == Brightness.dark ? Brightness.light : Brightness.dark,
        systemNavigationBarContrastEnforced: false,
      );
}
