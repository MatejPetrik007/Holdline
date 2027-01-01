// SPDX-License-Identifier: GPL-3.0-only
import 'dart:async';
import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'local_link.dart';
import 'release.dart';
import 'unit_client.dart';
import 'version.dart';
import 'wire.dart';

/// What a real unit keeps in flash, so that it survives the restart after an update.
final class DemoFlash {
  String language = 'cs';
  Version version = const Version(1, 0, 0);
  int _askedAt = 0;
  int _confirmedAt = 0;
}

/// A pretend unit inside the app, to look around without hardware. It answers the same messages as a real one, but it has
/// no radio, verifies nothing and its alert is made up. The app marks everything from it as a demo.
final class DemoUnit implements UnitPort {
  DemoUnit(this._flash, {this.pace = const Duration(milliseconds: 4), this.now = DateTime.now});

  final DemoFlash _flash;
  final Duration pace;

  /// Its clock. Tests let time pass faster.
  final DateTime Function() now;
  final _incoming = StreamController<Uint8List>();
  Uint8List _download = Uint8List(0);
  int _received = 0;
  bool _updated = false;

  static const _node = 0x51a7de30;
  static const _board = 'heltec-wireless-paper';
  static const _readSize = 226;
  static const _imageSize = 260000;
  static const _newVersion = Version(1, 1, 0);
  static const _texts = {
    'cs': 'Ukázka: Voda z vodovodu není pitná. Používejte balenou vodu, cisterna stojí na náměstí.',
    'pl': 'Przykład: Woda z kranu nie nadaje się do picia. Używaj wody butelkowanej, cysterna stoi na rynku.',
    'en': 'Example: Tap water is not safe to drink. Use bottled water; a water tanker is on the main square.',
  };

  /// The update a demo unit offers.
  static Firmware firmware() {
    final random = Random(1);
    final image = Uint8List.fromList(List.generate(_imageSize, (_) => random.nextInt(256)));
    return Firmware.demo(
      Release(board: _board, version: _newVersion, versionText: '$_newVersion', size: image.length, sha512: Firmware.hashOf(image)),
      image,
    );
  }

  @override
  Stream<Uint8List> get incoming => _incoming.stream;

  @override
  void poll() {}

  @override
  Future<void> hurry(bool on) async {}

  @override
  void close() => unawaited(_incoming.close());

  void _say(Uint8List fromRadio) {
    if (!_incoming.isClosed) _incoming.add(fromRadio);
  }

  @override
  Future<void> send(Uint8List toRadio) async {
    await Future<void>.delayed(pace);
    if (_incoming.isClosed) throw const Disconnected();
    final message = Wire.parseToRadio(toRadio);
    if (message?.nonce case final nonce?) {
      _say(Wire.myInfo(_node));
      _say(Wire.configComplete(nonce));
    }
    final request = message?.packet == null ? null : LocalLink.parseRequest(message!.packet!.payload);
    if (request == null) return;
    _say(Wire.packetFrom(_node, _answer(request)));
    if (request.op == Op.updateEnd && _updated) {
      // The restart.
      Timer(const Duration(milliseconds: 600), () {
        _flash.version = _newVersion;
        close();
      });
    }
  }

  /// The make-believe crisis centre needs a few seconds for everything.
  static bool _arrived(int sentAt, int now) => sentAt != 0 && now - sentAt >= 8;

  Uint8List _answer(Request r) {
    final now = this.now().millisecondsSinceEpoch ~/ 1000;
    switch (r.op) {
      case Op.hello:
        final version = le32(_flash.version.packed);
        return LocalLink.reply(
          r,
          Status.ok,
          data: [
            0x17,
            ...le32(0xde300001),
            ...version,
            ...ascii.encode(_flash.language),
            ...le32(_node),
            ...version,
            ...ascii.encode(_board),
          ],
        );
      case Op.alert:
        _download = Uint8List.fromList([
          ...le32(7),
          Severity.warning.index + 1,
          (_flash._confirmedAt != 0 ? 4 : 0) | (_arrived(_flash._confirmedAt, now) ? 8 : 0),
          ...le32(now - 1500),
          ...le32(now + 6 * 3600),
          ...ascii.encode(_flash.language),
          ...utf8.encode(_texts[_flash.language]!),
        ]);
        return LocalLink.reply(r, Status.ok, total: (_download.length + _readSize - 1) ~/ _readSize);
      case Op.read:
        final from = r.seq * _readSize;
        if (from >= _download.length) return LocalLink.reply(r, Status.malformed);
        return LocalLink.reply(r, Status.ok, data: Uint8List.sublistView(_download, from, min(from + _readSize, _download.length)));
      case Op.setLang:
        final code = ascii.decode(r.data, allowInvalid: true);
        if (!_texts.containsKey(code)) return LocalLink.reply(r, Status.malformed);
        _flash.language = code;
        return LocalLink.reply(r, Status.ok);
      case Op.ask:
        final wait = _flash._askedAt + 600 - now;
        if (wait > 0) return LocalLink.reply(r, Status.rateLimited, data: le32(wait));
        _flash._askedAt = now;
        return LocalLink.reply(r, Status.ok, data: le32(0));
      case Op.confirm:
        if (_flash._confirmedAt == 0) _flash._confirmedAt = now;
        return LocalLink.reply(r, Status.ok);
      case Op.report:
        return LocalLink.reply(r, Status.ok, data: [3, ...le32(5 * 3600), ...le32(19 * 3600)]);
      case Op.questions:
        final asked = _flash._askedAt;
        final state = _arrived(asked, now)
            ? QuestionState.arrived
            : now - asked >= 3
            ? QuestionState.sent
            : QuestionState.waiting;
        return LocalLink.reply(r, Status.ok, data: asked == 0 ? const [] : [...le32(1), state.code]);
      case Op.updateBegin:
        _received = 0;
        return LocalLink.reply(r, Status.ok);
      case Op.updateData:
        _received += r.data.length;
        return LocalLink.reply(r, Status.ok);
      case Op.updateEnd:
        _updated = _received == _imageSize;
        return LocalLink.reply(r, _updated ? Status.ok : Status.badSignature);
      case Op.write:
        return LocalLink.reply(r, Status.ok);
      case null:
        return LocalLink.reply(r, Status.unsupported);
    }
  }
}
