// SPDX-License-Identifier: GPL-3.0-only
import 'package:flutter/services.dart' show rootBundle;
import 'package:holdline_core/holdline_core.dart' show PublisherKeys;
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';

import 'bluetooth.dart';
import 'model.dart';
import 'release_store.dart';
import 'ui/app.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final store = ReleaseStore(
    folder: getApplicationSupportDirectory,
    keys: () async => PublisherKeys.parse(await rootBundle.loadString('assets/pubkey.json')),
  );
  runApp(HoldlineApp(HoldlineModel(PhoneBluetooth(), store)));
}
