// SPDX-License-Identifier: GPL-3.0-only
import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/semantics.dart';
import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';

import '../model.dart';
import '../strings.g.dart';

/// Everybody finds his own language, whatever the app speaks now.
const languageNames = {'cs': 'Čeština', 'sk': 'Slovenčina', 'pl': 'Polski', 'en': 'English'};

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

String localTime(BuildContext context, DateTime time, {bool year = true}) {
  final locale = Localizations.localeOf(context).toString();
  final date = year ? DateFormat.yMMMd(locale) : DateFormat.MMMd(locale);
  return (MediaQuery.alwaysUse24HourFormatOf(context) ? date.add_Hm() : date.add_jm()).format(time.toLocal());
}

/// The content of a page: scrolls, ends clear of the system bars and does not grow too wide.
class Screen extends StatelessWidget {
  const Screen({super.key, this.spacing = 28, required this.children, this.controller});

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
            padding: EdgeInsets.fromLTRB(20, 8, 20, 40 + MediaQuery.paddingOf(context).bottom),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: spacing, children: children),
          ),
        ),
      ),
    ),
  );
}

/// The top of every page, as high with an [action] as without one.
class Brand extends StatelessWidget {
  const Brand({super.key, this.action});
  final Widget? action;

  @override
  Widget build(BuildContext context) => Wrap(
    alignment: WrapAlignment.spaceBetween,
    crossAxisAlignment: WrapCrossAlignment.center,
    children: [
      ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 48),
        child: Align(
          widthFactor: 1,
          heightFactor: 1,
          child: Text('Holdline', style: context.texts.titleMedium!.copyWith(color: context.colors.primary)),
        ),
      ),
      ?action,
    ],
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

/// A name and its value in one line.
class Detail extends StatelessWidget {
  const Detail(this.label, this.value, {super.key});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.baseline,
      textBaseline: TextBaseline.alphabetic,
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      spacing: 16,
      children: [
        Flexible(
          child: Text(label, style: context.texts.bodyLarge!.copyWith(color: context.colors.onSurfaceVariant)),
        ),
        Flexible(
          child: Text(value, style: context.texts.bodyLarge, textAlign: TextAlign.end),
        ),
      ],
    ),
  );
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

/// What has to be known about this unit on each of its pages.
class Banners extends StatelessWidget {
  const Banners(this.link, {super.key});
  final Connected link;

  /// Most units need none of them.
  static List<Widget> of(Connected link) => link.demo || link.unit.testKeys || !link.unit.activated ? [Banners(link)] : const [];

  @override
  Widget build(BuildContext context) {
    final t = context.strings;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        if (link.demo) NoteBanner(t.bannerDemo) else if (link.unit.testKeys) NoteBanner(t.bannerTest),
        if (!link.unit.activated) NoteBanner(t.bannerNotActivated),
      ],
    );
  }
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
