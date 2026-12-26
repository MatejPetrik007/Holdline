// SPDX-License-Identifier: GPL-3.0-only
import Foundation
import HoldlineCore

/// Signed releases from the website. What has been downloaded once stays on the phone and works without the internet.
struct ReleaseStore {
    private static let site = URL(string: "https://holdline.cz/")!
    private let folder = URL.applicationSupportDirectory.appending(path: "releases")
    private let keys = PublisherKeys(try! Data(contentsOf: Bundle.main.url(forResource: "pubkey", withExtension: "json")!))!

    func list() async throws -> [Release] {
        let saved = folder.appending(path: "releases.json")
        do {
            let json = try await get("releases.json", limit: 4 << 20)
            try? save(json, to: saved)
            return Release.list(json)
        } catch let error as URLError where error.code != .cancelled {
            guard let json = try? Data(contentsOf: saved) else { throw error }
            return Release.list(json)
        }
    }

    /// Throws URLError without the internet and BadFirmware when the files are not what the publisher signed.
    func download(_ release: Release) async throws -> Firmware {
        let dir = folder.appending(path: release.sha256)
        func file(_ name: String) throws -> Data { try Data(contentsOf: dir.appending(path: name)) }
        if let kept = try? Firmware.verify(manifest: file("manifest.json"), signature: file("manifest.sig"), image: file("firmware.bin"), keys: keys) { return kept }
        let manifest = try await get("\(release.path)/manifest.json", limit: 64 << 10)
        let signature = try await get("\(release.path)/manifest.sig", limit: 64 << 10)
        let image = try await get("\(release.path)/firmware.bin", limit: release.size)
        let firmware = try Firmware.verify(manifest: manifest, signature: signature, image: image, keys: keys)
        // The list on the website is not signed; the manifest is. They have to speak of the same release.
        guard firmware.release.board == release.board, firmware.release.version == release.version else { throw BadFirmware("the manifest is for another release") }
        for old in (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? [] where old.hasDirectoryPath { try? FileManager.default.removeItem(at: old) }
        for (name, bytes) in ["manifest.json": manifest, "manifest.sig": signature, "firmware.bin": image] { try? save(bytes, to: dir.appending(path: name)) }
        return firmware
    }

    private func save(_ data: Data, to url: URL) throws {
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: url, options: .atomic)
    }

    private func get(_ path: String, limit: Int) async throws -> Data {
        let request = URLRequest(url: Self.site.appending(path: path), cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
        let (data, response) = try await URLSession.shared.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200, data.count <= limit else { throw URLError(.badServerResponse) }
        return data
    }
}
