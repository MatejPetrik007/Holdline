// SPDX-License-Identifier: GPL-3.0-only
import 'dart:convert';
import 'dart:typed_data';

import 'package:crypto/crypto.dart' show sha512;
import 'package:cryptography/cryptography.dart' show KeyPairType, Signature, SimplePublicKey;
import 'package:cryptography/dart.dart' show DartEd25519;
import 'package:pqcrypto/pqcrypto.dart' show DilithiumParams, MlDsa;

import 'local_link.dart';
import 'version.dart';

/// One entry of releases.json on the website, or a manifest.
final class Release {
  const Release({
    required this.board,
    required this.version,
    required this.versionText,
    required this.size,
    required this.sha512,
    this.path = '',
    this.notes = const {},
  });

  final String board;
  final Version version;
  final String versionText;
  final int size;
  final String sha512;

  /// Where the three files are, relative to the site. Empty in a manifest.
  final String path;
  final Map<String, String> notes;

  /// Larger than any application partition of the boards.
  static const maxImage = 8 * 1024 * 1024;
  static final _path = RegExp(r'^releases/[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*$');
  static final _hash = RegExp(r'^[0-9a-f]{128}$');

  /// The unit's own rules (hl::checkInstallable).
  bool installableOn(UnitInfo unit) => board == unit.board && version > unit.versionFloor && (!version.preRelease || unit.testKeys);

  /// Entries that make no sense are left out: one bad entry must not hide the others.
  static List<Release> list(String json) => tryList(json) ?? const [];

  /// The same, but null when [json] is no list at all: an error page does not mean that there are no releases.
  static List<Release>? tryList(String json) {
    final Object? all;
    try {
      all = jsonDecode(json);
    } on FormatException {
      return null;
    }
    if (all is! List<Object?>) return null;
    return [
      for (final o in all)
        if (_of(o) case final release? when _path.hasMatch(release.path) && !release.path.split('/').contains('..')) release,
    ];
  }

  static Release? newestFor(UnitInfo unit, List<Release> releases) {
    Release? best;
    for (final r in releases) {
      if (r.installableOn(unit) && (best == null || r.version > best.version)) best = r;
    }
    return best;
  }

  static Release? _of(Object? o) {
    // The first file is the application image, as in hl::verifyManifest.
    if (o
        case {
          'name': 'holdline',
          'version': final String text,
          'board': final String board,
          'files': [{'size': final int size, 'sha512': final String hash}, ...],
        }
        when size >= 1 && size <= maxImage && _hash.hasMatch(hash)) {
      final version = Version.parse(text);
      if (version == null) return null;
      return Release(
        board: board,
        version: version,
        versionText: text,
        size: size,
        sha512: hash,
        path: switch (o['path']) {
          final String p => p,
          _ => '',
        },
        notes: switch (o['notes']) {
          final Map<String, Object?> notes => {
            for (final MapEntry(:key, :value) in notes.entries)
              if (value is String) key: value,
          },
          _ => const {},
        },
      );
    }
    return null;
  }
}

/// The two public keys that every release has to be signed with.
final class PublisherKeys {
  const PublisherKeys({required this.ed25519, required this.mldsa65});

  /// site/pubkey.json
  factory PublisherKeys.parse(String json) {
    final o = jsonDecode(json);
    Uint8List key(String name, int size) {
      final bytes = o is Map<String, Object?> ? hexOrNull(o[name]) : null;
      if (bytes == null || bytes.length != size) throw FormatException('no usable $name key');
      return bytes;
    }

    return PublisherKeys(ed25519: key('Ed25519', 32), mldsa65: key('ML-DSA-65', 1952));
  }

  final Uint8List ed25519;
  final Uint8List mldsa65;
}

/// The files are not what the publisher signed.
final class BadFirmware implements Exception {
  const BadFirmware(this.message);
  final String message;
  @override
  String toString() => 'BadFirmware: $message';
}

/// A downloaded release that has passed the same checks as on the website's Verify page.
final class Firmware {
  const Firmware._(this.release, this.manifest, this.signature, this.image);

  /// For the demo unit only: nobody has signed it, and a real unit refuses it.
  Firmware.demo(this.release, this.image) : manifest = utf8.encode('{}'), signature = utf8.encode('{}');

  final Release release;
  final Uint8List manifest;
  final Uint8List signature;
  final Uint8List image;

  /// The unit checks all of this again and does not trust the app. The check here is for the person: a damaged or
  /// false download shows up at once and not after ten minutes of Bluetooth.
  static Future<Firmware> verify({
    required Uint8List manifest,
    required Uint8List signature,
    required Uint8List image,
    required PublisherKeys keys,
  }) async {
    final signatures = _json(signature);
    Uint8List signatureOf(String alg) => hexOrNull(signatures?[alg]) ?? (throw BadFirmware('no $alg signature'));

    final ed = Signature(signatureOf('Ed25519'), publicKey: SimplePublicKey(keys.ed25519, type: KeyPairType.ed25519));
    if (ed.bytes.length != 64 || !await DartEd25519().verify(manifest, signature: ed)) {
      throw const BadFirmware('the Ed25519 signature is not valid');
    }
    if (!MlDsa.verify(keys.mldsa65, manifest, signatureOf('ML-DSA-65'), DilithiumParams.mlDsa65)) {
      throw const BadFirmware('the ML-DSA-65 signature is not valid');
    }

    // Authentic from here on.
    final release = Release._of(_json(manifest));
    if (release == null) throw const BadFirmware('the manifest cannot be read');
    if (image.length != release.size || hashOf(image) != release.sha512) {
      throw const BadFirmware('the image is not the one that was signed');
    }
    return Firmware._(release, manifest, signature, image);
  }

  static String hashOf(Uint8List bytes) => sha512.convert(bytes).toString();

  static Map<String, Object?>? _json(Uint8List bytes) {
    try {
      final o = jsonDecode(utf8.decode(bytes));
      return o is Map<String, Object?> ? o : null;
    } on FormatException {
      return null;
    }
  }
}

String toHex(List<int> bytes) => [for (final b in bytes) b.toRadixString(16).padLeft(2, '0')].join();

final _hex = RegExp(r'^([0-9a-f]{2})*$');

Uint8List? hexOrNull(Object? text) {
  if (text is! String || !_hex.hasMatch(text)) return null;
  return Uint8List.fromList([for (var i = 0; i < text.length; i += 2) int.parse(text.substring(i, i + 2), radix: 16)]);
}
