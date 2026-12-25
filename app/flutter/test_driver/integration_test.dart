// SPDX-License-Identifier: GPL-3.0-only
import 'dart:io';

import 'package:integration_test/integration_test_driver_extended.dart';

/// Runs on the computer beside integration_test/app_test.dart and saves its pictures.
Future<void> main() => integrationDriver(
  onScreenshot: (name, bytes, [_]) async {
    final file = File('build/pictures/$name.png');
    await file.create(recursive: true);
    await file.writeAsBytes(bytes);
    return true;
  },
);
