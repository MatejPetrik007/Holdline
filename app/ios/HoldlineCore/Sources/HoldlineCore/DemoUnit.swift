// SPDX-License-Identifier: GPL-3.0-only
import Foundation

/// A pretend unit inside the app, to look around without hardware. It answers the same messages as a real one, but it has
/// no radio, verifies nothing and its alert is made up. The app marks everything from it as a demo.
public final class DemoUnit: UnitPort, @unchecked Sendable {
    /// What a real unit keeps in flash, so that it survives the restart after an update.
    public final class Flash: @unchecked Sendable {
        var language = "cs"
        var version = Version(1, 0, 0)
        var askedAt: Date?
        var confirmedAt: Date?
        public init() {}
    }

    public let incoming: AsyncStream<Data>
    private let out: AsyncStream<Data>.Continuation
    private let flash: Flash
    private let pace: Duration
    /// Its clock. Tests let time pass faster.
    private let now: @Sendable () -> Date
    // Touched only by the one client, which sends one message after the other.
    private var download = Data()
    private var received = 0
    private var next: Version?

    public init(flash: Flash, pace: Duration = .milliseconds(4), now: @escaping @Sendable () -> Date = { Date() }) {
        (incoming, out) = AsyncStream.makeStream()
        self.flash = flash
        self.pace = pace
        self.now = now
    }

    public func poll() {}
    public func close() { out.finish() }

    public func send(_ toRadio: Data) async throws {
        try await Task.sleep(for: pace)
        guard let field = Wire.fields(toRadio)?.first else { return }
        switch (field.number, field.value) {
        case (3, .number(let nonce)): // want_config_id
            var info = Wire.Writer(), node = Wire.Writer(), complete = Wire.Writer()
            node.varint(1, UInt64(Self.node))
            info.bytes(3, node.out)
            complete.varint(7, nonce)
            out.yield(info.out)
            out.yield(complete.out)
        case (1, .bytes(let packet)):
            guard case .packet(_, _, let payload)? = Wire.parsePacket(packet), let request = LocalLink.parseRequest(payload) else { return }
            var data = Wire.Writer(), answer = Wire.Writer(), message = Wire.Writer()
            data.varint(1, UInt64(holdlinePort))
            data.bytes(2, self.answer(request))
            answer.fixed32(1, Self.node)
            answer.fixed32(2, Self.node)
            answer.bytes(4, data.out)
            message.bytes(2, answer.out)
            out.yield(message.out)
            if request.op == .updateEnd, let next {
                Task {
                    try? await Task.sleep(for: .milliseconds(600))
                    self.flash.version = next
                    self.out.finish()
                }
            }
        default: break
        }
    }

    /// Seconds since then, or nil when it has not happened. The make-believe crisis centre needs a few for everything.
    private func since(_ time: Date?) -> TimeInterval? { time.map { now().timeIntervalSince($0) } }
    private static let arrival: TimeInterval = 8

    private func answer(_ r: LocalLink.Request) -> Data {
        switch r.op {
        case .hello:
            let v = flash.version.packed.le
            return LocalLink.reply(to: r, .ok, data: Data([0x17]) + UInt32(0xde30_0001).le + v + Data(flash.language.utf8) + Self.node.le + v + Data(Self.board.utf8))
        case .alert:
            let time = UInt32(now().timeIntervalSince1970)
            let flags: UInt8 = since(flash.confirmedAt).map { $0 >= Self.arrival ? 12 : 4 } ?? 0
            download = UInt32(7).le + Data([2, flags]) + (time - 1500).le + (time + 6 * 3600).le + Data(flash.language.utf8)
            download += Data(Self.text[flash.language]!.utf8)
            return LocalLink.reply(to: r, .ok, total: (download.count + Self.read - 1) / Self.read)
        case .read:
            guard r.seq * Self.read < download.count else { return LocalLink.reply(to: r, .malformed) }
            return LocalLink.reply(to: r, .ok, data: download.part(r.seq * Self.read, min((r.seq + 1) * Self.read, download.count)))
        case .setLanguage:
            let code = String(decoding: r.data, as: UTF8.self)
            guard Self.text[code] != nil else { return LocalLink.reply(to: r, .malformed) }
            flash.language = code
            return LocalLink.reply(to: r, .ok)
        case .ask:
            if let asked = since(flash.askedAt), asked < 600 { return LocalLink.reply(to: r, .rateLimited, data: UInt32((600 - asked).rounded(.up)).le) }
            flash.askedAt = now()
            return LocalLink.reply(to: r, .ok, data: UInt32(0).le)
        case .confirm:
            if flash.confirmedAt == nil { flash.confirmedAt = now() }
            return LocalLink.reply(to: r, .ok)
        case .report:
            return LocalLink.reply(to: r, .ok, data: Data([3]) + UInt32(5 * 3600).le + UInt32(19 * 3600).le)
        case .questions:
            guard let asked = since(flash.askedAt) else { return LocalLink.reply(to: r, .ok) }
            let state: QuestionState = asked >= Self.arrival ? .arrived : asked >= 3 ? .sent : .waiting
            return LocalLink.reply(to: r, .ok, data: UInt32(1).le + Data([state.rawValue]))
        case .updateBegin:
            received = 0
            return LocalLink.reply(to: r, .ok)
        case .updateData:
            received += r.data.count
            return LocalLink.reply(to: r, .ok)
        case .updateEnd:
            guard received == Self.imageSize else { return LocalLink.reply(to: r, .badSignature) }
            next = Self.newVersion
            return LocalLink.reply(to: r, .ok)
        case .write: return LocalLink.reply(to: r, .ok)
        case nil: return LocalLink.reply(to: r, .unsupported)
        }
    }

    private static let node: UInt32 = 0x51a7_de30
    private static let board = "heltec-wireless-paper"
    private static let read = 226
    private static let imageSize = 260_000
    private static let newVersion = Version(1, 1, 0)
    private static let text = [
        "cs": "Ukázka: Voda z vodovodu není pitná. Používejte balenou vodu, cisterna stojí na náměstí.",
        "pl": "Przykład: Woda z kranu nie nadaje się do picia. Używaj wody butelkowanej, cysterna stoi na rynku.",
        "en": "Example: Tap water is not safe to drink. Use bottled water; a water tanker is on the main square.",
    ]

    /// The update a demo unit offers. Nobody has signed it, and a real unit refuses it.
    public static func firmware() -> Firmware {
        let image = Data((0..<imageSize).map { UInt8(truncatingIfNeeded: $0 &* 31) })
        let release = Release(board: board, version: newVersion, versionText: newVersion.description, size: image.count, sha512: Firmware.sha512(image))
        return Firmware(release: release, manifest: Data("{}".utf8), signature: Data("{}".utf8), image: image)
    }
}
