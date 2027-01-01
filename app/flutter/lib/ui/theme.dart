// SPDX-License-Identifier: GPL-3.0-only
import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';

// The colours of holdline.cz (site/styles.css).
const _light = ColorScheme(
  brightness: Brightness.light,
  surface: Color(0xFFF3F1EA),
  onSurface: Color(0xFF16171A),
  onSurfaceVariant: Color(0xFF5D6068),
  surfaceContainerLow: Color(0xFFFBFAF5),
  surfaceContainer: Color(0xFFFBFAF5),
  surfaceContainerHigh: Color(0xFFECEBE3),
  surfaceContainerHighest: Color(0xFFECEBE3),
  outline: Color(0xFF8B8C88),
  outlineVariant: Color(0xFFD9D5C8),
  primary: Color(0xFF0D7A5C),
  onPrimary: Color(0xFFFFFFFF),
  primaryContainer: Color(0xFFD8EFE5),
  onPrimaryContainer: Color(0xFF0A3D2F),
  secondary: Color(0xFF0D7A5C),
  onSecondary: Color(0xFFFFFFFF),
  secondaryContainer: Color(0xFFD8EFE5),
  onSecondaryContainer: Color(0xFF0A3D2F),
  error: Color(0xFFB3261E),
  onError: Color(0xFFFFFFFF),
  errorContainer: Color(0xFFF9DEDB),
  onErrorContainer: Color(0xFF6B1410),
);
const _dark = ColorScheme(
  brightness: Brightness.dark,
  surface: Color(0xFF0E1012),
  onSurface: Color(0xFFE8E6DF),
  onSurfaceVariant: Color(0xFF9BA1A8),
  surfaceContainerLow: Color(0xFF16191C),
  surfaceContainer: Color(0xFF16191C),
  surfaceContainerHigh: Color(0xFF1D2125),
  surfaceContainerHighest: Color(0xFF1D2125),
  outline: Color(0xFF6A7178),
  outlineVariant: Color(0xFF2A3035),
  primary: Color(0xFF4FD1A5),
  onPrimary: Color(0xFF06261B),
  primaryContainer: Color(0xFF143A2E),
  onPrimaryContainer: Color(0xFFC4F0DF),
  secondary: Color(0xFF4FD1A5),
  onSecondary: Color(0xFF06261B),
  secondaryContainer: Color(0xFF143A2E),
  onSecondaryContainer: Color(0xFFC4F0DF),
  error: Color(0xFFFF8A80),
  onError: Color(0xFF3D1715),
  errorContainer: Color(0xFF3D1715),
  onErrorContainer: Color(0xFFFFD3CF),
);

/// Alert levels; Material has no roles for them.
class AlertColors extends ThemeExtension<AlertColors> {
  const AlertColors({required this.danger, required this.onDanger, required this.warning, required this.onWarning});

  final Color danger;
  final Color onDanger;
  final Color warning;
  final Color onWarning;

  static const light = AlertColors(
    danger: Color(0xFFB3261E),
    onDanger: Color(0xFFFFFFFF),
    warning: Color(0xFFFBECD2),
    onWarning: Color(0xFF6B3A00),
  );
  static const dark = AlertColors(
    danger: Color(0xFFC93A31),
    onDanger: Color(0xFFFFFFFF),
    warning: Color(0xFF3A2A10),
    onWarning: Color(0xFFFFD9A0),
  );

  @override
  AlertColors copyWith() => this;

  @override
  AlertColors lerp(AlertColors? other, double t) => other == null || t < 0.5 ? this : other;
}

ThemeData holdlineTheme(Brightness brightness) {
  final colors = brightness == Brightness.dark ? _dark : _light;
  return ThemeData(
    colorScheme: colors,
    extensions: [brightness == Brightness.dark ? AlertColors.dark : AlertColors.light],
    textTheme: defaultTargetPlatform == TargetPlatform.iOS ? _iphone : _android,
    navigationBarTheme: _menu(colors),
  );
}

/// Flat, and low enough for a small phone. The chosen page has a filled icon, bold letters and the colour of Holdline.
NavigationBarThemeData _menu(ColorScheme colors) {
  Color color(Set<WidgetState> states) => states.contains(WidgetState.selected) ? colors.primary : colors.onSurfaceVariant;
  return NavigationBarThemeData(
    height: 64,
    backgroundColor: colors.surfaceContainerLow,
    indicatorColor: const Color(0x00000000),
    iconTheme: WidgetStateProperty.resolveWith((states) => IconThemeData(size: 26, color: color(states))),
    labelPadding: EdgeInsets.zero,
    labelTextStyle: WidgetStateProperty.resolveWith(
      (states) => TextStyle(
        fontSize: 12,
        fontWeight: states.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500,
        letterSpacing: 0,
        color: color(states),
      ),
    ),
  );
}

const _android = TextTheme(
  headlineLarge: TextStyle(fontWeight: FontWeight.w600, letterSpacing: -0.64),
  headlineSmall: TextStyle(fontWeight: FontWeight.w600, letterSpacing: -0.24),
  titleLarge: TextStyle(fontWeight: FontWeight.w600, letterSpacing: -0.22),
);

/// San Francisco spaces its letters itself.
const _iphone = TextTheme(
  headlineLarge: TextStyle(fontWeight: FontWeight.w600, letterSpacing: 0),
  headlineSmall: TextStyle(fontWeight: FontWeight.w600, letterSpacing: 0),
  titleLarge: TextStyle(fontWeight: FontWeight.w600, letterSpacing: 0),
  titleMedium: TextStyle(fontWeight: FontWeight.w600, letterSpacing: 0),
  bodyLarge: TextStyle(letterSpacing: 0),
  bodyMedium: TextStyle(letterSpacing: 0),
  bodySmall: TextStyle(letterSpacing: 0),
  labelLarge: TextStyle(letterSpacing: 0),
);
