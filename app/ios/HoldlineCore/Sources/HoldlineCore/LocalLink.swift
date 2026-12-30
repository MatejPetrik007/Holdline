// SPDX-License-Identifier: GPL-3.0-only
import Foundation

/// The frames between a unit and its paired phone (firmware/protocol/README.md, "Local link").
///
///     request:  A1 | op      | seq u16 | total u16 | data (at most 227 B)
///     reply:    A1 | op|0x80 | status  | seq u16   | total u16 | data (at most 226 B)
enum LocalLink {
    static let magic: UInt8 = 0xa1
    static let maxData = 227
    static let header = 6
    static let replyHeader = 7

    static func request(_ op: Op, seq: Int = 0, total: Int = 0, data: Data = Data()) -> Data {
        precondition(data.count <= maxData)
        return Data([magic, op.rawValue, UInt8(seq & 0xff), UInt8(seq >> 8 & 0xff), UInt8(total & 0xff), UInt8(total >> 8 & 0xff)]) + data
    }

    static func parseReply(_ b: Data) -> Reply? {
        guard b.count >= replyHeader, b.u8(0) == magic, b.u8(1) & 0x80 != 0 else { return nil }
        return Reply(op: b.u8(1) & 0x7f, status: Status(rawValue: b.u8(2)) ?? .internalError, seq: b.u16(3), total: b.u16(5), data: b.part(replyHeader, b.count))
    }

    /// For ``DemoUnit``: the unit's side of the link.
    struct Request {
        let code: UInt8, seq: Int, total: Int, data: Data
        var op: Op? { Op(rawValue: code) }
    }

    static func parseRequest(_ b: Data) -> Request? {
        guard b.count >= header, b.u8(0) == magic else { return nil }
        return Request(code: b.u8(1), seq: b.u16(2), total: b.u16(4), data: b.part(header, b.count))
    }

    static func reply(to r: Request, _ status: Status, total: Int = 0, data: Data = Data()) -> Data {
        Data([magic, r.code | 0x80, status.rawValue, UInt8(r.seq & 0xff), UInt8(r.seq >> 8 & 0xff), UInt8(total & 0xff), UInt8(total >> 8 & 0xff)]) + data
    }
}

public enum Op: UInt8, Sendable {
    case hello = 0x01, read = 0x03, write = 0x04, setLanguage = 0x07, ask = 0x09, alert = 0x0b
    case confirm = 0x0c, report = 0x0d, questions = 0x0e
    case updateBegin = 0x10, updateData = 0x11, updateEnd = 0x12
}

/// hl::Result in firmware/household/core/hl_base.h, in the same order.
public enum Status: UInt8, Sendable {
    case ok = 0, duplicate, incomplete, malformed, unsupported, tooLarge, unknownKey, badSignature, keyNotValid, expired
    case outOfScope, rollback, notAuthorized, badTag, rateLimited, notProvisioned, storage, internalError
}

struct Reply: Sendable {
    let op: UInt8, status: Status, seq: Int, total: Int, data: Data
}

/// What a unit says about itself.
public struct UnitInfo: Equatable, Sendable {
    public var activated: Bool
    public var router: Bool
    /// Knows ``Op/confirm``, ``Op/report`` and ``Op/questions``. Firmware before 0.0.4 does not.
    public var reports: Bool
    /// The unit trusts the published test keys: anybody can sign an alert for it.
    public var testKeys: Bool
    public var unitID: UInt32
    public var version: Version
    public var language: String
    /// The highest version ever installed. The unit refuses this one and everything below.
    public var versionFloor: Version
    public var board: String

    init(activated: Bool, router: Bool, reports: Bool, testKeys: Bool, unitID: UInt32, version: Version, language: String, versionFloor: Version, board: String) {
        self.activated = activated
        self.router = router
        self.reports = reports
        self.testKeys = testKeys
        self.unitID = unitID
        self.version = version
        self.language = language
        self.versionFloor = versionFloor
        self.board = board
    }

    init?(_ d: Data) {
        guard d.count >= 19 else { return nil }
        let flags = d.u8(0)
        self.init(
            activated: flags & 1 != 0, router: flags & 8 != 0, reports: flags & 16 != 0, testKeys: flags & 0x80 != 0, unitID: d.u32(1),
            version: Version(packed: d.u32(5)), language: String(decoding: d.part(9, 11), as: UTF8.self),
            versionFloor: Version(packed: d.u32(15)), board: String(decoding: d.part(19, d.count), as: UTF8.self))
    }
}

public enum Severity: Sendable { case info, warning, danger }

/// The alert on the unit's screen. The unit has verified its signature; the app cannot and does not.
public struct UnitAlert: Equatable, Sendable {
    public let id: UInt32
    public let severity: Severity
    public let expired: Bool
    /// No translation into the unit's language was sent, so this is the original text.
    public let original: Bool
    /// Somebody has confirmed that he has read it, here or on the unit.
    public let confirmed: Bool
    /// The crisis centre knows about the confirmation.
    public let known: Bool
    public let issuedAt: Date
    public let expiresAt: Date
    public let language: String
    public let text: String

    init?(_ d: Data) {
        guard d.count >= 16 else { return nil }
        id = d.u32(0)
        // An unknown level is shown as the highest one, never as less than it is.
        severity = switch d.u8(4) { case 1: .info; case 2: .warning; default: .danger }
        expired = d.u8(5) & 1 != 0
        original = d.u8(5) & 2 != 0
        confirmed = d.u8(5) & 4 != 0
        known = d.u8(5) & 8 != 0
        issuedAt = Date(timeIntervalSince1970: TimeInterval(d.u32(6)))
        expiresAt = Date(timeIntervalSince1970: TimeInterval(d.u32(10)))
        language = String(decoding: d.part(14, 16), as: UTF8.self)
        text = String(decoding: d.part(16, d.count), as: UTF8.self)
    }
}

/// What the unit reports to the crisis centre about itself: only when. Times are from now.
public struct UnitReport: Equatable, Sendable {
    /// The crisis centre can switch the reports off.
    public let on: Bool
    /// The crisis centre has confirmed the last one.
    public let received: Bool
    /// Nil when the unit has sent none since its start.
    public let sentAgo: TimeInterval?
    public let next: TimeInterval?

    init?(_ d: Data) {
        guard d.count >= 9 else { return nil }
        func time(_ seconds: UInt32) -> TimeInterval? { seconds == .max ? nil : TimeInterval(seconds) }
        on = d.u8(0) & 1 != 0
        received = d.u8(0) & 2 != 0
        sentAgo = time(d.u32(1))
        next = time(d.u32(5))
    }
}

/// The unit's numbers for them, in the order of what happens to a question.
public enum QuestionState: UInt8, Sendable { case waiting = 1, sent = 2, arrived = 4, answered = 3 }

/// A question the unit has taken over. Its text stays with whoever has written it.
public struct UnitQuestion: Equatable, Sendable {
    public let id: UInt32
    public let state: QuestionState

    /// The newest first. A state that this app does not know counts as sent.
    static func list(_ d: Data) -> [UnitQuestion] {
        (0..<d.count / 5).map { UnitQuestion(id: d.u32(5 * $0), state: QuestionState(rawValue: d.u8(5 * $0 + 4)) ?? .sent) }
    }
}
