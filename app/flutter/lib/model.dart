// SPDX-License-Identifier: GPL-3.0-only
import 'dart:async';
import 'dart:io' show IOException;

import 'package:flutter/foundation.dart';
import 'package:holdline_core/holdline_core.dart';

import 'bluetooth.dart';
import 'release_store.dart';
import 'strings.g.dart';

/// A text of the app, so that the state does not depend on a language.
typedef Message = String Function(Strings t);

sealed class Link {
  const Link();
}

final class Idle extends Link {
  const Idle([this.problem, this.settings = false]);
  final Message? problem;

  /// The person can solve the [problem] in the phone's settings.
  final bool settings;
}

final class Searching extends Link {
  const Searching([this.found = const []]);
  final List<FoundUnit> found;
}

final class Connecting extends Link {
  const Connecting(this.name);
  final String name;
}

final class Connected extends Link {
  const Connected(this.unit, {this.demo = false});
  final UnitInfo unit;
  final bool demo;
}

sealed class AlertState {
  const AlertState();
}

final class AlertLoading extends AlertState {
  const AlertLoading();
}

final class NoAlert extends AlertState {
  const NoAlert();
}

final class AlertUnsupported extends AlertState {
  const AlertUnsupported();
}

final class AlertShown extends AlertState {
  const AlertShown(this.alert);
  final UnitAlert alert;
}

sealed class AskState {
  const AskState();
}

final class AskReady extends AskState {
  const AskReady();
}

final class AskSending extends AskState {
  const AskSending();
}

/// The unit has the question. [state] says how far it has come since, if the unit's firmware tells.
final class AskDone extends AskState {
  const AskDone([this.state = QuestionState.waiting]);
  final QuestionState state;
}

final class AskFailed extends AskState {
  const AskFailed(this.problem);
  final Message problem;
}

sealed class UpdateState {
  const UpdateState();
  bool get busy => this is Downloading || this is Sending || this is Restarting;

  /// Running, or just ended: the person is waiting for exactly this.
  bool get urgent => switch (this) {
    UpdateDone() => true,
    UpdateFailed(:final release) => release != null,
    _ => busy,
  };
}

final class Checking extends UpdateState {
  const Checking();
}

final class UpToDate extends UpdateState {
  const UpToDate();
}

final class Available extends UpdateState {
  const Available(this.release);
  final Release release;
}

final class Downloading extends UpdateState {
  const Downloading();
}

final class Sending extends UpdateState {
  const Sending(this.percent);
  final int percent;
}

final class Restarting extends UpdateState {
  const Restarting();
}

final class UpdateDone extends UpdateState {
  const UpdateDone(this.version);
  final Version version;
}

final class UpdateFailed extends UpdateState {
  const UpdateFailed(this.problem, [this.release]);
  final Message problem;

  /// Can be tried again, when there is one.
  final Release? release;
}

/// The unit's reports to the crisis centre, by the phone's clock.
final class ReportState {
  ReportState(UnitReport report, DateTime now)
    : this.at(
        on: report.on,
        received: report.received,
        last: report.sentAgo == null ? null : now.subtract(report.sentAgo!),
        next: report.next == null ? null : now.add(report.next!),
      );
  const ReportState.at({required this.on, this.received = false, this.last, this.next});

  final bool on;
  final bool received;
  final DateTime? last;
  final DateTime? next;
}

@immutable
final class UiState {
  const UiState({
    this.link = const Idle(),
    this.alert = const AlertLoading(),
    this.ask = const AskReady(),
    this.update = const Checking(),
    this.report,
  });

  final Link link;
  final AlertState alert;
  final AskState ask;
  final UpdateState update;

  /// Null as long as the unit has not told, or when its firmware does not know reports.
  final ReportState? report;

  UiState copyWith({Link? link, AlertState? alert, AskState? ask, UpdateState? update, ReportState? report}) => UiState(
    link: link ?? this.link,
    alert: alert ?? this.alert,
    ask: ask ?? this.ask,
    update: update ?? this.update,
    report: report ?? this.report,
  );
}

