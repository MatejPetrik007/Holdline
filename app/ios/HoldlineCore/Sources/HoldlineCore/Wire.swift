// SPDX-License-Identifier: GPL-3.0-only
import Foundation

/// The Meshtastic port number that Holdline uses (firmware/household/core/hl_base.h, kPortNum).
public let holdlinePort = 300

/// What the app cares about in a FromRadio message.
public enum FromRadio: Equatable, Sendable {
    case myNode(UInt32)
    case configComplete(UInt32)
    case packet(from: UInt32, port: Int, payload: Data)
    /// The unit has something new to say, for example an alert. Its text is not used: any part of Meshtastic may send one.
    case notification
    case other
}

/// The few Meshtastic protobuf messages the app needs, by hand: ToRadio, FromRadio, MeshPacket, Data.
/// Checked against the official definitions in app/testdata/meshtastic-wire.json.
public enum Wire {
    public static func wantConfig(_ nonce: UInt32) -> Data {
        var w = Writer()
        w.varint(3, UInt64(nonce))
        return w.out
    }

    /// A packet for the unit itself. A unit drops a packet whose id it has just seen, so every packet needs its own.
    public static func packet(to: UInt32, id: UInt32, payload: Data) -> Data {
        var data = Writer()
        data.varint(1, UInt64(holdlinePort))
        data.bytes(2, payload)
        var packet = Writer()
        packet.fixed32(2, to)
        packet.bytes(4, data.out)
        packet.fixed32(6, id)
        var message = Writer()
        message.bytes(1, packet.out)
        return message.out
    }

    /// Nil when the bytes are not a well-formed message.
    public static func parse(_ message: Data) -> FromRadio? {
        guard let fields = fields(message) else { return nil }
        var out = FromRadio.other
        for f in fields {
            switch (f.number, f.value) {
            case (2, .bytes(let b)):
                guard let p = parsePacket(b) else { return nil }
                out = p
            case (3, .bytes(let b)):
                guard let inner = Self.fields(b) else { return nil }
                out = .myNode(inner.last { $0.number == 1 }?.value.number32 ?? 0)
            case (7, .number(let n)): out = .configComplete(UInt32(truncatingIfNeeded: n))
            case (16, .bytes): out = .notification
            default: break
            }
        }
        return out
    }

    static func parsePacket(_ message: Data) -> FromRadio? {
        guard let fields = fields(message) else { return nil }
        var from: UInt32 = 0, port = 0, payload = Data()
        for f in fields {
            switch (f.number, f.value) {
            case (1, .number(let n)): from = UInt32(truncatingIfNeeded: n)
            case (4, .bytes(let b)):
                guard let inner = Self.fields(b) else { return nil }
                for d in inner {
                    switch (d.number, d.value) {
                    case (1, .number(let n)): port = Int(truncatingIfNeeded: n)
                    case (2, .bytes(let p)): payload = p
                    default: break
                    }
                }
            default: break
            }
        }
        return .packet(from: from, port: port, payload: payload)
    }

    enum Value {
        case number(UInt64), bytes(Data)
        var number32: UInt32? { if case .number(let n) = self { UInt32(truncatingIfNeeded: n) } else { nil } }
    }

    static func fields(_ message: Data) -> [(number: Int, value: Value)]? {
        let b = [UInt8](message)
        var at = 0
        var out: [(number: Int, value: Value)] = []
        func varint() -> UInt64? {
            var v: UInt64 = 0
            for shift in stride(from: 0, to: 64, by: 7) {
                guard at < b.count else { return nil }
                let x = b[at]
                at += 1
                v |= UInt64(x & 0x7f) << UInt64(shift)
                if x & 0x80 == 0 { return v }
            }
            return nil
        }
        func take(_ n: UInt64) -> Data? {
            guard n <= UInt64(b.count - at) else { return nil }
            defer { at += Int(n) }
            return Data(b[at..<at + Int(n)])
        }
        while at < b.count {
            guard let key = varint() else { return nil }
            let value: Value
            switch key & 7 {
            case 0:
                guard let n = varint() else { return nil }
                value = .number(n)
            case 1:
                guard take(8) != nil else { return nil }
                value = .number(0)
            case 2:
                guard let n = varint(), let d = take(n) else { return nil }
                value = .bytes(d)
            case 5:
                guard let d = take(4) else { return nil }
                value = .number(UInt64(d.u32(0)))
            default: return nil
            }
            out.append((Int(truncatingIfNeeded: key >> 3), value))
        }
        return out
    }

    struct Writer {
        var out = Data()
        mutating func raw(_ value: UInt64) {
            var v = value
            while v >= 0x80 {
                out.append(UInt8(v & 0x7f) | 0x80)
                v >>= 7
            }
            out.append(UInt8(v))
        }
        mutating func varint(_ field: UInt64, _ value: UInt64) { raw(field << 3); raw(value) }
        mutating func fixed32(_ field: UInt64, _ value: UInt32) { raw(field << 3 | 5); out.append(value.le) }
        mutating func bytes(_ field: UInt64, _ value: Data) { raw(field << 3 | 2); raw(UInt64(value.count)); out.append(value) }
    }
}

extension UInt32 {
    var le: Data { withUnsafeBytes(of: littleEndian) { Data($0) } }
}

extension Data {
    /// Offsets count from the start, also in a slice.
    func u8(_ at: Int) -> UInt8 { self[startIndex + at] }
    func u16(_ at: Int) -> Int { Int(u8(at)) | Int(u8(at + 1)) << 8 }
    func u32(_ at: Int) -> UInt32 { UInt32(u16(at)) | UInt32(u16(at + 2)) << 16 }
    func part(_ from: Int, _ to: Int) -> Data { Data(self[startIndex + from..<startIndex + to]) }
}
