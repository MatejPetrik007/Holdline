// SPDX-License-Identifier: GPL-3.0-only
import SwiftUI

@main
struct HoldlineApp: App {
    @State private var model = AppModel()

    var body: some Scene {
        WindowGroup {
            Group {
                if case .connected(let demo) = model.link, let unit = model.unit {
                    UnitView(unit: unit, demo: demo)
                } else {
                    ConnectView()
                }
            }
            .environment(model)
            .tint(.accent)
            .foregroundStyle(Color.ink)
            .background(Color.paper)
            // The screen must not go dark during an update: iOS would suspend the app and the transfer.
            .onChange(of: model.update.busy) { _, busy in UIApplication.shared.isIdleTimerDisabled = busy }
        }
    }
}

/// A text from Localizable.xcstrings, which app/strings/generate.mjs writes. Every argument is a string.
func text(_ key: String, _ args: String...) -> String {
    let format = NSLocalizedString(key, comment: "")
    return args.isEmpty ? format : String(format: format, arguments: args)
}
