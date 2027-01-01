// SPDX-License-Identifier: GPL-3.0-only
import Flutter
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)

    // The other end of lib/phone.dart.
    let channel = FlutterMethodChannel(name: "cz.holdline.app/phone", binaryMessenger: engineBridge.applicationRegistrar.messenger())
    channel.setMethodCallHandler { call, result in
      switch call.method {
      case "keepScreenOn":
        UIApplication.shared.isIdleTimerDisabled = call.arguments as? Bool ?? false
        result(nil)
      case "openSettings":
        if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
        result(nil)
      // iOS keeps the app's own language under this name, and its settings change the same value.
      case "language":
        let own = UserDefaults.standard.persistentDomain(forName: Bundle.main.bundleIdentifier ?? "")?["AppleLanguages"] as? [String]
        result(own?.first.map { String($0.prefix(2)) })
      case "setLanguage":
        if let code = call.arguments as? String {
          UserDefaults.standard.set([code], forKey: "AppleLanguages")
        } else {
          UserDefaults.standard.removeObject(forKey: "AppleLanguages")
        }
        result(nil)
      case "version":
        result(Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String)
      default:
        result(FlutterMethodNotImplemented)
      }
    }
  }
}
