// SPDX-License-Identifier: GPL-3.0-only
import 'package:flutter/foundation.dart';

import 'phone.dart';
import 'strings.g.dart';

/// The language that the person has chosen for the app, or null: the same as the phone. The unit's language is another
/// matter. The phone keeps the choice, because Android (from 13) and iOS offer the same one in their own settings.
class AppLanguage extends ValueNotifier<String?> {
  AppLanguage() : super(null);

  Future<void> load() async {
    final code = await Phone.language();
    value = Strings.languages.contains(code) ? code : null;
  }

  Future<void> choose(String? code) {
    value = code;
    return Phone.setLanguage(code);
  }
}
