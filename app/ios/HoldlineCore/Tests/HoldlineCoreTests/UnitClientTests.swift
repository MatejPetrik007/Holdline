// SPDX-License-Identifier: GPL-3.0-only
import CryptoKit
import XCTest
@testable import HoldlineCore

final class UnitClientTests: XCTestCase {
    private func unwrapped(_ client: UnitClient) async throws -> UnitAlert {
        let alert = try await client.alert()
        return try XCTUnwrap(alert)
    }

    #if os(macOS)
    func testActivatedUnit() async throws {
        let sim = try SimUnit()
        XCTAssertEqual(sim.command("provision"), "ok")
        let client = UnitClient(sim)
        let info = try await client.open()
        XCTAssertTrue(info.activated && info.testKeys && !info.router)
        XCTAssertEqual(info.board, "host-sim")
        let none = try await client.alert()
        XCTAssertNil(none)

        // An alert in three languages arrives by radio.
        for i in 0..<Int(vectors["alerts.all_langs.packets.#"]!)! { sim.command("radio " + vectors["alerts.all_langs.packets.\(i)"]!) }
        var news = client.news.makeAsyncIterator()
        let some: Void? = await news.next()
        XCTAssertNotNil(some)
        try await client.setLanguage("pl")
        let alert = try await unwrapped(client)
        XCTAssertEqual(alert.severity, .danger)
        XCTAssertEqual(alert.issuedAt.timeIntervalSince1970, Double(vectors["alerts.all_langs.fields.issued_at"]!))
        XCTAssertEqual(alert.language, "pl")
        XCTAssertEqual(Data(alert.text.utf8).hex, String(sim.command("show").split(separator: " ").last!))
        try await client.setLanguage("cs")
        let czech = try await unwrapped(client)
        XCTAssertNotEqual(czech.text, alert.text)
        await assertThrows(UnitError.refused(.setLanguage, .malformed)) { try await client.setLanguage("C1") }

        // A question goes out once; the next one has to wait.
        let first = try await client.ask(category: 2, text: "Kde je cisterna s vodou?")
        XCTAssertEqual(first, .accepted)
        XCTAssertEqual(sim.command("questions"), "1:waiting")
        guard case .wait(let seconds) = try await client.ask(category: 0, text: "A ještě?") else { return XCTFail("expected a wait") }
        XCTAssertTrue((1...600).contains(seconds))
        sim.command("advance 601")
        let second = try await client.ask(category: 0, text: String(repeating: "ř", count: 100))
        XCTAssertEqual(second, .accepted)
    }

    /// What a crisis centre broadcasts when a message of the simulated unit has reached it (firmware/protocol/README.md,
    /// section 9). `type`: 3 for a question, 7 for a report.
    private func receipt(_ type: UInt8, _ id: UInt32) -> String {
        var named = Data("HLv2-rcpt".utf8)
        named.append(type)
        named.append(UInt32(vectors["unit.unit_id"]!)!.le)
        named.append(id.le)
        let code = Data(HMAC<SHA512>.authenticationCode(for: named, using: SymmetricKey(data: Data(hex: vectors["unit.key"]!)!)))
        var packet = Data([1, 8])
        packet.append((id + 1000).le)
        packet.append(Data([0, 1, 0, 0, 0, 0, 0, 0]))
        packet.append(code.prefix(4))
        return packet.hex
    }

    func testWhatTheCrisisCentreGetsToKnow() async throws {
        let sim = try SimUnit()
        sim.command("provision")
        let client = UnitClient(sim)
        let info = try await client.open()
        XCTAssertTrue(info.reports)
        var report = try await client.report()
        XCTAssertTrue(report.on && !report.received && report.sentAgo == nil)
        XCTAssertTrue((1...600).contains(try XCTUnwrap(report.next)))

        sim.command("radio " + vectors["alerts.with_window.packets.0"]!)
        var alert = try await unwrapped(client)
        XCTAssertTrue(!alert.confirmed && !alert.known)
        try await client.confirm(alert)
        alert = try await unwrapped(client)
        XCTAssertTrue(alert.confirmed && !alert.known)
        report = try await client.report()
        XCTAssertNil(report.sentAgo, "whoever listens must not learn that somebody is at home")
        // Its next report carries the confirmation.
        let packet = Data(hex: String(sim.command("report").split(separator: " ")[2]))!
        XCTAssertEqual(sim.command("radio " + receipt(7, packet.u32(2))), "ok")
        alert = try await unwrapped(client)
        XCTAssertTrue(alert.confirmed && alert.known)
        report = try await client.report()
        XCTAssertTrue(report.received && report.sentAgo == 0)

        var questions = try await client.questions()
        XCTAssertTrue(questions.isEmpty)
        _ = try await client.ask(category: 2, text: "Kde je cisterna s vodou?")
        questions = try await client.questions()
        XCTAssertEqual(questions.map(\.state), [.waiting])
        sim.command("tx")
        questions = try await client.questions()
        XCTAssertEqual(questions.map(\.state), [.sent])
        sim.command("radio " + receipt(3, questions[0].id))
        questions = try await client.questions()
        XCTAssertEqual(questions.map(\.state), [.arrived])

        // The alert is over: there is nothing left to confirm.
        sim.command("advance \(7 * 86400)")
        do {
            try await client.confirm(alert)
            XCTFail("expected a refusal")
        } catch UnitError.refused(.confirm, _) {}
    }

