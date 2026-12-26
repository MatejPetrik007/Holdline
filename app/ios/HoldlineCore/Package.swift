// swift-tools-version: 5.10
// SPDX-License-Identifier: GPL-3.0-only
// The protocol and the checks, without a user interface, so that the tests run on a Mac with `swift test`.
import PackageDescription

let package = Package(
    name: "HoldlineCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "HoldlineCore", targets: ["HoldlineCore"])],
    targets: [
        .target(name: "HoldlineCore"),
        .testTarget(name: "HoldlineCoreTests", dependencies: ["HoldlineCore"]),
    ]
)
