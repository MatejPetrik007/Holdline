// SPDX-License-Identifier: GPL-3.0-only
import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../language.dart';
import '../model.dart';
import 'alert_screen.dart';
import 'ask_screen.dart';
import 'common.dart';
import 'connect_screen.dart';
import 'settings_screen.dart';
import 'unit_screen.dart';

/// The pages, in the order of the menu.
enum Place { alert, ask, unit, settings }

/// The menu at the bottom and the page that is chosen in it.
class Home extends StatefulWidget {
  const Home(this.model, this.state, this.language, {super.key});
  final HoldlineModel model;
  final UiState state;
  final AppLanguage language;

  @override
  State<Home> createState() => _HomeState();
}

class _HomeState extends State<Home> {
  Place _place = Place.alert;

  /// The end of an update that the person has seen on its own page.
  UpdateState? _seen;

  @override
  void didUpdateWidget(Home old) {
    super.didUpdateWidget(old);
    // The first page says why there is no unit any more, and finds it again.
    if (old.state.link is Connected && widget.state.link is! Connected) _place = Place.alert;
    _see();
  }

  void _see() {
    if (_place == Place.unit && !widget.state.update.busy) _seen = widget.state.update;
  }

  void _go(Place place) {
    FocusManager.instance.primaryFocus?.unfocus(); // the keyboard belongs to the page that is left
    setState(() => _place = place);
    _see();
  }

  void _find() {
    _go(Place.alert);
    if (widget.state.link is Idle) unawaited(widget.model.search());
  }

  @override
  Widget build(BuildContext context) {
    final t = context.strings;
    final model = widget.model, state = widget.state, link = state.link;
    return PopScope(
      canPop: _place == Place.alert && link is Idle,
      // Back leads to the first page, and from there away from the unit. That would end a running update, so not then.
      onPopInvokedWithResult: (popped, _) {
        if (popped) return;
        if (_place != Place.alert) {
          _go(Place.alert);
        } else if (!state.update.busy) {
          unawaited(model.disconnect());
        }
      },
      child: AnnotatedRegion(
        value: _bars(Theme.of(context).brightness),
        child: Scaffold(
          // All pages stay there, with a half-written question and the place on the page.
          body: IndexedStack(
            index: _place.index,
            sizing: StackFit.expand,
            children: [
              if (link is Connected) AlertScreen(model, state, link) else ConnectScreen(model, link, onLanguage: () => _go(Place.settings)),
              if (link is Connected) AskScreen(model, state, link) else _NoUnit(t.askTitle, first: const Emergency(), onFind: _find),
              if (link is Connected) UnitScreen(model, state, link) else _NoUnit(t.tabUnit, onFind: _find),
              SettingsScreen(widget.language),
            ],
          ),
          bottomNavigationBar: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ?_strip(context),
              Container(
                decoration: BoxDecoration(
                  border: Border(top: BorderSide(color: context.colors.outlineVariant)),
                ),
                child: NavigationBar(
                  selectedIndex: _place.index,
                  onDestinationSelected: (index) => _go(Place.values[index]),
                  destinations: [
                    NavigationDestination(
                      icon: const Icon(Icons.notifications_none),
                      selectedIcon: const Icon(Icons.notifications),
                      label: t.alertTitle,
                    ),
                    NavigationDestination(
                      icon: const Icon(Icons.chat_bubble_outline),
                      selectedIcon: const Icon(Icons.chat_bubble),
                      label: t.tabAsk,
                    ),
                    NavigationDestination(
                      icon: const Icon(Icons.router_outlined),
                      selectedIcon: const Icon(Icons.router),
                      label: t.tabUnit,
                    ),
                    NavigationDestination(
                      icon: const Icon(Icons.settings_outlined),
                      selectedIcon: const Icon(Icons.settings),
                      label: t.tabSettings,
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// What must not be missed on the other pages: an alert that nobody has confirmed, and then an update.
  Widget? _strip(BuildContext context) {
    final t = context.strings;
    final colors = context.colors;
    final UiState(:alert, :update) = widget.state;
    if (alert case AlertShown(:final alert) when _place != Place.alert && !alert.expired && !alert.confirmed) {
      final (color, onColor) = alertColors(context, alert);
      return _Strip('${alertLevel(t, alert)}: ${alert.text}', color: color, onColor: onColor, urgent: true, onTap: () => _go(Place.alert));
    }
    if (_place == Place.unit || !update.urgent || update == _seen) return null;
    return _Strip(updateNews(t, update), color: colors.onSurface, onColor: colors.surface, onTap: () => _go(Place.unit));
  }

  /// The system bars lie over the app without a veil of their own.
  static SystemUiOverlayStyle _bars(Brightness brightness) =>
      (brightness == Brightness.dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark).copyWith(
        statusBarColor: const Color(0x00000000),
        systemNavigationBarColor: const Color(0x00000000),
        systemNavigationBarIconBrightness: brightness == Brightness.dark ? Brightness.light : Brightness.dark,
        systemNavigationBarContrastEnforced: false,
      );
}

/// One line above the menu that leads to another page.
class _Strip extends StatelessWidget {
  const _Strip(this.text, {required this.color, required this.onColor, this.urgent = false, required this.onTap});

  final String text;
  final Color color;
  final Color onColor;

  /// Has it read aloud when it appears. On an iPhone the alert's own page does that, also while it is hidden.
  final bool urgent;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    liveRegion: urgent,
    child: Material(
      color: color,
      child: InkWell(
        onTap: onTap,
        child: SafeArea(
          top: false,
          bottom: false,
          child: Container(
            constraints: const BoxConstraints(minHeight: 48),
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
            child: Row(
              spacing: 12,
              children: [
                Expanded(
                  child: Text(
                    text,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: context.texts.bodyMedium!.copyWith(color: onColor, fontWeight: FontWeight.w600),
                  ),
                ),
                ExcludeSemantics(child: Icon(Icons.chevron_right, color: onColor)),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

/// A page that needs a unit, while there is none.
class _NoUnit extends StatelessWidget {
  const _NoUnit(this.title, {this.first, required this.onFind});

  final String title;
  final Widget? first;
  final VoidCallback onFind;

  @override
  Widget build(BuildContext context) => Screen(
    children: [
      const Brand(),
      Section(
        title: title,
        children: [
          ?first,
          Text(context.strings.noUnit, style: context.texts.bodyLarge),
          FilledButton(
            onPressed: onFind,
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            child: Text(context.strings.connectSearch, textAlign: TextAlign.center),
          ),
        ],
      ),
    ],
  );
}
