// SPDX-License-Identifier: GPL-3.0-only
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// What the app needs from the phone itself: MainActivity.kt and AppDelegate.swift.
abstract final class Phone {
  static const _channel = MethodChannel('cz.holdline.app/phone');

  static Future<void> keepScreenOn(bool on) => _call<void>('keepScreenOn', on);
  static Future<void> openSettings() => _call<void>('openSettings');

  /// The language that the person has chosen for this app alone, for example `cs`. Null when there is no such choice.
  static Future<String?> language() => _call<String>('language');
  static Future<void> setLanguage(String? code) => _call<void>('setLanguage', code);

  /// The version of the app.
  static Future<String?> version() => _call<String>('version');

  /// The app does without an answer, so none of this may stop it.
  static Future<T?> _call<T>(String method, [Object? argument]) async {
    try {
      return await _channel.invokeMethod<T>(method, argument);
    } on MissingPluginException {
      debugPrint('$method: not on a phone');
    } on PlatformException catch (e) {
      debugPrint('$method: $e');
    }
    return null;
  }
}