/// How to reach the unit, also again after its restart.
final class _Source {
  const _Source({required this.open, required this.giveUp, this.demo = false});
  final Future<UnitPort> Function() open;
  final void Function() giveUp;
  final bool demo;
}

final class _Live {
  _Live(this.client, this.info);
  final UnitClient client;
  final UnitInfo info;
  Timer? clock;
  bool refreshing = false;
  bool refreshAgain = false;

  /// The unit's number of the question asked last, and the next look at what has become of it.
  int? question;
  Timer? soon;

  void close() {
    clock?.cancel();
    soon?.cancel();
    client.close();
  }
}

class HoldlineModel extends ValueNotifier<UiState> {
  HoldlineModel(this._bluetooth, this._store) : super(const UiState());

  final Bluetooth _bluetooth;
  final ReleaseStore _store;
  _Source? _source;
  _Live? _live;
  StreamSubscription<void>? _search;
  bool _hidden = false;

  /// Changes with every [disconnect]: whoever has waited for something meanwhile sees that nobody wants it any more.
  Object _run = Object();

  // ---- finding and connecting
  Future<void> search() async {
    final searchOver = disconnect();
    final run = _run;
    value = const UiState(link: Searching());
    await searchOver;
    if (run != _run) return;
    final search = _search = _bluetooth.search().listen((found) => value = UiState(link: Searching(found)), onError: _connectionFailed);
    if (_hidden) search.pause();
  }

  /// Whether the app is off the screen. It then saves battery, the phone's and the unit's: no search and no regular
  /// question about the alert. An update goes on.
  set hidden(bool hidden) {
    if (hidden == _hidden) return;
    _hidden = hidden;
    if (hidden) {
      _search?.pause();
    } else {
      _search?.resume();
    }
    if (_live case final live?) _watch(live);
  }

  Future<void> connect(FoundUnit unit) =>
      _connect(unit.name, _Source(open: () => _bluetooth.connect(unit), giveUp: () => unawaited(_bluetooth.giveUp(unit))));

  Future<void> connectDemo() {
    final flash = DemoFlash();
    return _connect('Demo', _Source(open: () async => DemoUnit(flash), giveUp: () {}, demo: true));
  }

  /// Completes when the phone has stopped searching as well.
  Future<void> disconnect([Message? problem, bool settings = false]) async {
    _run = Object();
    final live = _live, search = _search, source = _source;
    _live = null;
    _search = null;
    _source = null;
    if (live != null) {
      live.close();
    } else {
      source?.giveUp();
    }
    value = UiState(link: Idle(problem, settings));
    await search?.cancel();
  }

  Future<void> _connect(String name, _Source to) async {
    final searchOver = disconnect();
    final run = _run;
    value = UiState(link: Connecting(name));
    await searchOver;
    if (run != _run) return;
    _source = to;
    try {
      final live = await _open(to);
      if (run == _run) {
        _use(live);
      } else {
        live.close();
      }
    } on Exception catch (e) {
      if (run == _run) _connectionFailed(e);
    }
  }

  void _connectionFailed(Object e) {
    debugPrint('connection: $e');
    unawaited(switch (e) {
      BluetoothProblem.off => disconnect((t) => t.bluetoothOff),
      BluetoothProblem.denied => disconnect((t) => t.bluetoothDenied, true),
      BluetoothProblem.missing => disconnect((t) => t.bluetoothMissing),
      BluetoothProblem.pairing => disconnect((t) => t.errorPairing),
      _ => disconnect((t) => t.errorConnect),
    });
  }

  Future<_Live> _open(_Source source) async {
    final client = UnitClient(await source.open());
    try {
      return _Live(client, await client.open());
    } on Exception {
      client.close();
      rethrow;
    }
  }

