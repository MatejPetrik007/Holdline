// SPDX-License-Identifier: GPL-3.0-only
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:holdline/release_store.dart';
import 'package:holdline_core/holdline_core.dart';

/// With the files of the real website (site/).
void main() {
  const site = '../../site';
  late Directory phone;
  late bool online;
  late List<String> asked;
  late Uint8List Function(String path, Uint8List bytes) change;
  late ReleaseStore store;

  setUp(() async {
    phone = await Directory.systemTemp.createTemp('holdline');
    addTearDown(() => phone.delete(recursive: true));
    online = true;
    asked = [];
    change = (_, bytes) => bytes;
    store = ReleaseStore(
      folder: () async => phone,
      keys: () async => PublisherKeys.parse(await File('assets/pubkey.json').readAsString()),
      fetch: (path, limit) async {
        asked.add(path);
        if (!online) throw const SocketException('offline');
        final bytes = change(path, await File('$site/$path').readAsBytes());
        if (bytes.length > limit) throw HttpException('$path is too large');
        return bytes;
      },
    );
  });

  test('a release is downloaded once and stays on the phone', () async {
    final release = (await store.list()).first;
    final firmware = await store.download(release);
    expect(firmware.release.sha256, release.sha256);
    online = false;
    asked.clear();
    expect((await store.list()).first.sha256, release.sha256);
    expect((await store.download(release)).image, firmware.image);
    expect(asked, ['releases.json']);
  });

  test('without the internet and without a copy it says so', () async {
    final release = (await store.list()).first;
    online = false;
    await expectLater(store.download(release), throwsA(isA<IOException>()));
    await phone.delete(recursive: true);
    await phone.create();
    await expectLater(store.list(), throwsA(isA<IOException>()));
  });

  test('an error page is not a list without releases', () async {
    change = (_, _) => utf8.encode('<html>Bad gateway</html>');
    await expectLater(store.list(), throwsA(isA<IOException>()));
    // The copy from before stays and is used.
    change = (_, bytes) => bytes;
    final count = (await store.list()).length;
    change = (_, _) => utf8.encode('<html>Bad gateway</html>');
    expect(await store.list(), hasLength(count));
    online = false;
    expect(await store.list(), hasLength(count));
  });

  test('a phone that cannot keep a copy can still update', () async {
    // A file where the folder should be: every attempt to save fails, as without free space.
    await File('${phone.path}/full').create();
    final full = ReleaseStore(folder: () async => Directory('${phone.path}/full'), keys: store.keys, fetch: store.fetch);
    final release = (await full.list()).first;
    expect((await full.download(release)).release.sha256, release.sha256);
  });

  test('a copy on the phone has to be the promised release too', () async {
    final release = (await store.list()).first;
    await store.download(release);
    final renamed = Release(
      board: release.board,
      version: const Version(9, 9, 9),
      versionText: '9.9.9',
      size: release.size,
      sha256: release.sha256,
      path: release.path,
    );
    await expectLater(store.download(renamed), throwsA(isA<BadFirmware>()));
  });

  test('a copy that got damaged is downloaded again', () async {
    final release = (await store.list()).first;
    await store.download(release);
    final image = File('${phone.path}/releases/${release.sha256}/firmware.bin');
    await image.writeAsBytes((await image.readAsBytes())..[7] ^= 1);
    asked.clear();
    await store.download(release);
    expect(asked, hasLength(3));
  });

  test('a false download is refused and not kept', () async {
    final [release, other, ...] = await store.list();
    change = (path, bytes) => path.endsWith('.bin') ? (bytes..[1000] ^= 1) : bytes;
    await expectLater(store.download(release), throwsA(isA<BadFirmware>()));
    expect(Directory('${phone.path}/releases/${release.sha256}').existsSync(), isFalse);

    // Properly signed, but not what the list has promised.
    change = (_, bytes) => bytes;
    final swapped = Release(
      board: release.board,
      version: release.version,
      versionText: release.versionText,
      size: 8 << 20,
      sha256: release.sha256,
      path: other.path,
    );
    await expectLater(store.download(swapped), throwsA(isA<BadFirmware>()));
  });

  test('an older release makes room for the next one', () async {
    final [first, second, ...] = await store.list();
    await store.download(first);
    await store.download(second);
    final kept = Directory('${phone.path}/releases').listSync().whereType<Directory>().map((d) => d.uri.pathSegments.reversed.elementAt(1));
    expect(kept, [second.sha256]);
  });
}
