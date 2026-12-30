// SPDX-License-Identifier: GPL-3.0-only
import 'dart:convert';
import 'dart:typed_data';

import 'version.dart';
import 'wire.dart';

/// The frames between a unit and its paired phone (firmware/protocol/README.md, "Local link").
///
///     request:  A1 | op      | seq u16 | total u16 | data (at most 227 B)
///     reply:    A1 | op|0x80 | status  | seq u16   | total u16 | data (at most 226 B)
abstract final class LocalLink {
  static const _magic = 0xa1;
  static const maxData = 227;
  static const _header = 6;
  static const _replyHeader = 7;

  static Uint8List request(Op op, {int seq = 0, int total = 0, List<int> data = const []}) {
    assert(data.length <= maxData);
    return Uint8List.fromList([_magic, op.code, seq & 0xff, seq >> 8 & 0xff, total & 0xff, total >> 8 & 0xff, ...data]);
  }

  static Reply? parseReply(Uint8List b) {
    if (b.length < _replyHeader || b[0] != _magic || b[1] & 0x80 == 0) return null;
    return Reply(b[1] & 0x7f, Status.of(b[2]), b.u16(3), b.u16(5), Uint8List.sublistView(b, _replyHeader));
  }

  // The unit's side of the link, for the demo unit and the tests.
  static Request? parseRequest(Uint8List b) {
    if (b.length < _header || b[0] != _magic) return null;
    return Request(Op.values.where((op) => op.code == b[1]).firstOrNull, b[1], b.u16(2), b.u16(4), Uint8List.sublistView(b, _header));
  }

  static Uint8List reply(Request to, Status status, {int total = 0, List<int> data = const []}) =>
      Uint8List.fromList([_magic, to.code | 0x80, status.index, to.seq & 0xff, to.seq >> 8, total & 0xff, total >> 8, ...data]);
}

enum Op {
  hello(0x01),
  read(0x03),
  write(0x04),
  setLang(0x07),
  ask(0x09),
  alert(0x0b),
  confirm(0x0c),
  report(0x0d),
  questions(0x0e),
  updateBegin(0x10),
  updateData(0x11),
  updateEnd(0x12);

  const Op(this.code);
  final int code;
}

/// hl::Result in firmware/household/core/hl_base.h, in the same order.
enum Status {
  ok('OK'),
  duplicate('DUPLICATE'),
  incomplete('INCOMPLETE'),
  malformed('MALFORMED'),
  unsupported('UNSUPPORTED'),
  tooLarge('TOO_LARGE'),
  unknownKey('UNKNOWN_KEY'),
  badSignature('BAD_SIGNATURE'),
  keyNotValid('KEY_NOT_VALID'),
  expired('EXPIRED'),
  outOfScope('OUT_OF_SCOPE'),
  rollback('ROLLBACK'),
  notAuthorized('NOT_AUTHORIZED'),
  badTag('BAD_TAG'),
  rateLimited('RATE_LIMITED'),
  notProvisioned('NOT_PROVISIONED'),
  storage('STORAGE'),
  internal('INTERNAL');

  const Status(this.label);

  /// The unit's own name for it, shown when the unit refuses something.
  final String label;

  static Status of(int code) => code < values.length ? values[code] : internal;
}

final class Request {
  const Request(this.op, this.code, this.seq, this.total, this.data);
  final Op? op;
  final int code;
  final int seq;
  final int total;
  final Uint8List data;
}

final class Reply {
  const Reply(this.op, this.status, this.seq, this.total, this.data);
  final int op;
  final Status status;
  final int seq;
  final int total;
  final Uint8List data;
}

/// What a unit says about itself.
final class UnitInfo {
  const UnitInfo({
    required this.activated,
    required this.router,
    required this.reports,
    required this.testKeys,
    required this.unitId,
    required this.version,
    required this.language,
    required this.versionFloor,
    required this.board,
  });

  final bool activated;
  final bool router;

  /// Knows [Op.confirm], [Op.report] and [Op.questions]. Firmware before 0.0.4 does not.
  final bool reports;

  /// The unit trusts the published test keys: anybody can sign an alert for it.
  final bool testKeys;
  final int unitId;
  final Version version;
  final String language;

  /// The highest version ever installed. The unit refuses this one and everything below.
  final Version versionFloor;
  final String board;

