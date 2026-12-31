// SPDX-License-Identifier: GPL-3.0-only
import 'dart:async';
import 'dart:convert';

import 'package:holdline_core/holdline_core.dart';
import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';

import '../model.dart';
import '../phone.dart';
import 'common.dart';
import 'theme.dart';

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
    final update = _UpdateSection(model, state.update, key: const ValueKey('update'));
    final banners = [if (widget.link.demo) t.bannerDemo else if (unit.testKeys) t.bannerTest, if (!unit.activated) t.bannerNotActivated];
    return Screen(
      controller: _scroll,
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 40),
      spacing: 28,
      children: [
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text('Holdline', style: context.texts.titleMedium!.copyWith(color: context.colors.primary)),
            TextButton(onPressed: busy ? null : model.disconnect, child: Text(t.disconnect)),
          ],
        ),
        if (banners.isNotEmpty)
          Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 8, children: [...banners.map(NoteBanner.new)]),
        // The update comes first while it runs and when it has just ended: it needs the person's attention.
        if (state.update.urgent) update,
        _AlertSection(state.alert, confirms: unit.reports, onConfirm: busy ? null : model.confirm, key: const ValueKey('alert')),
        if (unit.activated && !unit.router) _AskSection(model, state.ask, enabled: !busy, key: const ValueKey('ask')),
        if (!state.update.urgent) update,
        if (state.report case final report?) _ReportSection(report),
        Section(
          title: t.languageTitle,
          children: [
            _Languages(chosen: unit.language, onChosen: busy ? null : model.setLanguage),
            Quiet(t.languageNote),
          ],
        ),
        Section(
          title: t.detailsTitle,
          children: [
            _Detail(t.detailsVersion, '${unit.version}'),
            _Detail(t.detailsId, unit.unitId.toRadixString(16).padLeft(8, '0')),
            _Detail(t.detailsBoard, unit.board),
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
        segments: const [
          ButtonSegment(value: 'cs', label: Text('Čeština')),
          ButtonSegment(value: 'pl', label: Text('Polski')),
          ButtonSegment(value: 'en', label: Text('English')),
        ],
        emptySelectionAllowed: true,
        selected: {chosen},
        onSelectionChanged: onChosen == null ? null : (codes) => codes.isEmpty ? null : onChosen!(codes.single),
      ),
    );
  }
}

class _Detail extends StatelessWidget {
  const _Detail(this.label, this.value);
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

String _when(BuildContext context, DateTime time, {bool year = true}) {
  final locale = Localizations.localeOf(context).toString();
  final date = year ? DateFormat.yMMMd(locale) : DateFormat.MMMd(locale);
  return (MediaQuery.alwaysUse24HourFormatOf(context) ? date.add_Hm() : date.add_jm()).format(time.toLocal());
}

// ---- alert
class _AlertSection extends StatelessWidget {
  const _AlertSection(this.state, {super.key, required this.confirms, required this.onConfirm});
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
    final colors = context.colors;
    final levels = Theme.of(context).extension<AlertColors>()!;
    final (background, foreground) = switch (alert.severity) {
      _ when alert.expired => (colors.surfaceContainerHigh, colors.onSurface),
      Severity.danger => (levels.danger, levels.onDanger),
      Severity.warning => (levels.warning, levels.onWarning),
      Severity.info => (colors.primaryContainer, colors.onPrimaryContainer),
    };
    final level = switch (alert.severity) {
      Severity.danger => t.alertDanger,
      Severity.warning => t.alertWarning,
      Severity.info => t.alertInfo,
    };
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
          Semantics(header: true, child: Text(level, style: on(context.texts.titleMedium))),
          if (alert.expired) Text(t.alertExpired(_when(context, alert.expiresAt)), style: on(context.texts.titleMedium)),
          Text(alert.text, style: on(context.texts.headlineSmall)),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(t.alertIssued(_when(context, alert.issuedAt)), style: small),
              if (!alert.expired) Text(t.alertUntil(_when(context, alert.expiresAt)), style: small),
              if (alert.original) Text(t.alertOriginal(alert.language.toUpperCase()), style: small),
            ],
          ),
        ],
      ),
    );
  }
}

// ---- question
class _AskSection extends StatefulWidget {
  const _AskSection(this.model, this.state, {super.key, required this.enabled});
  final HoldlineModel model;
  final AskState state;
  final bool enabled;

  @override
  State<_AskSection> createState() => _AskSectionState();
}

