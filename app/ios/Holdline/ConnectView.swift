// SPDX-License-Identifier: GPL-3.0-only
import SwiftUI

struct ConnectView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Text(verbatim: "Holdline").font(.headline).foregroundStyle(Color.accent)
                Text(text("connect_title")).font(.largeTitle.weight(.semibold)).accessibilityAddTraits(.isHeader)
                switch model.link {
                case .connecting(let name): waiting(text("connect_connecting", name), text("connect_pin"))
                case .searching(let found) where found.isEmpty: waiting(text("connect_searching"), text("connect_none"))
                case .searching(let found):
                    VStack(spacing: 0) { ForEach(found) { row($0) } }
                    Text(text("connect_pin")).foregroundStyle(Color.quiet)
                    cancel
                case .idle(let error):
                    Text(text("connect_intro")).foregroundStyle(Color.quiet)
                    if let error { problem(error) }
                    Button(text("connect_search")) { model.search() }.buttonStyle(MainButton())
                    Button(text("connect_demo")) { model.connectDemo() }.buttonStyle(LinkButton()).frame(maxWidth: .infinity)
                case .connected: EmptyView()
                }
            }
            .padding(24).frame(maxWidth: 560, alignment: .leading).frame(maxWidth: .infinity)
        }
        .background(Color.paper)
    }

    private var cancel: some View { Button(text("cancel")) { model.disconnect() }.buttonStyle(QuietButton()) }

    @ViewBuilder
    private func waiting(_ what: String, _ hint: String) -> some View {
        HStack(spacing: 14) {
            ProgressView()
            Text(what).font(.headline)
        }
        .accessibilityElement(children: .combine)
        Text(hint).foregroundStyle(Color.quiet)
        cancel
    }

    @ViewBuilder
    private func problem(_ message: Message) -> some View {
        Block(content: message.shown, background: .problemSoft, foreground: .onProblemSoft)
        if message.key == "bluetooth_denied" {
            Button(text("open_settings")) { openURL(URL(string: UIApplication.openSettingsURLString)!) }.buttonStyle(QuietButton())
        }
    }

    private func row(_ unit: FoundUnit) -> some View {
        Button { model.connect(unit) } label: {
            HStack {
                Text(unit.name).font(.title3.weight(.semibold)).foregroundStyle(Color.ink)
                Spacer()
                Image(systemName: "cellularbars", variableValue: min(1, max(0.25, Double(unit.rssi + 100) / 45))).foregroundStyle(Color.accent).accessibilityHidden(true)
            }
            .frame(minHeight: 64).contentShape(.rect)
        }
        .overlay(alignment: .bottom) { Rectangle().fill(Color.line).frame(height: 1) }
    }
}
