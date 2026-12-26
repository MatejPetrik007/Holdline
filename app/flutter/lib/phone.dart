// SPDX-License-Identifier: GPL-3.0-only
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// The two things that the app needs from the phone itself: MainActivity.kt and AppDelegate.swift.
abstract final class Phone {
  static const _channel = MethodChannel('cz.holdline.app/phone');

  static Future<void> keepScreenOn(bool on) => _call('keepScreenOn', on);
  static Future<void> openSettings() => _call('openSettings');

  static Future<void> _call(String method, [Object? argument]) async {
    try {
      await _channel.invokeMethod<void>(method, argument);
    } on MissingPluginException {
      debugPrint('$method: not on a phone');
    }
  }
}
