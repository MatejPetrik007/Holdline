// SPDX-License-Identifier: GPL-3.0-only
import XCTest
@testable import HoldlineCore

/// Against bytes from the official Meshtastic protobuf definitions.
final class WireTests: XCTestCase {
    private func golden(_ group: String, _ name: String) throws -> [String: Any] {
        let all = try JSONSerialization.jsonObject(with: file("app/testdata/meshtastic-wire.json")) as! [String: Any]
        return (all[group] as! [String: Any])[name] as! [String: Any]
    }
    private func bytes(_ v: [String: Any], _ key: String = "hex") -> Data { Data(hex: v[key] as! String)! }
    private func number(_ v: [String: Any], _ key: String) -> UInt32 { (v[key] as! NSNumber).uint32Value }

    func testWritesWhatMeshtasticWrites() throws {
        let want = try golden("to_radio", "want_config")
        XCTAssertEqual(Wire.wantConfig(number(want, "nonce")), bytes(want))
        for name in ["hello", "full_frame"] {
            let v = try golden("to_radio", name)
            XCTAssertEqual(Wire.packet(to: number(v, "to"), id: number(v, "id"), payload: bytes(v, "payload")), bytes(v))
        }
    }

    func testReadsWhatMeshtasticWrites() throws {
        XCTAssertEqual(Wire.parse(bytes(try golden("from_radio", "my_info"))), .myNode(0x51a7_0001))
        XCTAssertEqual(Wire.parse(bytes(try golden("from_radio", "config_complete"))), .configComplete(69420))
        XCTAssertEqual(Wire.parse(bytes(try golden("from_radio", "notification"))), .notification)
        XCTAssertEqual(Wire.parse(bytes(try golden("from_radio", "queue_status"))), .other)
        for name in ["reply", "mesh_packet"] {
            let v = try golden("from_radio", name)
            XCTAssertEqual(Wire.parse(bytes(v)), .packet(from: number(v, "from"), port: holdlinePort, payload: bytes(v, "payload")))
        }
    }

    func testSurvivesDamagedMessages() throws {
        let whole = bytes(try golden("from_radio", "reply"))
        for n in 1..<whole.count { _ = Wire.parse(whole.part(0, n)) } // nil or a shorter message, never a crash
        XCTAssertNil(Wire.parse(Data(hex: "12ffffffff0f")!))
        XCTAssertNil(Wire.parse(Data(hex: "ffffffffffffffffffffffff")!))
    }
}
