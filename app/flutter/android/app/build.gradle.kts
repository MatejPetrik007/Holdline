// SPDX-License-Identifier: GPL-3.0-only
plugins {
    id("com.android.application")
    // After the Android and Kotlin plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

android {
    namespace = "cz.holdline.app.flutter"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        // Not the id of the native app (app/android), so that both can be on one phone.
        applicationId = "cz.holdline.app.flutter"
        minSdk = 26
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    // The release build has no signing key here: it has to be signed before it can be installed.

    androidResources {
        localeFilters += listOf("en", "cs", "pl")
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