    func testUnitThatIsNotActivated() async throws {
        let client = UnitClient(try SimUnit())
        let info = try await client.open()
        XCTAssertFalse(info.activated)
        await assertThrows(UnitError.refused(.ask, .notProvisioned)) { _ = try await client.ask(category: 0, text: "Haló?") }
    }

    func testUpdate() async throws {
        #if compiler(>=6.2)
        guard #available(macOS 26, *) else { throw XCTSkip("needs ML-DSA-65") }
        let publisher = try Publisher()
        let sim = try SimUnit()
        sim.command("publisher \(publisher.keys.ed25519.hex) \(publisher.keys.mldsa65.hex) test-board 1.0.0")
        let client = UnitClient(sim)
        let info = try await client.open()
        XCTAssertEqual(info.board, "test-board")

        // About the size of the real image, and not a multiple of the piece size.
        let image = Data((0..<1_457_905).map { UInt8(truncatingIfNeeded: $0 &* 7 ^ $0 >> 9) })
        let next = try publisher.release("1.1.0", "test-board", image)
        XCTAssertTrue(next.release.installable(on: info))

        // A lost answer ends the update, and a second try works.
        sim.dropAnswer = { $0.op == .updateData && $0.seq == 100 }
        await assertThrows(UnitError.noAnswer(.updateData)) { try await client.update(next) { _, _ in } }
        XCTAssertEqual(sim.command("image"), "none")
        sim.dropAnswer = nil
        try await client.update(next) { sent, total in XCTAssertLessThanOrEqual(sent, total) }
        XCTAssertEqual(sim.command("image"), "1.1.0 \(image.count) \(next.release.sha512)")
        let after = try await client.info()
        XCTAssertEqual(after.version, Version(1, 1, 0))

        let old = try publisher.release("1.0.5", "test-board", image), other = try publisher.release("2.0.0", "other-board", image)
        let foreign = try Publisher().release("2.0.0", "test-board", image)
        await assertThrows(UnitError.refused(.updateBegin, .rollback)) { try await client.update(old) { _, _ in } }
        await assertThrows(UnitError.refused(.updateBegin, .unsupported)) { try await client.update(other) { _, _ in } }
        await assertThrows(UnitError.refused(.updateBegin, .badSignature)) { try await client.update(foreign) { _, _ in } }
        #else
        throw XCTSkip("needs ML-DSA-65")
        #endif
    }

    func testUnverifiedRadioTrafficIsNotAnAnswer() async throws {
        let sim = try SimUnit()
        let client = UnitClient(sim)
        _ = try await client.open()
        // Somebody broadcasts a frame that looks like an answer to ALERT.
        sim.out.yield(SimUnit.fromRadio(0x99, Data(hex: "a18b0000000100")!))
        let alert = try await client.alert()
        XCTAssertNil(alert)
    }
    #endif

    func testDemo() async throws {
        final class Clock: @unchecked Sendable { var now = Date() }
        let flash = DemoUnit.Flash(), clock = Clock()
        let client = UnitClient(DemoUnit(flash: flash, pace: .zero) { clock.now })
        let info = try await client.open()
        XCTAssertEqual(info.language, "cs")
        XCTAssertTrue(info.reports)
        try await client.setLanguage("en")
        var alert = try await unwrapped(client)
        XCTAssertEqual(alert.language, "en")
        try await client.confirm(alert)
        alert = try await unwrapped(client)
        XCTAssertTrue(alert.confirmed && !alert.known)
        var questions = try await client.questions()
        XCTAssertTrue(questions.isEmpty)
        let first = try await client.ask(category: 0, text: "?"), second = try await client.ask(category: 0, text: "?")
        XCTAssertEqual(first, .accepted)
        XCTAssertEqual(second, .wait(seconds: 600))
        questions = try await client.questions()
        XCTAssertEqual(questions.map(\.state), [.waiting])
        clock.now += 10
        questions = try await client.questions()
        XCTAssertEqual(questions.map(\.state), [.arrived])
        alert = try await unwrapped(client)
        XCTAssertTrue(alert.known)
        let report = try await client.report()
        XCTAssertTrue(report.received)
        let firmware = DemoUnit.firmware()
        XCTAssertTrue(firmware.release.installable(on: info))
        try await client.update(firmware) { _, _ in }
        for await _ in client.news {} // until the connection ends
        await assertThrows(UnitError.disconnected) { _ = try await client.info() }
        let after = try await UnitClient(DemoUnit(flash: flash, pace: .zero)).open()
        XCTAssertEqual(after.version, firmware.release.version)
    }
}

#if compiler(>=6.2)
/// A publisher with keys of its own, in the place of tools/sign.mjs.
@available(macOS 26, iOS 26, *)
private struct Publisher {
    let ed = Curve25519.Signing.PrivateKey()
    let pq: MLDSA65.PrivateKey
    let keys: PublisherKeys

    init() throws {
        pq = try MLDSA65.PrivateKey()
        keys = PublisherKeys(ed25519: ed.publicKey.rawRepresentation, mldsa65: pq.publicKey.rawRepresentation)
    }

    func release(_ version: String, _ board: String, _ image: Data) throws -> Firmware {
        let manifest = Data(#"{"name":"holdline","version":"\#(version)","board":"\#(board)","files":[{"name":"firmware.bin","size":\#(image.count),"sha512":"\#(Firmware.sha512(image))"}]}"#.utf8)
        let signature = try JSONEncoder().encode(["ML-DSA-65": pq.signature(for: manifest).hex, "Ed25519": ed.signature(for: manifest).hex])
        return try Firmware.verify(manifest: manifest, signature: signature, image: image, keys: keys)
    }
}
#endif