  /// From here on [live] is the connection of the screen.
  void _use(_Live live) {
    _live = live;
    value = value.copyWith(link: Connected(live.info, demo: _source?.demo ?? false));
    // After the update the result stays on the screen instead of a new check.
    if (!value.update.busy) unawaited(checkForUpdate());
    live.client.news.listen((_) => unawaited(_refresh(live)));
    _watch(live);
    unawaited(
      live.client.ended.then((_) {
        // An update ends the connection on purpose and deals with it itself. It does not need one while it downloads.
        final update = value.update;
        if (_live == live && update is! Sending && update is! Restarting) unawaited(disconnect((t) => t.errorLost));
      }),
    );
  }

  /// Asks what is new now and every half a minute. The unit tells about a new alert by itself, but not about every change.
  void _watch(_Live live) {
    live.clock?.cancel();
    live.clock = null;
    if (_hidden) return;
    live.clock = Timer.periodic(const Duration(seconds: 30), (_) => unawaited(_refresh(live)));
    unawaited(_refresh(live));
  }

  // ---- alert, language, question
  Future<void> _refresh(_Live live) async {
    live.refreshAgain = true;
    if (live.refreshing) return;
    live.refreshing = true;
    while (live.refreshAgain && _live == live) {
      live.refreshAgain = false;
      AlertState? shown;
      try {
        final alert = await live.client.alert();
        shown = alert == null ? const NoAlert() : AlertShown(alert);
      } on Refused catch (e) {
        if (e.status == Status.unsupported) shown = const AlertUnsupported();
      } on UnitException {
        // The next round asks again.
      }
      if (_live == live && shown != null) value = value.copyWith(alert: shown);
      if (_live == live && live.info.reports) await _refreshReports(live);
    }
    live.refreshing = false;
  }

  /// What has become of the last question, and the unit's reports to the crisis centre.
  Future<void> _refreshReports(_Live live) async {
    try {
      if (value.ask is AskDone && live.question != null) {
        final question = (await live.client.questions()).where((q) => q.id == live.question).firstOrNull;
        if (_live == live && value.ask is AskDone && question != null) value = value.copyWith(ask: AskDone(question.state));
      }
      final report = await live.client.report();
      if (_live == live) value = value.copyWith(report: ReportState(report, DateTime.now()));
    } on UnitException catch (e) {
      debugPrint('reports: $e'); // the next round asks again
    }
  }

  /// The person has read the alert. The unit tells the crisis centre with its next report.
  Future<void> confirm(UnitAlert alert) async {
    final live = _live;
    if (live == null) return;
    try {
      await live.client.confirm(alert);
    } on UnitException catch (e) {
      debugPrint('confirm: $e'); // the alert has just ended, or the connection has: what is on the screen then says so
    }
    await _refresh(live);
  }

  Future<void> setLanguage(String code) async {
    final live = _live;
    if (live == null) return;
    try {
      await live.client.setLanguage(code);
      final info = await live.client.info();
      if (_live == live) value = value.copyWith(link: Connected(info, demo: _source?.demo ?? false));
      await _refresh(live);
    } on UnitException catch (e) {
      debugPrint('language: $e');
    }
  }

  Future<void> ask(int category, String text) async {
    final live = _live;
    if (live == null) return;
    value = value.copyWith(ask: const AskSending());
    AskState result;
    try {
      result = switch (await live.client.ask(category, text)) {
        AskAccepted() => const AskDone(),
        AskLater(:final wait) => AskFailed((t) => t.askWait((wait.inSeconds + 59) ~/ 60)),
      };
    } on UnitException catch (e) {
      result = AskFailed(_message(e));
    }
    if (_live != live) return;
    value = value.copyWith(ask: result);
    if (result is! AskDone || !live.info.reports) return;
    try {
      live.question = (await live.client.questions()).firstOrNull?.id;
    } on UnitException catch (e) {
      debugPrint('question: $e'); // then its way is not shown
    }
    // The unit sends it within seconds: look sooner than usual.
    if (_live != live) return;
    live.soon?.cancel();
    live.soon = Timer(const Duration(seconds: 10), () {
      if (!_hidden) unawaited(_refresh(live));
    });
  }

