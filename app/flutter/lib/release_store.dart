// SPDX-License-Identifier: GPL-3.0-only
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:isolate';
import 'dart:typed_data';

import 'package:holdline_core/holdline_core.dart';

/// Reads one file of the website. Throws [IOException] when it cannot, or when the file is larger than [limit].
typedef Fetch = Future<Uint8List> Function(String path, int limit);

/// Signed releases from the website. What has been downloaded once stays on the phone and works without the internet.
class ReleaseStore {
  ReleaseStore({required Future<Directory> Function() folder, required this.keys, this.fetch = fromWebsite})
    : _folder = (() async => Directory('${(await folder()).path}/releases'));

  static const _files = ['manifest.json', 'manifest.sig', 'firmware.bin'];

  final Future<Directory> Function() _folder;
  final Future<PublisherKeys> Function() keys;
  final Fetch fetch;

  Future<List<Release>> list() async {
    final saved = File('${(await _folder()).path}/releases.json');
    try {
      final json = await fetch('releases.json', 4 << 20);
      final releases = _parse(json);
      if (releases == null) throw const HttpException('releases.json: not a list');
      await _keep(() => _replace(saved, json));
      return releases;
    } on IOException {
      if (!await saved.exists()) rethrow;
      return _parse(await saved.readAsBytes()) ?? const [];
    }
  }

  static List<Release>? _parse(Uint8List json) => Release.tryList(utf8.decode(json, allowMalformed: true));

  /// Throws [IOException] without the internet and [BadFirmware] when the files are not what the publisher signed.
  Future<Firmware> download(Release release) async {
    final folder = await _folder();
    final mine = Directory('${folder.path}/${release.sha512}');
    try {
      return await _verify(release, [for (final name in _files) await File('${mine.path}/$name').readAsBytes()]);
    } on IOException {
      // Not there yet.
    } on BadFirmware {
      // Damaged on the phone: once more from the website.
    }
    final files = await Future.wait([
      for (final name in _files) fetch('${release.path}/$name', name == 'firmware.bin' ? release.size : 64 << 10),
    ]);
    final firmware = await _verify(release, files);
    await _keep(() async {
      if (await folder.exists()) {
        await for (final old in folder.list()) {
          if (old is Directory) await old.delete(recursive: true);
        }
      }
      for (final (i, name) in _files.indexed) {
        await _replace(File('${mine.path}/$name'), files[i]);
      }
    });
    return firmware;
  }

  /// Beside the screen, which would stand still meanwhile.
  Future<Firmware> _verify(Release release, List<Uint8List> files) async {
    final pinned = await keys();
    final firmware = await Isolate.run(() => Firmware.verify(manifest: files[0], signature: files[1], image: files[2], keys: pinned));
    // The list on the website is not signed; the manifest is. They have to speak of the same release.
    if (firmware.release.board != release.board || firmware.release.version != release.version) {
      throw const BadFirmware('the manifest is for another release');
    }
    return firmware;
  }

  /// A phone without free space has no copy for later, but it can use what it has just loaded.
  static Future<void> _keep(Future<void> Function() save) async {
    try {
      await save();
    } on IOException {
      // The next time it is loaded again.
    }
  }

  static Future<void> _replace(File file, Uint8List bytes) async {
    await file.parent.create(recursive: true);
    final part = File('${file.path}.part');
    await part.writeAsBytes(bytes, flush: true);
    await part.rename(file.path);
  }

  static Future<Uint8List> fromWebsite(String path, int limit) async {
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 15);
    try {
      final response = await (await client.getUrl(Uri.parse('https://holdline.cz/$path'))).close().timeout(const Duration(seconds: 30));
      if (response.statusCode != HttpStatus.ok) throw HttpException('$path: HTTP ${response.statusCode}');
      final all = BytesBuilder(copy: false);
      await for (final part in response.timeout(const Duration(seconds: 30))) {
        all.add(part);
        if (all.length > limit) throw HttpException('$path is too large');
      }
      return all.takeBytes();
    } on TimeoutException {
      throw HttpException('$path: no answer');
    } finally {
      client.close(force: true);
    }
  }
}
