// SPDX-License-Identifier: GPL-3.0-only
import 'dart:async';

import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';

import '../model.dart';
import '../phone.dart';
import '../strings.g.dart';
import 'common.dart';

class UnitScreen extends StatefulWidget {
  const UnitScreen(this.model, this.state, this.link, {super.key});
  final HoldlineModel model;
  final UiState state;
  final Connected link;

  @override
  State<UnitScreen> createState() => _UnitScreenState();
}

class _UnitScreenState extends State<UnitScreen> {
  final _scroll = ScrollController();

  @override
  void didUpdateWidget(UnitScreen old) {
    super.didUpdateWidget(old);
    // To the top when an update starts and when it ends. Only after the new layout: a page that has just become shorter
    // stops a movement that has begun before.
    final before = old.state.update, now = widget.state.update;
    if (now.urgent && (!before.urgent || before.busy != now.busy)) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) unawaited(_scroll.animateTo(0, duration: const Duration(milliseconds: 300), curve: Curves.easeOut));
      });
    }
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = context.strings;
    final model = widget.model, state = widget.state, unit = widget.link.unit;
    final busy = state.update.busy;
    return Screen(
      controller: _scroll,
      children: [
        Brand(
          action: TextButton(onPressed: busy ? null : model.disconnect, child: Text(t.disconnect)),
        ),
        ...Banners.of(widget.link),
        _UpdateSection(model, state.update),
        if (state.report case final report?) _ReportSection(report),
        Section(
          title: t.languageTitle,
          children: [
            _Languages(chosen: unit.language, onChosen: busy ? null : model.setLanguage),
            Quiet('${t.languageNote} ${t.languageHint}'),
          ],
        ),
        Section(
          title: t.detailsTitle,
          children: [
            Detail(t.detailsVersion, '${unit.version}'),
            Detail(t.detailsId, unit.unitId.toRadixString(16).padLeft(8, '0')),
            Detail(t.detailsBoard, unit.board),
          ],
        ),
      ],
    );
  }
}

class _Languages extends StatelessWidget {
  const _Languages({required this.chosen, required this.onChosen});
  final String chosen;
  final void Function(String code)? onChosen;

  /// What the unit's firmware speaks.
  static const _known = ['cs', 'pl', 'en'];

  @override
  Widget build(BuildContext context) {
    // Large letters do not fit beside each other.
    final large = MediaQuery.textScalerOf(context).scale(14) > 20;
    return Align(
      alignment: AlignmentDirectional.centerStart,
      child: SegmentedButton<String>(
        // A built one does not take a new direction: the person may change the size of letters while the app is open.
        key: ValueKey(large),
        direction: large ? Axis.vertical : Axis.horizontal,
        expandedInsets: large ? null : EdgeInsets.zero,
        style: large
            ? SegmentedButton.styleFrom(
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              )
            : null,
        segments: [for (final code in _known) ButtonSegment(value: code, label: Text(languageNames[code]!))],
        emptySelectionAllowed: true,
        selected: {chosen},
        onSelectionChanged: onChosen == null ? null : (codes) => codes.isEmpty ? null : onChosen!(codes.single),
      ),
    );
  }
}

// ---- reports to the crisis centre
class _ReportSection extends StatelessWidget {
  const _ReportSection(this.report);
  final ReportState report;

  @override
  Widget build(BuildContext context) {
    final t = context.strings;
    final ReportState(:last, :next) = report;
    final news = [
      if (last == null)
        t.reportNone
      else ...[
        t.reportLast(localTime(context, last, year: false)),
        report.received ? t.reportReceived : t.reportUnconfirmed,
      ],
      if (next != null) t.reportNext(localTime(context, next, year: false)),
    ];
    return Section(
      title: t.reportTitle,
      children: [
        Text(report.on ? news.join(' ') : t.reportOff, style: context.texts.bodyLarge),
        if (report.on) Quiet(t.reportNote),
      ],
    );
  }
}

// ---- update
/// What an update does, or how it has ended.
String updateNews(Strings t, UpdateState state) => switch (state) {
  Checking() => t.updateChecking,
  UpToDate() => t.updateNone,
  Available() => t.updateTitle,
  Downloading() => t.updateDownloading,
  Sending(:final percent) => t.updateSending(percent),
  Restarting() => t.updateRestarting,
  UpdateDone(:final version) => t.updateDone(version),
  UpdateFailed(:final problem) => problem(t),
};

class _UpdateSection extends StatelessWidget {
  const _UpdateSection(this.model, this.state);
  final HoldlineModel model;
  final UpdateState state;

  @override
  Widget build(BuildContext context) {
    final t = context.strings;
    return Section(
      title: t.updateTitle,
      children: switch (state) {
        Checking() => [Quiet(t.updateChecking)],
        UpToDate() => [Quiet(t.updateNone)],
        Available(:final release) => [
          Text(
            t.updateAvailable(release.versionText, NumberFormat('0.0', t.language).format(release.size / 1e6)),
            style: context.texts.bodyLarge,
          ),
          // No release has a note in Slovak. Czech is closer than none.
          if (release.notes[t.language] ?? release.notes[t.language == 'sk' ? 'cs' : ''] case final note?) Quiet(note),
          Quiet(t.updateKeep),
          FilledButton(
            onPressed: () => model.startUpdate(release),
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            child: Text(t.updateStart(release.versionText), textAlign: TextAlign.center),
          ),
        ],
        Downloading() || Restarting() => [_Running(updateNews(t, state))],
        Sending(:final percent) => [_Running(updateNews(t, state), percent: percent)],
        UpdateDone() => [
          Announced(
            updateNews(t, state),
            child: Text(updateNews(t, state), style: context.texts.titleMedium!.copyWith(color: context.colors.primary)),
          ),
        ],
        UpdateFailed(:final release) => [
          Announced(
            updateNews(t, state),
            child: Text(updateNews(t, state), style: context.texts.bodyLarge!.copyWith(color: context.colors.error)),
          ),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: OutlinedButton(
              onPressed: () => release == null ? model.checkForUpdate() : model.startUpdate(release),
              child: Text(t.retry),
            ),
          ),
        ],
      },
    );
  }
}

/// The phone's screen stays on for as long as this is there.
class _Running extends StatefulWidget {
  const _Running(this.what, {this.percent});
  final String what;
  final int? percent;

  @override
  State<_Running> createState() => _RunningState();
}

class _RunningState extends State<_Running> {
  @override
  void initState() {
    super.initState();
    unawaited(Phone.keepScreenOn(true));
  }

  @override
  void dispose() {
    unawaited(Phone.keepScreenOn(false));
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 12,
    children: [
      Text(widget.what, style: context.texts.titleMedium!.copyWith(fontFeatures: const [FontFeature.tabularFigures()])),
      ExcludeSemantics(child: LinearProgressIndicator(value: widget.percent == null ? null : widget.percent! / 100)),
      Quiet(context.strings.updateKeep),
    ],
  );
}