  void askAgain() => value = value.copyWith(ask: const AskReady());

  // ---- update
  Future<void> checkForUpdate() async {
    final live = _live, source = _source;
    if (live == null || source == null) return;
    value = value.copyWith(update: const Checking());
    UpdateState result;
    try {
      final release = Release.newestFor(live.info, source.demo ? [DemoUnit.firmware().release] : await _store.list());
      result = release == null ? const UpToDate() : Available(release);
    } on IOException catch (e) {
      debugPrint('releases: $e');
      result = UpdateFailed((t) => t.errorOffline);
    }
    if (_live == live) value = value.copyWith(update: result);
  }

  Future<void> startUpdate(Release release) async {
    final live = _live, source = _source;
    if (live == null || source == null || value.update.busy) return;
    final run = _run;
    void show(UpdateState update) {
      if (run == _run) value = value.copyWith(update: update);
    }

    show(const Downloading());
    try {
      final firmware = source.demo ? DemoUnit.firmware() : await _store.download(release);
      if (run != _run) return;
      show(const Sending(0));
      await _send(firmware, live.client, (percent) => show(Sending(percent)));
      if (run != _run) return;
      show(const Restarting());
      await live.client.ended.timeout(const Duration(seconds: 20), onTimeout: () {});
      live.close();
      final after = await _comeBack(source, run);
      if (run != _run) {
        after?.close();
      } else if (after == null) {
        await disconnect((t) => t.updateUnconfirmed);
      } else {
        after.question = live.question;
        _use(after);
        final version = after.info.version;
        show(version == release.version ? UpdateDone(version) : UpdateFailed((t) => t.updateUnchanged(version), release));
      }
    } on IOException catch (e) {
      debugPrint('update: $e');
      show(UpdateFailed((t) => t.errorOffline, release));
    } on BadFirmware catch (e) {
      debugPrint('update: $e');
      show(UpdateFailed((t) => t.errorSignature, release));
    } on Disconnected {
      if (run == _run) await disconnect((t) => t.errorLost);
    } on UnitException catch (e) {
      debugPrint('update: $e');
      show(UpdateFailed(_message(e), release));
    }
  }

  static Future<void> _send(Firmware firmware, UnitClient client, void Function(int percent) onPercent) async {
    var secondTry = false;
    while (true) {
      var all = false;
      var shown = 0;
      try {
        return await client.update(firmware, (sent, total) {
          all = sent == total;
          final percent = 100 * sent ~/ total;
          if (percent != shown) onPercent(shown = percent);
        });
      } on Refused {
        rethrow;
      } on UnitException catch (e) {
        // With every byte delivered, only the answer to the last request is missing. The version after the restart tells.
        if (all) return;
        if (secondTry || e is Disconnected) rethrow;
        secondTry = true;
        onPercent(0);
      }
    }
  }

  /// The unit needs a moment to start; e-paper boards take longer.
  Future<_Live?> _comeBack(_Source source, Object run) async {
    var over = false;
    final clock = Timer(const Duration(minutes: 2), () => over = true);
    try {
      while (run == _run && !over) {
        await Future<void>.delayed(Duration(seconds: source.demo ? 1 : 4));
        try {
          return await _open(source);
        } on Exception catch (e) {
          debugPrint('not back yet: $e');
        }
      }
      return null;
    } finally {
      clock.cancel();
    }
  }

  static Message _message(UnitException e) => switch (e) {
    Disconnected() => (t) => t.errorLost,
    NoAnswer() => (t) => t.errorNoAnswer,
    Refused(status: Status.notProvisioned) => (t) => t.bannerNotActivated,
    Refused(:final status) => (t) => t.errorRefused(status.label),
  };

  @override
  void dispose() {
    _run = Object();
    _live?.close();
    _live = null;
    unawaited(_search?.cancel());
    super.dispose();
  }
}
