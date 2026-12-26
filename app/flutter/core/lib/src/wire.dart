// SPDX-License-Identifier: GPL-3.0-only
import 'dart:typed_data';

/// The Meshtastic port number that Holdline uses (firmware/household/core/hl_base.h, kPortNum).
const holdlinePort = 300;

/// What the app cares about in a FromRadio message.
sealed class FromRadio {
  const FromRadio();
}

final class MyNode extends FromRadio {
  const MyNode(this.node);
  final int node;
}

final class ConfigComplete extends FromRadio {
  const ConfigComplete(this.nonce);
  final int nonce;
}

final class RadioPacket extends FromRadio {
  const RadioPacket(this.from, this.port, this.payload);
  final int from;
  final int port;
  final Uint8List payload;
}

/// The unit has something new to say, for example an alert. Its text is not used: any part of Meshtastic may send one.
final class ClientNotification extends FromRadio {
  const ClientNotification();
}

final class OtherMessage extends FromRadio {
  const OtherMessage();
}

/// The few Meshtastic protobuf messages the app needs, by hand: ToRadio, FromRadio, MeshPacket, Data.
/// Checked against the official definitions in app/testdata/meshtastic-wire.json.
abstract final class Wire {
  static Uint8List wantConfig(int nonce) => (_Writer()..varint(3, nonce)).take();

  /// A packet for the unit itself. A unit drops a packet whose id it has just seen, so every packet needs its own.
  static Uint8List packet({required int to, required int id, required Uint8List payload}) {
    final data = _Writer()
      ..varint(1, holdlinePort)
      ..bytes(2, payload);
    final packet = _Writer()
      ..fixed32(2, to)
      ..bytes(4, data.take())
      ..fixed32(6, id);
    return (_Writer()..bytes(1, packet.take())).take();
  }

  /// Null when the bytes are not a well-formed message.
  static FromRadio? parse(Uint8List message) {
    try {
      FromRadio out = const OtherMessage();
      _forEachField(message, (field, value) {
        switch (field) {
          case 2:
            out = _packet(value.bytes);
          case 3:
            var node = 0;
            _forEachField(value.bytes, (f, v) {
              if (f == 1) node = v.number.toUnsigned(32);
            });
            out = MyNode(node);
          case 7:
            out = ConfigComplete(value.number.toUnsigned(32));
          case 16:
            out = const ClientNotification();
        }
      });
      return out;
    } on FormatException {
      return null;
    }
  }

  // The unit's side, for the demo unit and the tests.
  /// A handshake has a nonce, everything else the app sends is a packet.
  static ({int? nonce, RadioPacket? packet})? parseToRadio(Uint8List message) {
    try {
      int? nonce;
      RadioPacket? packet;
      _forEachField(message, (field, value) {
        switch (field) {
          case 1:
            packet = _packet(value.bytes);
          case 3:
            nonce = value.number.toUnsigned(32);
        }
      });
      return (nonce: nonce, packet: packet);
    } on FormatException {
      return null;
    }
  }

  static Uint8List myInfo(int node) => (_Writer()..bytes(3, (_Writer()..varint(1, node)).take())).take();
  static Uint8List configComplete(int nonce) => (_Writer()..varint(7, nonce)).take();
  static Uint8List notification() => (_Writer()..bytes(16, Uint8List(0))).take();
  static Uint8List packetFrom(int node, Uint8List payload) {
    final data = _Writer()
      ..varint(1, holdlinePort)
      ..bytes(2, payload);
    final packet = _Writer()
      ..fixed32(1, node)
      ..bytes(4, data.take());
    return (_Writer()..bytes(2, packet.take())).take();
  }

  static RadioPacket _packet(Uint8List message) {
    var from = 0, port = 0;
    var payload = Uint8List(0);
    _forEachField(message, (field, value) {
      switch (field) {
        case 1:
          from = value.number.toUnsigned(32);
        case 4:
          _forEachField(value.bytes, (f, v) {
            switch (f) {
              case 1:
                port = v.number;
              case 2:
                payload = v.bytes;
            }
          });
      }
    });
    return RadioPacket(from, port, payload);
  }
}

final class _Writer {
  final _out = BytesBuilder();

  void _varint(int value) {
    while (value >= 0x80) {
      _out.addByte(value & 0x7f | 0x80);
      value >>= 7;
    }
    _out.addByte(value);
  }

  void varint(int field, int value) {
    _varint(field << 3);
    _varint(value);
  }

  void fixed32(int field, int value) {
    _varint(field << 3 | 5);
    _out.add(le32(value));
  }

  void bytes(int field, Uint8List value) {
    _varint(field << 3 | 2);
    _varint(value.length);
    _out.add(value);
  }

  Uint8List take() => _out.takeBytes();
}

final class _Value {
  const _Value.number(this._number) : _bytes = null;
  const _Value.bytes(this._bytes) : _number = null;
  final int? _number;
  final Uint8List? _bytes;

  int get number => _number ?? (throw const FormatException('a number was expected'));
  Uint8List get bytes => _bytes ?? (throw const FormatException('bytes were expected'));
}

void _forEachField(Uint8List b, void Function(int field, _Value value) block) {
  var at = 0;
  int varint() {
    var v = 0;
    for (var shift = 0; shift < 64; shift += 7) {
      if (at >= b.length) break;
      final x = b[at++];
      v |= (x & 0x7f) << shift;
      if (x & 0x80 == 0) return v;
    }
    throw const FormatException('varint');
  }

  Uint8List take(int n) {
    if (n < 0 || n > b.length - at) throw const FormatException('length');
    return Uint8List.sublistView(b, at, at += n);
  }

  while (at < b.length) {
    final key = varint();
    final value = switch (key & 7) {
      0 => _Value.number(varint()),
      1 => _skip(take(8)),
      2 => _Value.bytes(take(varint())),
      5 => _Value.number(take(4).u32(0)),
      _ => throw const FormatException('wire type'),
    };
    block(key >>> 3, value);
  }
}

_Value _skip(Uint8List _) => const _Value.number(0);

Uint8List le32(int value) => Uint8List(4)..buffer.asByteData().setUint32(0, value, Endian.little);

extension LittleEndian on Uint8List {
  int u16(int at) => ByteData.sublistView(this).getUint16(at, Endian.little);
  int u32(int at) => ByteData.sublistView(this).getUint32(at, Endian.little);
}
