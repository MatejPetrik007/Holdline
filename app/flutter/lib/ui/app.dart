// SPDX-License-Identifier: GPL-3.0-only
import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../language.dart';
import '../model.dart';
import '../strings.g.dart';
import 'common.dart';
import 'home.dart';
import 'theme.dart';

class HoldlineApp extends StatefulWidget {
  const HoldlineApp(this.model, this.language, {super.key});
  final HoldlineModel model;
  final AppLanguage language;

  @override
  State<HoldlineApp> createState() => _HoldlineAppState();
}

class _HoldlineAppState extends State<HoldlineApp> {
  late final AppLifecycleListener _lifecycle;

  @override
  void initState() {
    super.initState();
    _lifecycle = AppLifecycleListener(onHide: () => widget.model.hidden = true, onShow: _comeBack);
  }

  void _comeBack() {
    widget.model.hidden = false;
    unawaited(widget.language.load()); // the person may have been in the phone's settings
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ValueListenableBuilder(
    valueListenable: widget.language,
    builder: (context, language, _) => MaterialApp(
      title: 'Holdline',
      debugShowCheckedModeBanner: false,
      theme: holdlineTheme(Brightness.light),
      darkTheme: holdlineTheme(Brightness.dark),
      locale: language == null ? null : Locale(language),
      supportedLocales: [for (final language in Strings.languages) Locale(language)],
      localizationsDelegates: const [StringsDelegate(), ...GlobalMaterialLocalizations.delegates],
      home: ValueListenableBuilder(
        valueListenable: widget.model,
        builder: (context, state, _) => Home(widget.model, state, widget.language),
      ),
    ),
  );
}
