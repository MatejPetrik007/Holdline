// SPDX-License-Identifier: GPL-3.0-only
import 'package:flutter/services.dart' show rootBundle;
import 'package:holdline_core/holdline_core.dart' show PublisherKeys;
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';

import 'bluetooth.dart';
import 'language.dart';
import 'model.dart';
import 'release_store.dart';
import 'ui/app.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final store = ReleaseStore(
    folder: getApplicationSupportDirectory,
    keys: () async => PublisherKeys.parse(await rootBundle.loadString('assets/pubkey.json')),
  );
  final language = AppLanguage();
  await language.load(); // before the first picture, so that it does not change its language
  runApp(HoldlineApp(HoldlineModel(PhoneBluetooth(), store), language));
}