class _AskSectionState extends State<_AskSection> {
  final _text = TextEditingController();
  int _topic = 0; // 0 = free text, as in the protocol
  static const _firstTopic = 2; // 1 was medical help. It is not offered: a question can wait for hours

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  void _choose(int topic, List<String> prepared) => setState(() {
    // A prepared sentence may be replaced, the person's own words may not.
    final own = _text.text.trim().isNotEmpty && !prepared.contains(_text.text);
    _topic = _topic == topic ? 0 : topic;
    if (!own) _text.text = _topic == 0 ? '' : prepared[topic - _firstTopic];
  });

  @override
  Widget build(BuildContext context) {
    final t = context.strings;
    final colors = context.colors;
    final emergency = Text(t.ask112, style: context.texts.titleMedium!.copyWith(color: colors.error));
    if (widget.state case AskDone(:final state)) {
      final progress = switch (state) {
        QuestionState.waiting => t.askAccepted,
        QuestionState.sent => t.askSent,
        QuestionState.arrived => t.askArrived,
        QuestionState.answered => t.askAnswered,
      };
      return Section(
        title: t.askTitle,
        children: [
          emergency,
          Announced(progress, child: Text(progress, style: context.texts.bodyLarge)),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: OutlinedButton(
              onPressed: () {
                _topic = 0;
                _text.clear();
                widget.model.askAgain();
              },
              child: Text(t.askAgain),
            ),
          ),
        ],
      );
    }
    final names = [t.topic2, t.topic3, t.topic4, t.topic5];
    final prepared = [t.topic2Text, t.topic3Text, t.topic4Text, t.topic5Text];
    return Section(
      title: t.askTitle,
      children: [
        emergency,
        Wrap(
          spacing: 8,
          runSpacing: 4,
          children: [
            for (final (i, name) in names.indexed)
              FilterChip(
                label: Text(name),
                selected: _topic == i + _firstTopic,
                onSelected: widget.enabled ? (_) => _choose(i + _firstTopic, prepared) : null,
              ),
          ],
        ),
        ValueListenableBuilder(
          valueListenable: _text,
          builder: (context, _, _) {
            // The limit is in bytes: a letter with a diacritic counts as two.
            final question = _text.text.trim();
            final length = utf8.encode(question).length;
            final tooLong = length > UnitClient.maxQuestion;
            final count = length > UnitClient.maxQuestion ~/ 2 ? t.askLength(length, UnitClient.maxQuestion) : null;
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 12,
              children: [
                TextField(
                  controller: _text,
                  enabled: widget.enabled,
                  minLines: 2,
                  maxLines: 6,
                  textCapitalization: TextCapitalization.sentences,
                  decoration: InputDecoration(
                    border: const OutlineInputBorder(),
                    labelText: t.askHint,
                    alignLabelWithHint: true,
                    helperText: tooLong ? null : count,
                    errorText: tooLong ? count : null,
                  ),
                ),
                Quiet(t.askPrivacy),
                if (widget.state case AskFailed(:final problem))
                  Announced(
                    problem(t),
                    urgent: true,
                    child: Text(problem(t), style: context.texts.bodyLarge!.copyWith(color: colors.error)),
                  ),
                FilledButton(
                  onPressed: widget.enabled && widget.state is! AskSending && question.isNotEmpty && !tooLong
                      ? () {
                          FocusScope.of(context).unfocus();
                          unawaited(widget.model.ask(_topic, question));
                        }
                      : null,
                  style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
                  child: Text(t.askSend, textAlign: TextAlign.center),
                ),
              ],
            );
          },
        ),
      ],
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
        t.reportLast(_when(context, last, year: false)),
        report.received ? t.reportReceived : t.reportUnconfirmed,
      ],
      if (next != null) t.reportNext(_when(context, next, year: false)),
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
class _UpdateSection extends StatelessWidget {
  const _UpdateSection(this.model, this.state, {super.key});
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
          if (release.notes[t.language] case final note?) Quiet(note),
          Quiet(t.updateKeep),
          FilledButton(
            onPressed: () => model.startUpdate(release),
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            child: Text(t.updateStart(release.versionText), textAlign: TextAlign.center),
          ),
        ],
        Downloading() => [_Running(t.updateDownloading)],
        Sending(:final percent) => [_Running(t.updateSending(percent), percent: percent)],
        Restarting() => [_Running(t.updateRestarting)],
        UpdateDone(:final version) => [
          Announced(
            t.updateDone(version),
            child: Text(t.updateDone(version), style: context.texts.titleMedium!.copyWith(color: context.colors.primary)),
          ),
        ],
        UpdateFailed(:final problem, :final release) => [
          Announced(
            problem(t),
            child: Text(problem(t), style: context.texts.bodyLarge!.copyWith(color: context.colors.error)),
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