  static UnitInfo? parse(Uint8List d) {
    if (d.length < 19) return null;
    return UnitInfo(
      activated: d[0] & 1 != 0,
      router: d[0] & 8 != 0,
      reports: d[0] & 16 != 0,
      testKeys: d[0] & 0x80 != 0,
      unitId: d.u32(1),
      version: Version.unpack(d.u32(5)),
      language: _ascii(d, 9, 11),
      versionFloor: Version.unpack(d.u32(15)),
      board: _ascii(d, 19),
    );
  }
}

enum Severity { info, warning, danger }

/// The alert on the unit's screen. The unit has verified its signature; the app cannot and does not.
final class UnitAlert {
  const UnitAlert({
    required this.id,
    required this.severity,
    required this.expired,
    required this.original,
    this.confirmed = false,
    this.known = false,
    required this.issuedAt,
    required this.expiresAt,
    required this.language,
    required this.text,
  });

  final int id;
  final Severity severity;
  final bool expired;

  /// No translation into the unit's language was sent, so this is the original text.
  final bool original;

  /// Somebody has confirmed that he has read it, here or on the unit.
  final bool confirmed;

  /// The crisis centre knows about the confirmation.
  final bool known;
  final DateTime issuedAt;
  final DateTime expiresAt;
  final String language;
  final String text;

  static UnitAlert? parse(Uint8List d) {
    if (d.length < 16) return null;
    return UnitAlert(
      id: d.u32(0),
      // An unknown level is shown as the highest one, never as less than it is.
      severity: switch (d[4]) {
        1 => Severity.info,
        2 => Severity.warning,
        _ => Severity.danger,
      },
      expired: d[5] & 1 != 0,
      original: d[5] & 2 != 0,
      confirmed: d[5] & 4 != 0,
      known: d[5] & 8 != 0,
      issuedAt: _time(d.u32(6)),
      expiresAt: _time(d.u32(10)),
      language: _ascii(d, 14, 16),
      text: utf8.decode(Uint8List.sublistView(d, 16), allowMalformed: true),
    );
  }

  static DateTime _time(int seconds) => DateTime.fromMillisecondsSinceEpoch(seconds * 1000, isUtc: true);

  @override
  bool operator ==(Object other) =>
      other is UnitAlert &&
      (id, severity, expired, original, confirmed, known, issuedAt, expiresAt, language, text) ==
          (
            other.id,
            other.severity,
            other.expired,
            other.original,
            other.confirmed,
            other.known,
            other.issuedAt,
            other.expiresAt,
            other.language,
            other.text,
          );

  @override
  int get hashCode => Object.hash(id, severity, expired, original, confirmed, known, issuedAt, expiresAt, language, text);
}

/// What the unit reports to the crisis centre about itself: only when. Times are from now.
final class UnitReport {
  const UnitReport({required this.on, required this.received, this.sentAgo, this.next});

  /// The crisis centre can switch the reports off.
  final bool on;

  /// The crisis centre has confirmed the last one.
  final bool received;

  /// Null when the unit has sent none since its start.
  final Duration? sentAgo;
  final Duration? next;

  static UnitReport? parse(Uint8List d) {
    if (d.length < 9) return null;
    Duration? time(int at) => d.u32(at) == 0xffffffff ? null : Duration(seconds: d.u32(at));
    return UnitReport(on: d[0] & 1 != 0, received: d[0] & 2 != 0, sentAgo: time(1), next: time(5));
  }
}

/// The unit's numbers for them, in the order of what happens to a question.
enum QuestionState {
  waiting(1),
  sent(2),
  arrived(4),
  answered(3);

  const QuestionState(this.code);
  final int code;
}

/// A question the unit has taken over. Its text stays with whoever has written it.
final class UnitQuestion {
  const UnitQuestion(this.id, this.state);
  final int id;
  final QuestionState state;

  /// The newest first. A state that this app does not know counts as sent.
  static List<UnitQuestion> parse(Uint8List d) => [
    for (var i = 0; i + 5 <= d.length; i += 5)
      UnitQuestion(d.u32(i), QuestionState.values.where((s) => s.code == d[i + 4]).firstOrNull ?? QuestionState.sent),
  ];
}

String _ascii(Uint8List d, int from, [int? to]) => ascii.decode(Uint8List.sublistView(d, from, to), allowInvalid: true);
