// SPDX-License-Identifier: GPL-3.0-only
import 'dart:async';
import 'dart:collection';
import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'local_link.dart';
import 'release.dart';
import 'wire.dart';

/// A connection to a unit that carries whole ToRadio and FromRadio messages: Bluetooth, or the demo unit.
abstract interface class UnitPort {
  /// FromRadio messages in the order in which the unit sent them. Done when the connection has ended.
  Stream<Uint8List> get incoming;

  /// Completes when the unit has the message. Fails only with [Disconnected].
  Future<void> send(Uint8List toRadio);

  /// Look for waiting messages now, without a notification from the unit.
  void poll();

  /// Faster while [on], at the cost of battery. For an update.
  Future<void> hurry(bool on);

  void close();
}

sealed class UnitException implements Exception {
  const UnitException();
}

/// The connection to the unit has ended.
final class Disconnected extends UnitException {
  const Disconnected();
  @override
  String toString() => 'Disconnected';
}

/// No answer to [op], or to the handshake.
final class NoAnswer extends UnitException {
  const NoAnswer(this.op);
  final Op? op;
  @override
  String toString() => 'NoAnswer: ${op?.name ?? 'handshake'}';
}

final class Refused extends UnitException {
  const Refused(this.op, this.status);
  final Op op;
  final Status status;
  @override
  String toString() => 'Refused: ${op.name}: ${status.label}';
}

sealed class AskResult {
  const AskResult();
}

final class AskAccepted extends AskResult {
  const AskAccepted();
}

final class AskLater extends AskResult {
  const AskLater(this.wait);
  final Duration wait;
}

/// Talks to one connected unit, one request at a time. Requests made meanwhile wait for their turn.
final class UnitClient {
  UnitClient(this._port) {
    _port.incoming.listen(_dispatch, onDone: _finish, onError: (Object _) => _finish());
  }

  static const maxQuestion = 200;

  /// Meshtastic's "configuration only" nonce: the unit leaves out the list of nodes.
  static const _handshake = 69420;

  /// The unit's Bluetooth queue holds three messages and drops the fourth without a word.
  static const _window = 3;
  static const _poll = Duration(seconds: 2);

  final UnitPort _port;
  final _replies = Queue<Reply>();
  final _news = StreamController<void>.broadcast();
  final _ended = Completer<void>();
  Completer<void>? _arrival;
  Future<void> _turn = Future.value();
  int _packetId = Random().nextInt(1 << 32);
  int _node = 0;
  bool _configured = false;

  /// The unit has something new: ask for the alert again.
  Stream<void> get news => _news.stream;

  /// Completes when the connection has ended.
  Future<void> get ended => _ended.future;

  void close() => _port.close();

  void _dispatch(Uint8List message) {
    switch (Wire.parse(message)) {
      case MyNode(:final node):
        _node = node;
      case ConfigComplete(nonce: _handshake):
        _configured = true;
      case ClientNotification():
        _news.add(null);
      // Only the unit's own answers. What it heard on the radio arrives here too and is not verified.
      case RadioPacket(:final from, :final port, :final payload) when port == holdlinePort && from == _node:
        final reply = LocalLink.parseReply(payload);
        if (reply == null) return;
        _replies.add(reply);
      default:
        return;
    }
    _wake();
  }

  void _finish() {
    if (_ended.isCompleted) return;
    _ended.complete();
    _wake();
    unawaited(_news.close());
  }

  void _wake() {
    final arrival = _arrival;
    _arrival = null;
    arrival?.complete();
  }

  /// Runs [step] after every message until it returns something, and looks for messages itself now and then.
  Future<T> _until<T extends Object>(T? Function() step, Duration timeout, Op? op) async {
    var over = false;
    final clock = Timer(timeout, () {
      over = true;
      _wake();
    });
    final poll = Timer.periodic(_poll, (_) => _port.poll());
    try {
      while (true) {
        final result = step();
        if (result != null) return result;
        if (_ended.isCompleted) throw const Disconnected();
        if (over) throw NoAnswer(op);
        await (_arrival ??= Completer<void>()).future;
      }
    } finally {
      clock.cancel();
      poll.cancel();
    }
  }

  /// The Meshtastic handshake. A unit hands out no packets before it.
  Future<UnitInfo> open() async {
    await _port.send(Wire.wantConfig(_handshake));
    _port.poll();
    await _until(() => _configured ? true : null, const Duration(seconds: 30), null);
    return info();
  }

  Future<UnitInfo> info() async {
    final reply = await _call(Op.hello);
    return UnitInfo.parse(reply.data) ?? (throw const Refused(Op.hello, Status.malformed));
  }

  /// The alert on the unit's screen, or null when there is none.
  Future<UnitAlert?> alert() => _exclusive(() async {
    final total = _ok(await _exchange(Op.alert)).total;
    if (total == 0) return null;
    final all = BytesBuilder();
    for (var i = 0; i < total; i++) {
      all.add(_ok(await _exchange(Op.read, seq: i)).data);
    }
    return UnitAlert.parse(all.takeBytes()) ?? (throw const Refused(Op.alert, Status.malformed));
  });

