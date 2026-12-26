// SPDX-License-Identifier: GPL-3.0-only
import Foundation
import XCTest
@testable import HoldlineCore

let repo: URL = {
    var url = URL(fileURLWithPath: #filePath)
    while !FileManager.default.fileExists(atPath: url.appendingPathComponent("firmware/protocol/holdline.proto").path) { url.deleteLastPathComponent() }
    return url
}()

func file(_ path: String) throws -> Data { try Data(contentsOf: repo.appendingPathComponent(path)) }

/// vectors.txt: `key = value` lines, strings in hex.
let vectors: [String: String] = {
    let text = try! String(contentsOf: repo.appendingPathComponent("firmware/protocol/test-vectors/vectors.txt"), encoding: .utf8)
    return Dictionary(uniqueKeysWithValues: text.split(separator: "\n").compactMap { line in
        line.range(of: " = ").map { (String(line[..<$0.lowerBound]), String(line[$0.upperBound...])) }
    })
}()

#if os(macOS)
/// The unit's real code on the other end: firmware/household/core/test/hl_unit_sim.cpp, with this class in the place of
/// Meshtastic and Bluetooth. HL_UNIT_SIM names the program; without it these tests are skipped, except in CI.
final class SimUnit: UnitPort, @unchecked Sendable {
    static let node: UInt32 = 0x51a7_0001
    let incoming: AsyncStream<Data>
    let out: AsyncStream<Data>.Continuation
    private let process = Process()
    private let stdin = Pipe(), stdout = Pipe()
    private var buffer = Data()
    var dropAnswer: ((LocalLink.Request) -> Bool)?

    init() throws {
        let environment = ProcessInfo.processInfo.environment
        guard let program = environment["HL_UNIT_SIM"] else {
            if environment["CI"] != nil { XCTFail("HL_UNIT_SIM is not set") }
            throw XCTSkip("HL_UNIT_SIM is not set")
        }
        (incoming, out) = AsyncStream.makeStream()
        process.executableURL = URL(fileURLWithPath: program)
        process.arguments = [repo.appendingPathComponent("firmware/protocol/test-vectors/vectors.txt").path]
        process.standardInput = stdin
        process.standardOutput = stdout
        try process.run()
    }

    deinit { process.terminate() }

    private func line() -> String {
        while true {
            if let end = buffer.firstIndex(of: 10) {
                defer { buffer = Data(buffer[(end + 1)...]) }
                return String(decoding: buffer[..<end], as: UTF8.self)
            }
            let more = stdout.fileHandleForReading.availableData
            precondition(!more.isEmpty, "the simulator has stopped")
            buffer += more
        }
    }

    @discardableResult
    func command(_ text: String) -> String {
        stdin.fileHandleForWriting.write(Data((text + "\n").utf8))
        let name = text.split(separator: " ")[0]
        while true {
            let answer = line()
            if answer.hasPrefix("event ") { out.yield(Data(hex: "820100")!) } // a ClientNotification without content
            else if answer.hasPrefix(name) { return String(answer.dropFirst(name.count + 1)) }
        }
    }

    func poll() {}
    func close() { out.finish() }

    func send(_ toRadio: Data) async throws {
        guard let field = Wire.fields(toRadio)?.first else { return XCTFail("not a ToRadio message") }
        switch field.value {
        case .number(let nonce):
            var node = Wire.Writer(), info = Wire.Writer(), complete = Wire.Writer()
            node.varint(1, UInt64(Self.node))
            info.bytes(3, node.out)
            complete.varint(7, nonce)
            out.yield(info.out)
            out.yield(complete.out)
        case .bytes(let packet):
            guard case .packet(_, _, let payload)? = Wire.parsePacket(packet) else { return XCTFail("not a packet") }
            let answer = Data(hex: command("local " + payload.hex))!
            if dropAnswer?(LocalLink.parseRequest(payload)!) != true { out.yield(Self.fromRadio(Self.node, answer)) }
        }
    }

    static func fromRadio(_ from: UInt32, _ payload: Data) -> Data {
        var data = Wire.Writer(), packet = Wire.Writer(), message = Wire.Writer()
        data.varint(1, UInt64(holdlinePort))
        data.bytes(2, payload)
        packet.fixed32(1, from)
        packet.fixed32(2, node)
        packet.bytes(4, data.out)
        message.bytes(2, packet.out)
        return message.out
    }
}
#endif

func assertThrows<E: Error & Equatable>(_ expected: E, _ block: () async throws -> Void, file: StaticString = #filePath, line: UInt = #line) async {
    do {
        try await block()
        XCTFail("expected \(expected)", file: file, line: line)
    } catch {
        XCTAssertEqual(error as? E, expected, "\(error)", file: file, line: line)
    }
}
