// SPDX-License-Identifier: GPL-3.0-only
import Foundation

/// A connection to a unit that carries whole ToRadio and FromRadio messages: Bluetooth, or ``DemoUnit``.
public protocol UnitPort: AnyObject, Sendable {
    /// FromRadio messages in the order in which the unit sent them. Finishes when the connection ends.
    var incoming: AsyncStream<Data> { get }
    func send(_ toRadio: Data) async throws
    /// Look for waiting messages now, without a notification from the unit.
    func poll()
    func close()
}

public enum UnitError: Error, Equatable {
    case disconnected
    /// Nil: no answer to the handshake.
    case noAnswer(Op?)
    case refused(Op, Status)
}

public enum AskResult: Equatable, Sendable {
    case accepted
    case wait(seconds: Int)
}

/// Talks to one connected unit, one request at a time.
public actor UnitClient {
    public static let maxQuestion = 200
    /// Meshtastic's "configuration only" nonce: the unit leaves out the list of nodes.
    private static let handshake: UInt32 = 69420
    /// The unit's Bluetooth queue holds three messages and drops the fourth without a word.
    private static let window = 3
    private static let poll = 2.0

    private let port: any UnitPort
    private var node: UInt32 = 0
    private var packetID = UInt32.random(in: 1...UInt32.max)
    private var configured = false
    private var ended = false
    private var replies: [Reply] = []
    /// Whoever waits for something to arrive; woken by every message and by the clock.
    private var waiter: CheckedContinuation<Void, Never>?
    private var waiterID = 0
    private var busy = false
    private var queue: [CheckedContinuation<Void, Never>] = []

    /// The unit has something new: ask for the alert again. Finishes when the connection ends.
    public nonisolated let news: AsyncStream<Void>
    private let newsIn: AsyncStream<Void>.Continuation

    public init(_ port: any UnitPort) {
        self.port = port
        (news, newsIn) = AsyncStream.makeStream(bufferingPolicy: .bufferingNewest(1))
        let incoming = port.incoming
        Task { [weak self] in
            for await message in incoming { await self?.dispatch(message) }
            await self?.finish()
        }
    }

    public nonisolated func close() { port.close() }

    public var isOpen: Bool { !ended }

    private func dispatch(_ message: Data) {
        switch Wire.parse(message) {
        case .myNode(let n): node = n
        case .configComplete(Self.handshake): configured = true
        case .notification: newsIn.yield()
        // Only the unit's own answers. What it heard on the radio arrives here too and is not verified.
        case .packet(let from, holdlinePort, let payload) where from == node:
            if let reply = LocalLink.parseReply(payload) { replies.append(reply) }
        default: return
        }
        wake()
    }

    private func finish() {
        ended = true
        newsIn.finish()
        wake()
    }

    // MARK: requests

    /// The Meshtastic handshake. A unit hands out no packets before it.
    public func open() async throws -> UnitInfo {
        try await port.send(Wire.wantConfig(Self.handshake))
        port.poll()
        try await wait(until: Date(timeIntervalSinceNow: 30), for: nil) { self.configured ? true : nil }
        return try await info()
    }

    public func info() async throws -> UnitInfo {
        let reply = try await one { try await self.exchange(.hello) }
        guard let info = UnitInfo(reply.data) else { throw UnitError.refused(.hello, .malformed) }
        return info
    }

    /// The alert on the unit's screen, or nil when there is none.
    public func alert() async throws -> UnitAlert? {
        try await one {
            let total = try await self.exchange(.alert).total
            if total == 0 { return nil }
            var all = Data()
            for i in 0..<total { all += try await self.exchange(.read, seq: i).data }
            guard let alert = UnitAlert(all) else { throw UnitError.refused(.alert, .malformed) }
            return alert
        }
    }

    /// Somebody has read this alert. The unit tells the crisis centre with its next report.
    public func confirm(_ alert: UnitAlert) async throws {
        _ = try await one { try await self.exchange(.confirm, data: alert.id.le) }
    }

    public func report() async throws -> UnitReport {
        let reply = try await one { try await self.exchange(.report) }
        guard let report = UnitReport(reply.data) else { throw UnitError.refused(.report, .malformed) }
        return report
    }

    /// What has become of the questions the unit has taken over, the newest first.
    public func questions() async throws -> [UnitQuestion] {
        let reply = try await one { try await self.exchange(.questions) }
        return UnitQuestion.list(reply.data)
    }

    public func setLanguage(_ code: String) async throws {
        _ = try await one { try await self.exchange(.setLanguage, data: Data(code.utf8)) }
    }

    /// Hands a question to the unit, which encrypts it for the crisis centre and sends it by radio.
    public func ask(category: UInt8, text: String) async throws -> AskResult {
        let bytes = Data(text.utf8)
        precondition((1...Self.maxQuestion).contains(bytes.count))
        return try await one {
            let reply = try await self.exchange(.ask, data: Data([category]) + bytes, accept: [.ok, .rateLimited])
            if reply.status == .rateLimited, reply.data.count >= 4 { return .wait(seconds: Int(reply.data.u32(0))) }
            return .accepted
        }
    }

    /// Sends a signed release. The unit checks both signatures before the first byte and the hash after the last;
    /// until then it keeps running what it runs. Afterwards it restarts and the connection ends.
    ///
    /// UPDATE_DATA carries no offset, so after a lost answer nobody knows whether the piece was written: this fails
    /// and the caller starts from the beginning.
    public func update(_ firmware: Firmware, progress: @escaping @Sendable (_ sent: Int, _ total: Int) -> Void) async throws {
        try await one {
            let head = firmware.manifest + firmware.signature
            let parts = Self.pieces(head.count)
            for i in 0..<parts { _ = try await self.exchange(.write, seq: i, total: parts, data: Self.piece(head, i)) }
            // The unit verifies a post-quantum signature and erases the flash before it answers.
            _ = try await self.exchange(.updateBegin, data: UInt32(firmware.manifest.count).le, timeout: 90)

            let image = firmware.image
            let total = Self.pieces(image.count)
            var sent = 0
            progress(0, image.count)
            for done in 0..<total {
                while sent < total, sent - done < Self.window {
                    try await self.transmit(.updateData, seq: sent & 0xffff, data: Self.piece(image, sent))
                    sent += 1
                }
                _ = try await self.answer(.updateData, seq: done & 0xffff, timeout: 20)
                progress(min((done + 1) * LocalLink.maxData, image.count), image.count)
            }
            _ = try await self.exchange(.updateEnd, timeout: 60)
        }
    }

    // MARK: one request

    private func exchange(_ op: Op, seq: Int = 0, total: Int = 0, data: Data = Data(), timeout: TimeInterval = 10, accept: [Status] = [.ok]) async throws -> Reply {
        try await transmit(op, seq: seq, total: total, data: data)
        return try await answer(op, seq: seq, timeout: timeout, accept: accept)
    }

    private func transmit(_ op: Op, seq: Int, total: Int = 0, data: Data) async throws {
        packetID = packetID == .max ? 1 : packetID + 1
        try await port.send(Wire.packet(to: node, id: packetID, payload: LocalLink.request(op, seq: seq, total: total, data: data)))
    }

    private func answer(_ op: Op, seq: Int, timeout: TimeInterval, accept: [Status] = [.ok]) async throws -> Reply {
        let reply = try await wait(until: Date(timeIntervalSinceNow: timeout), for: op) { () -> Reply? in
            // Anything else is a late answer to a request that was given up.
            while let next = self.replies.first {
                self.replies.removeFirst()
                if next.op == op.rawValue, next.seq == seq { return next }
            }
            return nil
        }
        guard accept.contains(reply.status) else { throw UnitError.refused(op, reply.status) }
        return reply
    }

    @discardableResult
    private func wait<T>(until end: Date, for op: Op?, _ check: () -> T?) async throws -> T {
        while true {
            if let found = check() { return found }
            if ended { throw UnitError.disconnected }
            try Task.checkCancellation()
            let left = end.timeIntervalSinceNow
            if left <= 0 { throw UnitError.noAnswer(op) }
            if await !sleep(min(left, Self.poll)) { port.poll() }
        }
    }

    /// Until something arrives: true. Until the time is up: false.
    private func sleep(_ seconds: TimeInterval) async -> Bool {
        waiterID += 1
        let id = waiterID
        let clock = Task {
            try? await Task.sleep(for: .seconds(seconds))
            self.timeUp(id)
        }
        await withCheckedContinuation { waiter = $0 }
        clock.cancel()
        return waiterID == id
    }

    private func timeUp(_ id: Int) {
        guard waiterID == id, waiter != nil, !Task.isCancelled else { return }
        waiterID += 1
        wake()
    }

    private func wake() {
        waiter?.resume()
        waiter = nil
    }

    /// An actor lets a second request in while the first one waits for its answer, so requests queue here.
    private func one<T>(_ request: () async throws -> T) async throws -> T {
        if busy { await withCheckedContinuation { queue.append($0) } } else { busy = true }
        defer { if queue.isEmpty { busy = false } else { queue.removeFirst().resume() } }
        return try await request()
    }

    private static func pieces(_ size: Int) -> Int { (size + LocalLink.maxData - 1) / LocalLink.maxData }
    private static func piece(_ d: Data, _ i: Int) -> Data { d.part(i * LocalLink.maxData, min((i + 1) * LocalLink.maxData, d.count)) }
}