  /// Somebody has read this alert. The unit tells the crisis centre with its next report.
  Future<void> confirm(UnitAlert alert) => _call(Op.confirm, le32(alert.id));

  Future<UnitReport> report() async =>
      UnitReport.parse((await _call(Op.report)).data) ?? (throw const Refused(Op.report, Status.malformed));

  /// What has become of the questions the unit has taken over, the newest first.
  Future<List<UnitQuestion>> questions() async => UnitQuestion.parse((await _call(Op.questions)).data);

  Future<void> setLanguage(String code) => _call(Op.setLang, ascii.encode(code));

  /// Hands a question to the unit, which encrypts it for the crisis centre and sends it by radio.
  Future<AskResult> ask(int category, String text) => _exclusive(() async {
    final bytes = utf8.encode(text);
    if (bytes.isEmpty || bytes.length > maxQuestion || category < 0 || category > 5) throw ArgumentError.value(text, 'question $category');
    final reply = await _exchange(Op.ask, data: [category, ...bytes]);
    if (reply.status == Status.rateLimited && reply.data.length >= 4) return AskLater(Duration(seconds: reply.data.u32(0)));
    _ok(reply);
    return const AskAccepted();
  });

  /// Sends a signed release. The unit checks both signatures before the first byte and the hash after the last;
  /// until then it keeps running what it runs. Afterwards it restarts and the connection ends.
  ///
  /// UPDATE_DATA carries no offset, so after a lost answer nobody knows whether the piece was written: this fails
  /// and the caller starts from the beginning.
  Future<void> update(Firmware firmware, void Function(int sent, int total) onProgress) => _exclusive(() async {
    await _port.hurry(true);
    try {
      await _update(firmware, onProgress);
    } on UnitException {
      // The connection may well go on, but not at this price.
      unawaited(_port.hurry(false));
      rethrow;
    }
  });

  Future<void> _update(Firmware firmware, void Function(int sent, int total) onProgress) async {
    final head = Uint8List.fromList([...firmware.manifest, ...firmware.signature]);
    final parts = _pieces(head);
    for (var i = 0; i < parts; i++) {
      _ok(await _exchange(Op.write, seq: i, total: parts, data: _piece(head, i)));
    }
    // The unit verifies a post-quantum signature and erases the flash before it answers.
    _ok(await _exchange(Op.updateBegin, data: le32(firmware.manifest.length), timeout: const Duration(seconds: 90)));

    final image = firmware.image;
    final total = _pieces(image);
    var sent = 0, done = 0;
    onProgress(0, image.length);
    while (done < total) {
      while (sent < total && sent - done < _window) {
        await _transmit(Op.updateData, sent & 0xffff, 0, _piece(image, sent));
        sent++;
      }
      _ok(await _await(Op.updateData, done & 0xffff, const Duration(seconds: 20)));
      done++;
      onProgress(min(done * LocalLink.maxData, image.length), image.length);
    }
    _ok(await _exchange(Op.updateEnd, timeout: const Duration(seconds: 60)));
  }

  Future<T> _exclusive<T>(Future<T> Function() work) async {
    final before = _turn;
    final mine = Completer<void>();
    _turn = mine.future;
    await before;
    try {
      return await work();
    } finally {
      mine.complete();
    }
  }

  Future<Reply> _call(Op op, [List<int> data = const []]) => _exclusive(() async => _ok(await _exchange(op, data: data)));

  Future<Reply> _exchange(
    Op op, {
    int seq = 0,
    int total = 0,
    List<int> data = const [],
    Duration timeout = const Duration(seconds: 10),
  }) async {
    await _transmit(op, seq, total, data);
    return _await(op, seq, timeout);
  }

  Future<void> _transmit(Op op, int seq, int total, List<int> data) {
    if (_ended.isCompleted) throw const Disconnected();
    _packetId = _packetId >= 0xffffffff ? 1 : _packetId + 1;
    return _port.send(
      Wire.packet(
        to: _node,
        id: _packetId,
        payload: LocalLink.request(op, seq: seq, total: total, data: data),
      ),
    );
  }

  Future<Reply> _await(Op op, int seq, Duration timeout) => _until(
    () {
      while (_replies.isNotEmpty) {
        final reply = _replies.removeFirst();
        // Anything else is a late answer to a request that was given up.
        if (reply.op == op.code && reply.seq == seq) return reply;
      }
      return null;
    },
    timeout,
    op,
  );

  static Reply _ok(Reply reply) {
    if (reply.status != Status.ok) throw Refused(Op.values.firstWhere((op) => op.code == reply.op), reply.status);
    return reply;
  }

  static int _pieces(Uint8List all) => (all.length + LocalLink.maxData - 1) ~/ LocalLink.maxData;
  static Uint8List _piece(Uint8List all, int i) =>
      Uint8List.sublistView(all, i * LocalLink.maxData, min((i + 1) * LocalLink.maxData, all.length));
}
