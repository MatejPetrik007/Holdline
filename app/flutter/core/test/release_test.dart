// SPDX-License-Identifier: GPL-3.0-only
import 'dart:convert';
import 'dart:typed_data';

import 'package:holdline_core/holdline_core.dart';
import 'package:test/test.dart';

import 'support.dart';

void main() {
  final listing = inRepo('site/releases.json').readAsStringSync();
  final keys = PublisherKeys.parse(inRepo('site/pubkey.json').readAsStringSync());
  final releases = Release.list(listing);
  Uint8List file(Release r, String name) => inRepo('site/${r.path}/$name').readAsBytesSync();
  Release release(String version, [String board = 'heltec-wireless-paper']) =>
      Release(board: board, version: Version.parse(version)!, versionText: version, size: 1, sha512: '', path: 'releases/x');
  UnitInfo unit(String floor, {bool testKeys = false}) => UnitInfo(
    activated: true,
    router: false,
    reports: true,
    testKeys: testKeys,
    unitId: 1,
    version: Version.parse(floor)!,
    language: 'cs',
    versionFloor: Version.parse(floor)!,
    board: 'heltec-wireless-paper',
  );
  Matcher refuses(String part) => throwsA(isA<BadFirmware>().having((e) => e.message, 'message', contains(part)));

  test('accepts every release on the website that has a SHA-512', () async {
    expect(releases.length, greaterThanOrEqualTo(4));
    for (final r in releases) {
      final firmware = await Firmware.verify(
        manifest: file(r, 'manifest.json'),
        signature: file(r, 'manifest.sig'),
        image: file(r, 'firmware.bin'),
        keys: keys,
      );
      expect(firmware.release.sha512, r.sha512);
      expect(firmware.release.version, r.version);
      expect(firmware.release.board, r.board);
    }
  });

  test('refuses a release without a SHA-512', () async {
    Uint8List old(String name) => inRepo('site/releases/ci-bdfc733/heltec-wireless-paper/$name').readAsBytesSync();
    expect(releases.where((r) => r.path.contains('ci-bdfc733')), isEmpty);
    await expectLater(
      Firmware.verify(manifest: old('manifest.json'), signature: old('manifest.sig'), image: old('firmware.bin'), keys: keys),
      refuses('manifest'),
    );
  });

  test('refuses anything changed', () async {
    final r = releases.first;
    final manifest = file(r, 'manifest.json'), signature = file(r, 'manifest.sig'), image = file(r, 'firmware.bin');
    Uint8List flipped(Uint8List b, int at) => Uint8List.fromList(b)..[at] ^= 1;
    Future<Firmware> verify({Uint8List? m, Uint8List? s, Uint8List? i, PublisherKeys? k}) =>
        Firmware.verify(manifest: m ?? manifest, signature: s ?? signature, image: i ?? image, keys: k ?? keys);

    await verify();
    await expectLater(verify(m: flipped(manifest, 40)), refuses('Ed25519'));
    await expectLater(verify(i: flipped(image, 1000)), refuses('image'));
    await expectLater(verify(i: Uint8List.sublistView(image, 1)), refuses('image'));
    await expectLater(verify(s: utf8.encode('{}')), refuses('no Ed25519'));
    await expectLater(verify(s: utf8.encode('<html>')), refuses('no Ed25519'));

    // One good signature is not enough, whichever it is.
    final both = jsonDecode(utf8.decode(signature)) as Map<String, Object?>;
    for (final alg in ['Ed25519', 'ML-DSA-65']) {
      final good = both[alg]! as String;
      for (final at in [0, good.length ~/ 2, good.length - 1]) {
        final bad = good.replaceRange(at, at + 1, good[at] == '0' ? '1' : '0');
        await expectLater(verify(s: utf8.encode(jsonEncode({...both, alg: bad}))), refuses(alg), reason: '$alg, digit $at');
      }
      await expectLater(verify(s: utf8.encode(jsonEncode({...both, alg: good.substring(2)}))), refuses(alg));
      await expectLater(verify(s: utf8.encode(jsonEncode({...both}..remove(alg)))), refuses(alg));
    }
    // And the right signature by somebody else is none.
    await expectLater(
      verify(
        k: PublisherKeys(ed25519: keys.ed25519, mldsa65: flipped(keys.mldsa65, 100)),
      ),
      refuses('ML-DSA-65'),
    );
    await expectLater(
      verify(
        k: PublisherKeys(ed25519: flipped(keys.ed25519, 3), mldsa65: keys.mldsa65),
      ),
      refuses('Ed25519'),
    );
  });

  test('orders versions like the unit', () {
    final order = ['0.0.0-dev', '0.0.0', '0.0.1', '0.2.0', '0.10.0', '1.0.0-rc1', '1.0.0'].map((t) => Version.parse(t)!).toList();
    expect(
      [...order]
        ..shuffle()
        ..sort(),
      order,
    );
    for (final v in order) {
      expect(Version.unpack(v.packed), v);
    }
    for (final bad in ['1.0', '1.0.0-', '1024.0.0', '1.0.2048', '1.0.0\n']) {
      expect(Version.parse(bad), isNull, reason: bad);
    }
  });

  test('offers only what the unit would take', () {
    final all = [release('1.0.0'), release('1.2.0'), release('1.3.0-rc1'), release('2.0.0', 'diy-s3-eink')];
    expect(Release.newestFor(unit('1.0.0'), all)?.versionText, '1.2.0');
    expect(Release.newestFor(unit('1.0.0', testKeys: true), all)?.versionText, '1.3.0-rc1');
    expect(Release.newestFor(unit('1.2.0'), all), isNull); // the unit refuses the same version again
  });

  test('ignores bad entries', () {
    final good = jsonDecode(listing) as List<Object?>;
    expect(
      Release.list(
        jsonEncode([
          {'name': 'holdline'},
          3,
          null,
          ...good,
        ]),
      ),
      hasLength(releases.length),
    );
    expect(Release.list('<html>'), isEmpty);
    expect(Release.list('{}'), isEmpty);
    // No list at all is something else than an empty one.
    expect((Release.tryList('<html>'), Release.tryList('{}')), (null, null));
    expect(Release.tryList('[]'), isEmpty);
    expect(Release.list(listing.replaceAll('"releases/ci-', '"../releases/ci-')).where((r) => r.path.contains('..')), isEmpty);
    expect(Release.list(listing.replaceAll('"releases/ci-', '"releases/../ci-')).where((r) => r.path.contains('..')), isEmpty);
  });

  test('the app pins the publisher keys of the website', () {
    expect(inRepo('app/flutter/assets/pubkey.json').readAsStringSync(), inRepo('site/pubkey.json').readAsStringSync());
  });
}
