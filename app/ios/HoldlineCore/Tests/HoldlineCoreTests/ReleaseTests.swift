// SPDX-License-Identifier: GPL-3.0-only
import XCTest
@testable import HoldlineCore

final class ReleaseTests: XCTestCase {
    private func keys() throws -> PublisherKeys { try XCTUnwrap(PublisherKeys(file("site/pubkey.json"))) }
    private func releases() throws -> [Release] { Release.list(try file("site/releases.json")) }
    private func unit(_ floor: String, testKeys: Bool = false) -> UnitInfo {
        UnitInfo(activated: true, router: false, reports: true, testKeys: testKeys, unitID: 1, version: Version(floor)!, language: "cs", versionFloor: Version(floor)!, board: "heltec-wireless-paper")
    }

    func testAcceptsEveryReleaseOnTheWebsiteThatHasASHA512() throws {
        let all = try releases()
        XCTAssertGreaterThanOrEqual(all.count, 4)
        for r in all {
            let firmware = try Firmware.verify(manifest: file("site/\(r.path)/manifest.json"), signature: file("site/\(r.path)/manifest.sig"), image: file("site/\(r.path)/firmware.bin"), keys: keys())
            XCTAssertEqual(firmware.release.sha512, r.sha512)
            XCTAssertEqual(firmware.release.version, r.version)
        }
    }

    func testRefusesAReleaseWithoutASHA512() throws {
        let old = "site/releases/ci-bdfc733/heltec-wireless-paper"
        XCTAssertFalse(try releases().contains { $0.path.contains("ci-bdfc733") })
        XCTAssertThrowsError(try Firmware.verify(manifest: file("\(old)/manifest.json"), signature: file("\(old)/manifest.sig"), image: file("\(old)/firmware.bin"), keys: keys())) {
            XCTAssertTrue(($0 as? BadFirmware)?.reason.contains("manifest") == true, "\($0)")
        }
    }

    func testRefusesAnythingChanged() throws {
        if ProcessInfo.processInfo.environment["CI"] != nil { XCTAssertTrue(Firmware.checksPostQuantum, "CI has to run on a system with ML-DSA-65") }
        let r = try XCTUnwrap(releases().first)
        let manifest = try file("site/\(r.path)/manifest.json"), sig = try file("site/\(r.path)/manifest.sig"), image = try file("site/\(r.path)/firmware.bin")
        func flipped(_ d: Data, _ at: Int) -> Data { var d = d; d[at] ^= 1; return d }
        XCTAssertThrowsError(try Firmware.verify(manifest: flipped(manifest, 40), signature: sig, image: image, keys: keys()))
        XCTAssertThrowsError(try Firmware.verify(manifest: manifest, signature: sig, image: flipped(image, 1000), keys: keys()))
        XCTAssertThrowsError(try Firmware.verify(manifest: manifest, signature: sig, image: image.dropLast(), keys: keys()))
        XCTAssertThrowsError(try Firmware.verify(manifest: manifest, signature: Data("{}".utf8), image: image, keys: keys()))
        // One good signature is not enough, whichever it is.
        for alg in Firmware.checksPostQuantum ? ["ML-DSA-65", "Ed25519"] : ["Ed25519"] {
            var parts = try JSONDecoder().decode([String: String].self, from: sig)
            var bad = Data(hex: parts[alg]!)!
            bad[8] ^= 1
            parts[alg] = bad.hex
            XCTAssertThrowsError(try Firmware.verify(manifest: manifest, signature: JSONEncoder().encode(parts), image: image, keys: keys())) {
                XCTAssertTrue(($0 as? BadFirmware)?.reason.contains(alg) == true, "\($0)")
            }
        }
    }

    func testOrdersVersionsLikeTheUnit() {
        let order = ["0.0.0-dev", "0.0.0", "0.0.1", "0.2.0", "0.10.0", "1.0.0-rc1", "1.0.0"].map { Version($0)! }
        XCTAssertEqual(order.shuffled().sorted(), order)
        XCTAssertNil(Version("1.0"))
        XCTAssertNil(Version("1.0.0-"))
        XCTAssertNil(Version("1024.0.0"))
    }

    func testOffersOnlyWhatTheUnitWouldTake() {
        func release(_ version: String, _ board: String = "heltec-wireless-paper") -> Release { Release(board: board, version: Version(version)!, versionText: version, size: 1, sha512: "", path: "releases/x") }
        let all = [release("1.0.0"), release("1.2.0"), release("1.3.0-rc1"), release("2.0.0", "diy-s3-eink")]
        XCTAssertEqual(Release.newest(for: unit("1.0.0"), in: all)?.versionText, "1.2.0")
        XCTAssertEqual(Release.newest(for: unit("1.0.0", testKeys: true), in: all)?.versionText, "1.3.0-rc1")
        XCTAssertNil(Release.newest(for: unit("1.2.0"), in: all)) // the same version again is refused by the unit
    }

    func testIgnoresBadEntries() throws {
        let text = String(decoding: try file("site/releases.json"), as: UTF8.self)
        let good = text.trimmingCharacters(in: .whitespacesAndNewlines).dropFirst().dropLast()
        XCTAssertEqual(Release.list(Data("[{\"name\":\"holdline\"},3,\(good)]".utf8)).count, try releases().count)
        XCTAssertTrue(Release.list(Data("<html>".utf8)).isEmpty)
        XCTAssertLessThan(Release.list(Data(text.replacingOccurrences(of: "\"releases/ci-", with: "\"releases/../ci-").utf8)).count, try releases().count)
    }

    func testAppPinsThePublisherKeysOfTheWebsite() throws {
        XCTAssertEqual(try file("site/pubkey.json"), try file("app/ios/Holdline/pubkey.json"))
    }
}
