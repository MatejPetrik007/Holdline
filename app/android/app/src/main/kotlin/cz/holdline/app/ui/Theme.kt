// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.app.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em

// The colours of holdline.cz (site/styles.css).
private val Light = lightColorScheme(
    background = Color(0xFFF3F1EA), surface = Color(0xFFF3F1EA), surfaceContainer = Color(0xFFFBFAF5), surfaceContainerHigh = Color(0xFFECEBE3),
    surfaceContainerHighest = Color(0xFFECEBE3), surfaceVariant = Color(0xFFECEBE3),
    onBackground = Color(0xFF16171A), onSurface = Color(0xFF16171A), onSurfaceVariant = Color(0xFF5D6068),
    outline = Color(0xFF8B8C88), outlineVariant = Color(0xFFD9D5C8),
    primary = Color(0xFF0D7A5C), onPrimary = Color.White, primaryContainer = Color(0xFFD8EFE5), onPrimaryContainer = Color(0xFF0A3D2F),
    secondaryContainer = Color(0xFFD8EFE5), onSecondaryContainer = Color(0xFF0A3D2F),
    error = Color(0xFFB3261E), onError = Color.White, errorContainer = Color(0xFFF9DEDB), onErrorContainer = Color(0xFF6B1410),
)
private val Dark = darkColorScheme(
    background = Color(0xFF0E1012), surface = Color(0xFF0E1012), surfaceContainer = Color(0xFF16191C), surfaceContainerHigh = Color(0xFF1D2125),
    surfaceContainerHighest = Color(0xFF1D2125), surfaceVariant = Color(0xFF1D2125),
    onBackground = Color(0xFFE8E6DF), onSurface = Color(0xFFE8E6DF), onSurfaceVariant = Color(0xFF9BA1A8),
    outline = Color(0xFF6A7178), outlineVariant = Color(0xFF2A3035),
    primary = Color(0xFF4FD1A5), onPrimary = Color(0xFF06261B), primaryContainer = Color(0xFF143A2E), onPrimaryContainer = Color(0xFFC4F0DF),
    secondaryContainer = Color(0xFF143A2E), onSecondaryContainer = Color(0xFFC4F0DF),
    error = Color(0xFFFF8A80), onError = Color(0xFF3D1715), errorContainer = Color(0xFF3D1715), onErrorContainer = Color(0xFFFFD3CF),
)

/** Alert levels; Material has no roles for them. */
@Immutable
data class AlertColors(val danger: Color, val onDanger: Color, val warning: Color, val onWarning: Color)

val LocalAlertColors = staticCompositionLocalOf { AlertColors(Color(0xFFB3261E), Color.White, Color(0xFFFBECD2), Color(0xFF6B3A00)) }

private val Type = Typography().run {
    copy(
        headlineLarge = headlineLarge.copy(fontWeight = FontWeight.SemiBold, letterSpacing = (-0.02).em),
        headlineSmall = headlineSmall.copy(fontWeight = FontWeight.SemiBold, letterSpacing = (-0.01).em),
        titleLarge = titleLarge.copy(fontWeight = FontWeight.SemiBold, letterSpacing = (-0.01).em),
    )
}

@Composable
fun HoldlineTheme(content: @Composable () -> Unit) {
    val dark = isSystemInDarkTheme()
    val alerts = if (dark) AlertColors(Color(0xFFC93A31), Color.White, Color(0xFF3A2A10), Color(0xFFFFD9A0)) else AlertColors(Color(0xFFB3261E), Color.White, Color(0xFFFBECD2), Color(0xFF6B3A00))
    CompositionLocalProvider(LocalAlertColors provides alerts) {
        MaterialTheme(colorScheme = if (dark) Dark else Light, typography = Type, content = content)
    }
}
