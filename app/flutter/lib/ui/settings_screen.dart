// SPDX-License-Identifier: GPL-3.0-only
import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../language.dart';
import '../phone.dart';
import 'common.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen(this.language, {super.key});
  final AppLanguage language;

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  static const _phone = '';
  final _version = Phone.version();

  @override
  Widget build(BuildContext context) {
    final t = context.strings;
    return Screen(
      children: [
        const Brand(),
        Section(
          title: t.appLanguage,
          children: [
            ValueListenableBuilder(
              valueListenable: widget.language,
              builder: (context, chosen, _) => RadioGroup<String>(
                groupValue: chosen ?? _phone,
                onChanged: (code) => unawaited(widget.language.choose(code == _phone ? null : code)),
                child: Column(
                  children: [
                    for (final MapEntry(key: code, value: name) in {_phone: t.appLanguagePhone, ...languageNames}.entries)
                      RadioListTile(value: code, title: Text(name), contentPadding: EdgeInsets.zero),
                  ],
                ),
              ),
            ),
            Quiet(t.appLanguageNote),
          ],
        ),
        Section(
          title: t.about,
          children: [FutureBuilder(future: _version, builder: (context, version) => Detail(t.aboutVersion, version.data ?? ''))],
        ),
      ],
    );
  }
}
