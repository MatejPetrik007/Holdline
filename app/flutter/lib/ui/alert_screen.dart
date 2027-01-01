// SPDX-License-Identifier: GPL-3.0-only
import 'package:holdline_core/holdline_core.dart';
import 'package:material_ui/material_ui.dart';

import '../model.dart';
import '../strings.g.dart';
import 'common.dart';
import 'theme.dart';

class AlertScreen extends StatelessWidget {
  const AlertScreen(this.model, this.state, this.link, {super.key});
  final HoldlineModel model;
  final UiState state;
  final Connected link;

  @override
  Widget build(BuildContext context) => Screen(
    children: [
      const Brand(),
      ...Banners.of(link),
      _AlertSection(state.alert, confirms: link.unit.reports, onConfirm: state.update.busy ? null : model.confirm),
    ],
  );
}

String alertLevel(Strings t, UnitAlert alert) => switch (alert.severity) {
  Severity.danger => t.alertDanger,
  Severity.warning => t.alertWarning,
  Severity.info => t.alertInfo,
};

/// The background, and what is written on it.
(Color, Color) alertColors(BuildContext context, UnitAlert alert) {
  final colors = context.colors;
  final levels = Theme.of(context).extension<AlertColors>()!;
  return switch (alert.severity) {
    _ when alert.expired => (colors.surfaceContainerHigh, colors.onSurface),
    Severity.danger => (levels.danger, levels.onDanger),
    Severity.warning => (levels.warning, levels.onWarning),
    Severity.info => (colors.primaryContainer, colors.onPrimaryContainer),
  };
}

class _AlertSection extends StatelessWidget {
  const _AlertSection(this.state, {required this.confirms, required this.onConfirm});
  final AlertState state;

  /// The unit's firmware knows confirmations.
  final bool confirms;
  final void Function(UnitAlert alert)? onConfirm;

  @override
  Widget build(BuildContext context) {
    final t = context.strings;
    final colors = context.colors;
    Widget calm(String text, Color color) => Block(
      color: colors.surfaceContainer,
      onColor: color,
      border: colors.outlineVariant,
      radius: 16,
      padding: const EdgeInsets.all(20),
      child: Text(text, style: context.texts.headlineSmall!.copyWith(color: color)),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 12,
      children: [
        switch (state) {
          AlertShown(:final alert) => Announced(alert.text, urgent: true, child: _AlertBlock(alert)),
          AlertLoading() => calm(t.alertTitle, colors.onSurfaceVariant),
          NoAlert() => calm(t.alertNone, colors.onSurface),
          AlertUnsupported() => NoteBanner(t.alertUnsupported),
        },
        if (state case AlertShown(:final alert) when confirms && !alert.expired)
          if (alert.confirmed)
            _Confirmed(alert.known ? t.alertKnown : t.alertConfirmed)
          else ...[
            FilledButton(
              onPressed: onConfirm == null ? null : () => onConfirm!(alert),
              style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
              child: Text(t.alertConfirm, textAlign: TextAlign.center),
            ),
            Quiet(t.alertConfirmNote),
          ],
        if (state is! AlertUnsupported) Quiet(t.alertNote),
      ],
    );
  }
}

class _Confirmed extends StatelessWidget {
  const _Confirmed(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Announced(
    text,
    child: Row(
      spacing: 8,
      children: [
        ExcludeSemantics(child: Icon(Icons.check_circle, color: context.colors.primary)),
        Expanded(child: Text(text, style: context.texts.bodyLarge)),
      ],
    ),
  );
}

class _AlertBlock extends StatelessWidget {
  const _AlertBlock(this.alert);
  final UnitAlert alert;

  @override
  Widget build(BuildContext context) {
    final t = context.strings;
    final (background, foreground) = alertColors(context, alert);
    TextStyle on(TextStyle? style) => style!.copyWith(color: foreground);
    final small = on(context.texts.bodyMedium);
    return Block(
      color: background,
      onColor: foreground,
      radius: 16,
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 12,
        children: [
          Semantics(header: true, child: Text(alertLevel(t, alert), style: on(context.texts.titleMedium))),
          if (alert.expired) Text(t.alertExpired(localTime(context, alert.expiresAt)), style: on(context.texts.titleMedium)),
          Text(alert.text, style: on(context.texts.headlineSmall)),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(t.alertIssued(localTime(context, alert.issuedAt)), style: small),
              if (!alert.expired) Text(t.alertUntil(localTime(context, alert.expiresAt)), style: small),
              if (alert.original) Text(t.alertOriginal(alert.language.toUpperCase()), style: small),
            ],
          ),
        ],
      ),
    );
  }
}
