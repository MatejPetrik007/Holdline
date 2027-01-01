// SPDX-License-Identifier: GPL-3.0-only
import 'dart:async';
import 'dart:convert';

import 'package:holdline_core/holdline_core.dart';
import 'package:material_ui/material_ui.dart';

import '../model.dart';
import 'common.dart';

class AskScreen extends StatelessWidget {
  const AskScreen(this.model, this.state, this.link, {super.key});
  final HoldlineModel model;
  final UiState state;
  final Connected link;

  @override
  Widget build(BuildContext context) {
    final t = context.strings;
    final unit = link.unit;
    return Screen(
      children: [
        const Brand(),
        ...Banners.of(link),
        Section(
          title: t.askTitle,
          children: [
            const Emergency(),
            // A unit that is not activated sends no questions, and its banner says so.
            if (unit.router) Quiet(t.askRelay) else if (unit.activated) _AskForm(model, state.ask, enabled: !state.update.busy),
          ],
        ),
      ],
    );
  }
}

/// A question can wait for hours. It is no call for help, with a unit or without one.
class Emergency extends StatelessWidget {
  const Emergency({super.key});

  @override
  Widget build(BuildContext context) =>
      Text(context.strings.ask112, style: context.texts.titleMedium!.copyWith(color: context.colors.error));
}

class _AskForm extends StatefulWidget {
  const _AskForm(this.model, this.state, {required this.enabled});
  final HoldlineModel model;
  final AskState state;
  final bool enabled;

  @override
  State<_AskForm> createState() => _AskFormState();
}

class _AskFormState extends State<_AskForm> {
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
    if (widget.state case AskDone(:final state)) {
      final progress = switch (state) {
        QuestionState.waiting => t.askAccepted,
        QuestionState.sent => t.askSent,
        QuestionState.arrived => t.askArrived,
        QuestionState.answered => t.askAnswered,
      };
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 12,
        children: [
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
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 12,
      children: [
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
                    child: Text(problem(t), style: context.texts.bodyLarge!.copyWith(color: context.colors.error)),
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
