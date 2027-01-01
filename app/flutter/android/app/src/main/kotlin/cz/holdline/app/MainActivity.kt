// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.app

import android.app.LocaleManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.LocaleList
import android.provider.Settings
import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    /** The other end of lib/phone.dart. */
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "cz.holdline.app/phone").setMethodCallHandler { call, result ->
            when (call.method) {
                "keepScreenOn" -> {
                    val flag = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                    if (call.arguments == true) window.addFlags(flag) else window.clearFlags(flag)
                    result.success(null)
                }
                "openSettings" -> {
                    startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null)))
                    result.success(null)
                }
                "language" -> result.success(language)
                "setLanguage" -> {
                    language = call.arguments as String?
                    result.success(null)
                }
                "version" -> result.success(packageManager.getPackageInfo(packageName, 0).versionName)
                else -> result.notImplemented()
            }
        }
    }

    /** The app's own language, or null. Android keeps it from version 13 on and has it in its settings too. */
    private var language: String?
        get() =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                getSystemService(LocaleManager::class.java).applicationLocales.get(0)?.language
            } else {
                getPreferences(MODE_PRIVATE).getString("language", null)
            }
        set(code) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                getSystemService(LocaleManager::class.java).applicationLocales = LocaleList.forLanguageTags(code.orEmpty())
            } else {
                getPreferences(MODE_PRIVATE).edit().putString("language", code).apply()
            }
        }
}
