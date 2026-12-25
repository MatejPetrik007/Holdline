// SPDX-License-Identifier: GPL-3.0-only
import 'package:material_ui/material_ui.dart';

import '../bluetooth.dart';
import '../model.dart';
import '../phone.dart';
import 'common.dart';

class ConnectScreen extends StatelessWidget {
  const ConnectScreen(this.model, this.link, {super.key});
  final HoldlineModel model;
  final Link link;

  @override
  Widget build(BuildContext context) {
    final t = context.strings;
    return Screen(
      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
      spacing: 20,
      children: [
        Text('Holdline', style: context.texts.titleMedium!.copyWith(color: context.colors.primary)),
        Semantics(header: true, child: Text(t.connectTitle, style: context.texts.headlineLarge)),
        ...switch (link) {
          Connecting(:final name) => _waiting(context, t.connectConnecting(name), t.connectPin),
          Searching(found: []) => _waiting(context, t.connectSearching, t.connectNone),
          Searching(:final found) => [
            Column(children: [for (final unit in found) _UnitRow(unit, onTap: () => model.connect(unit))]),
            _hint(context, t.connectPin),
            _cancel(context),
          ],
          Idle(:final problem, :final settings) => [
            _hint(context, t.connectIntro),
            if (problem != null) _problem(context, problem(t), settings),
            FilledButton(
              onPressed: model.search,
              style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(56), textStyle: context.texts.titleMedium),
              child: Text(t.connectSearch, textAlign: TextAlign.center),
            ),
            TextButton(
              onPressed: model.connectDemo,
              child: Text(t.connectDemo, textAlign: TextAlign.center),
            ),
          ],
          Connected() => const <Widget>[],
        },
      ],
    );
  }

  static Widget _hint(BuildContext context, String text) =>
      Text(text, style: context.texts.bodyLarge!.copyWith(color: context.colors.onSurfaceVariant));

  Widget _cancel(BuildContext context) => Align(
    alignment: AlignmentDirectional.centerStart,
    child: OutlinedButton(onPressed: model.disconnect, child: Text(context.strings.cancel)),
  );

  List<Widget> _waiting(BuildContext context, String what, String hint) => [
    Announced(
      what,
      child: Row(
        spacing: 16,
        children: [
          const ExcludeSemantics(child: SizedBox.square(dimension: 28, child: CircularProgressIndicator(strokeWidth: 3))),
          Expanded(child: Text(what, style: context.texts.titleMedium)),
        ],
      ),
    ),
    _hint(context, hint),
    _cancel(context),
  ];

  static Widget _problem(BuildContext context, String text, bool settings) {
    final colors = context.colors;
    return Block(
      color: colors.errorContainer,
      onColor: colors.onErrorContainer,
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 8,
        children: [
          Announced(
            text,
            urgent: true,
            child: Text(text, style: context.texts.bodyLarge!.copyWith(color: colors.onErrorContainer)),
          ),
          if (settings)
            OutlinedButton(
              onPressed: Phone.openSettings,
              style: OutlinedButton.styleFrom(
                foregroundColor: colors.onErrorContainer,
                side: BorderSide(color: colors.onErrorContainer),
              ),
              child: Text(context.strings.openSettings),
            ),
        ],
      ),
    );
  }
}

class _UnitRow extends StatelessWidget {
  const _UnitRow(this.unit, {required this.onTap});
  final FoundUnit unit;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    child: InkWell(
      onTap: onTap,
      child: Container(
        constraints: const BoxConstraints(minHeight: 64),
        padding: const EdgeInsets.symmetric(vertical: 12),
        decoration: BoxDecoration(
          border: Border(bottom: BorderSide(color: context.colors.outlineVariant)),
        ),
        child: Row(
          children: [
            Expanded(child: Text(unit.name, style: context.texts.titleLarge)),
            CustomPaint(
              size: const Size(26, 20),
              painter: _Signal(
                switch (unit.rssi) {
                  > -60 => 4,
                  > -72 => 3,
                  > -84 => 2,
                  _ => 1,
                },
                context.colors.primary,
                context.colors.outlineVariant,
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

class _Signal extends CustomPainter {
  const _Signal(this.bars, this.on, this.off);
  final int bars;
  final Color on;
  final Color off;

  @override
  void paint(Canvas canvas, Size size) {
    final width = size.width / 5.5;
    for (var i = 0; i < 4; i++) {
      final height = size.height * (i + 1) / 4;
      canvas.drawRRect(
        RRect.fromRectAndRadius(Rect.fromLTWH(i * width * 1.5, size.height - height, width, height), Radius.circular(width / 3)),
        Paint()..color = i < bars ? on : off,
      );
    }
  }

  @override
  bool shouldRepaint(_Signal old) => (bars, on, off) != (old.bars, old.on, old.off);
}
