// SPDX-License-Identifier: GPL-3.0-only

/// hl::Version: "1.2.3", or "1.2.3-anything" for a pre-release, which sorts before 1.2.3.
final class Version implements Comparable<Version> {
  const Version(this.major, this.minor, this.patch, {this.preRelease = false});

  /// As the unit packs it: 10, 10, 11 and 1 bit.
  Version.unpack(int v) : major = v >> 22 & 1023, minor = v >> 12 & 1023, patch = v >> 1 & 2047, preRelease = v & 1 == 0;

  final int major;
  final int minor;
  final int patch;
  final bool preRelease;

  static final _format = RegExp(r'^(\d{1,5})\.(\d{1,5})\.(\d{1,5})(-.+)?$');

  /// Null as well for a version that does not fit into the unit's 32 bits: the unit refuses it.
  static Version? parse(String text) {
    final m = _format.firstMatch(text);
    if (m == null) return null;
    final v = Version(int.parse(m[1]!), int.parse(m[2]!), int.parse(m[3]!), preRelease: m[4] != null);
    return v.major <= 1023 && v.minor <= 1023 && v.patch <= 2047 ? v : null;
  }

  int get packed => major << 22 | minor << 12 | patch << 1 | (preRelease ? 0 : 1);

  @override
  int compareTo(Version other) => packed.compareTo(other.packed);

  bool operator >(Version other) => compareTo(other) > 0;

  @override
  bool operator ==(Object other) => other is Version && packed == other.packed;

  @override
  int get hashCode => packed;

  @override
  String toString() => '$major.$minor.$patch${preRelease ? '-dev' : ''}';
}
