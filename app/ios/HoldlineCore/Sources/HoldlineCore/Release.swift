// SPDX-License-Identifier: GPL-3.0-only
import CryptoKit
import Foundation

/// hl::Version: "1.2.3", or "1.2.3-anything" for a pre-release, which sorts before 1.2.3.
public struct Version: Comparable, Hashable, Sendable, CustomStringConvertible {
    public let major: Int, minor: Int, patch: Int
    public let preRelease: Bool

    init(_ major: Int, _ minor: Int, _ patch: Int, preRelease: Bool = false) {
        (self.major, self.minor, self.patch, self.preRelease) = (major, minor, patch, preRelease)
    }

    public init?(_ text: String) {
        guard let m = text.wholeMatch(of: #/(\d{1,5})\.(\d{1,5})\.(\d{1,5})(-.+)?/#), let a = Int(m.1), let b = Int(m.2), let c = Int(m.3),
              // The unit packs a version into 32 bits and refuses one that does not fit.
              a <= 1023, b <= 1023, c <= 2047 else { return nil }
        self.init(a, b, c, preRelease: m.4 != nil)
    }

    init(packed v: UInt32) {
        self.init(Int(v >> 22), Int(v >> 12 & 1023), Int(v >> 1 & 2047), preRelease: v & 1 == 0)
    }

    var packed: UInt32 { UInt32(major) << 22 | UInt32(minor) << 12 | UInt32(patch) << 1 | (preRelease ? 0 : 1) }

    public static func < (a: Version, b: Version) -> Bool { a.packed < b.packed }
    public var description: String { "\(major).\(minor).\(patch)" + (preRelease ? "-dev" : "") }
}

/// One entry of releases.json on the website, or a manifest.
public struct Release: Equatable, Sendable {
    public let board: String
    public let version: Version
    public let versionText: String
    public let size: Int
    public let sha512: String
    /// Where the three files are, relative to the site. Empty in a manifest.
    public let path: String
    public let notes: [String: String]

    init(board: String, version: Version, versionText: String, size: Int, sha512: String, path: String = "", notes: [String: String] = [:]) {
        self.board = board
        self.version = version
        self.versionText = versionText
        self.size = size
        self.sha512 = sha512
        self.path = path
        self.notes = notes
    }

    init?(_ o: [String: Any]) {
        // The first file is the application image, as in hl::verifyManifest.
        guard o["name"] as? String == "holdline", let text = o["version"] as? String, let version = Version(text), let board = o["board"] as? String,
              let file = (o["files"] as? [Any])?.first as? [String: Any], let size = file["size"] as? Int, (1...Self.maxImage).contains(size),
              let hash = file["sha512"] as? String, hash.wholeMatch(of: #/[0-9a-f]{128}/#) != nil else { return nil }
        self.init(board: board, version: version, versionText: text, size: size, sha512: hash, path: o["path"] as? String ?? "", notes: o["notes"] as? [String: String] ?? [:])
    }

    /// The unit's own rules (hl::checkInstallable).
    public func installable(on unit: UnitInfo) -> Bool {
        board == unit.board && version > unit.versionFloor && (!version.preRelease || unit.testKeys)
    }

    /// Entries that make no sense are left out: one bad entry must not hide the others.
    public static func list(_ json: Data) -> [Release] {
        let entries = (try? JSONSerialization.jsonObject(with: json)) as? [Any] ?? []
        return entries.compactMap { ($0 as? [String: Any]).flatMap(Release.init) }.filter { release in
            release.path.wholeMatch(of: #/releases(/[A-Za-z0-9._-]+)+/#) != nil && !release.path.split(separator: "/").contains("..")
        }
    }

    public static func newest(for unit: UnitInfo, in releases: [Release]) -> Release? {
        releases.filter { $0.installable(on: unit) }.max { $0.version < $1.version }
    }

    /// Larger than any application partition of the boards.
    static let maxImage = 8 << 20
}

public struct PublisherKeys: Sendable {
    let ed25519: Data, mldsa65: Data

    init(ed25519: Data, mldsa65: Data) { (self.ed25519, self.mldsa65) = (ed25519, mldsa65) }

    /// site/pubkey.json
    public init?(_ json: Data) {
        guard let o = try? JSONDecoder().decode([String: String].self, from: json), let ed = o["Ed25519"].flatMap(Data.init(hex:)), ed.count == 32,
              let pq = o["ML-DSA-65"].flatMap(Data.init(hex:)), pq.count == 1952 else { return nil }
        self.init(ed25519: ed, mldsa65: pq)
    }
}

public struct BadFirmware: Error, Equatable {
    public let reason: String
    public init(_ reason: String) { self.reason = reason }
}

/// A downloaded release that has passed the checks this phone can do.
public struct Firmware: Sendable {
    public let release: Release
    public let manifest: Data, signature: Data, image: Data

    /// The unit checks all of this again and does not trust the app. The check here is for the person: a damaged or
    /// false download shows up at once and not after ten minutes of Bluetooth. ML-DSA-65 came to CryptoKit with
    /// iOS 26; on older systems the phone checks Ed25519 and the hash, and the unit checks all three.
    public static func verify(manifest: Data, signature: Data, image: Data, keys: PublisherKeys) throws -> Firmware {
        guard let sig = try? JSONDecoder().decode([String: String].self, from: signature) else { throw BadFirmware("the signature file cannot be read") }
        guard let ed = sig["Ed25519"].flatMap(Data.init(hex:)), let pq = sig["ML-DSA-65"].flatMap(Data.init(hex:)), pq.count == 3309 else { throw BadFirmware("a signature is missing") }
        guard let key = try? Curve25519.Signing.PublicKey(rawRepresentation: keys.ed25519), key.isValidSignature(ed, for: manifest) else { throw BadFirmware("the Ed25519 signature is not valid") }
        if checksPostQuantum, !postQuantumValid(pq, manifest, keys.mldsa65) { throw BadFirmware("the ML-DSA-65 signature is not valid") }

        // Authentic from here on.
        guard let o = (try? JSONSerialization.jsonObject(with: manifest)) as? [String: Any], let release = Release(o) else { throw BadFirmware("the manifest cannot be read") }
        guard image.count == release.size, sha512(image) == release.sha512 else { throw BadFirmware("the image is not the one that was signed") }
        return Firmware(release: release, manifest: manifest, signature: signature, image: image)
    }

    static var checksPostQuantum: Bool {
        #if compiler(>=6.2)
        if #available(iOS 26, macOS 26, *) { return true }
        #endif
        return false
    }

    private static func postQuantumValid(_ signature: Data, _ message: Data, _ key: Data) -> Bool {
        #if compiler(>=6.2)
        if #available(iOS 26, macOS 26, *) {
            return (try? MLDSA65.PublicKey(rawRepresentation: key))?.isValidSignature(signature, for: message) ?? false
        }
        #endif
        return false
    }

    static func sha512(_ data: Data) -> String { SHA512.hash(data: data).map { String(format: "%02x", $0) }.joined() }
}

extension Data {
    init?(hex: String) {
        let digits = Array(hex.utf8)
        guard digits.count % 2 == 0 else { return nil }
        self.init(capacity: digits.count / 2)
        func value(_ c: UInt8) -> UInt8? {
            switch c {
            case 0x30...0x39: c - 0x30
            case 0x61...0x66: c - 0x61 + 10
            default: nil
            }
        }
        for i in stride(from: 0, to: digits.count, by: 2) {
            guard let a = value(digits[i]), let b = value(digits[i + 1]) else { return nil }
            append(a << 4 | b)
        }
    }
    var hex: String { map { String(format: "%02x", $0) }.joined() }
}
