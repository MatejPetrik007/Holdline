// SPDX-License-Identifier: GPL-3.0-only
import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/semantics.dart';
import 'package:material_ui/material_ui.dart';

import '../strings.g.dart';

class StringsDelegate extends LocalizationsDelegate<Strings> {
  const StringsDelegate();

  @override
  bool isSupported(Locale locale) => Strings.languages.contains(locale.languageCode);

  @override
  Future<Strings> load(Locale locale) => SynchronousFuture(Strings(locale.languageCode));

  @override
  bool shouldReload(StringsDelegate old) => false;
}

extension AppContext on BuildContext {
  Strings get strings => Localizations.of<Strings>(this, Strings)!;
  ColorScheme get colors => Theme.of(this).colorScheme;
  TextTheme get texts => Theme.of(this).textTheme;
}

/// The content of a screen: scrolls, ends clear of the system bars and does not grow too wide.
class Screen extends StatelessWidget {
  const Screen({super.key, required this.padding, required this.spacing, required this.children, this.controller});

  final EdgeInsets padding;
  final double spacing;
  final List<Widget> children;
  final ScrollController? controller;

  @override
  Widget build(BuildContext context) => SafeArea(
    bottom: false,
    child: Align(
      alignment: Alignment.topCenter,
      child: SingleChildScrollView(
        controller: controller,
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 560),
          child: Padding(
            padding: padding + EdgeInsets.only(bottom: MediaQuery.paddingOf(context).bottom),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: spacing, children: children),
          ),
        ),
      ),
    ),
  );
}

class Section extends StatelessWidget {
  const Section({super.key, required this.title, required this.children});

  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 12,
    children: [
      Semantics(header: true, child: Text(title, style: context.texts.titleLarge)),
      ...children,
    ],
  );
}

class Quiet extends StatelessWidget {
  const Quiet(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) => Text(text, style: context.texts.bodyMedium!.copyWith(color: context.colors.onSurfaceVariant));
}

/// A filled block with rounded corners.
class Block extends StatelessWidget {
  const Block({super.key, required this.color, required this.onColor, required this.child, this.radius = 12, this.padding, this.border});

  final Color color;
  final Color onColor;
  final Widget child;
  final double radius;
  final EdgeInsets? padding;
  final Color? border;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: color,
      borderRadius: BorderRadius.circular(radius),
      border: border == null ? null : Border.all(color: border!),
    ),
    child: Padding(
      padding: padding ?? const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      child: DefaultTextStyle.merge(
        style: TextStyle(color: onColor),
        child: child,
      ),
    ),
  );
}

/// Something about the app or the unit. Ink on paper turned round: it may not look like an alert.
class NoteBanner extends StatelessWidget {
  const NoteBanner(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) => Block(
    color: context.colors.onSurface,
    onColor: context.colors.surface,
    child: Text(text, style: context.texts.bodyMedium!.copyWith(color: context.colors.surface)),
  );
}

/// Has [text] read aloud when it appears or changes. Android does it for a live region; an iPhone has none.
class Announced extends StatefulWidget {
  const Announced(this.text, {super.key, this.urgent = false, required this.child});

  final String text;
  final bool urgent;
  final Widget child;

  @override
  State<Announced> createState() => _AnnouncedState();
}

class _AnnouncedState extends State<Announced> {
  @override
  void initState() {
    super.initState();
    _say();
  }

  @override
  void didUpdateWidget(Announced old) {
    super.didUpdateWidget(old);
    if (old.text != widget.text) _say();
  }

  void _say() {
    if (defaultTargetPlatform != TargetPlatform.iOS) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      unawaited(
        SemanticsService.sendAnnouncement(
          View.of(context),
          widget.text,
          Directionality.of(context),
          assertiveness: widget.urgent ? Assertiveness.assertive : Assertiveness.polite,
        ),
      );
    });
  }

  @override
  Widget build(BuildContext context) => Semantics(liveRegion: true, child: widget.child);
}
