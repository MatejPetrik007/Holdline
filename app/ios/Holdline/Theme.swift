// SPDX-License-Identifier: GPL-3.0-only
import SwiftUI

/// The colours of holdline.cz (site/styles.css).
extension Color {
    static let paper = Color(light: 0xF3F1EA, dark: 0x0E1012)
    static let raised = Color(light: 0xFBFAF5, dark: 0x16191C)
    static let sunken = Color(light: 0xECEBE3, dark: 0x1D2125)
    static let ink = Color(light: 0x16171A, dark: 0xE8E6DF)
    static let quiet = Color(light: 0x5D6068, dark: 0x9BA1A8)
    static let line = Color(light: 0xD9D5C8, dark: 0x2A3035)
    static let accent = Color(light: 0x0D7A5C, dark: 0x4FD1A5)
    static let onAccent = Color(light: 0xFFFFFF, dark: 0x06261B)
    static let accentSoft = Color(light: 0xD8EFE5, dark: 0x143A2E)
    static let onAccentSoft = Color(light: 0x0A3D2F, dark: 0xC4F0DF)
    static let danger = Color(light: 0xB3261E, dark: 0xC93A31)
    static let problem = Color(light: 0xB3261E, dark: 0xFF8A80)
    static let problemSoft = Color(light: 0xF9DEDB, dark: 0x3D1715)
    static let onProblemSoft = Color(light: 0x6B1410, dark: 0xFFD3CF)
    static let warning = Color(light: 0xFBECD2, dark: 0x3A2A10)
    static let onWarning = Color(light: 0x6B3A00, dark: 0xFFD9A0)

    private init(light: UInt32, dark: UInt32) {
        self.init(uiColor: UIColor { traits in
            let v = traits.userInterfaceStyle == .dark ? dark : light
            return UIColor(red: CGFloat(v >> 16 & 255) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
        })
    }
}

struct MainButton: ButtonStyle {
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.headline).multilineTextAlignment(.center)
            .frame(maxWidth: .infinity, minHeight: 28).padding(.vertical, 12).padding(.horizontal, 16)
            .foregroundStyle(enabled ? Color.onAccent : .quiet)
            .background(enabled ? Color.accent : .sunken, in: .capsule)
            .opacity(configuration.isPressed ? 0.75 : 1)
    }
}

/// A plain button that reads as one.
struct LinkButton: ButtonStyle {
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.body.weight(.medium)).foregroundStyle(enabled ? Color.accent : .quiet)
            .frame(minHeight: 44).contentShape(.rect).opacity(configuration.isPressed ? 0.5 : 1)
    }
}

/// A second button beside or below something more important.
struct QuietButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.body.weight(.medium)).foregroundStyle(Color.accent).padding(.horizontal, 20).frame(minHeight: 44)
            .overlay { Capsule().stroke(Color.line, lineWidth: 1.5) }.contentShape(.capsule).opacity(configuration.isPressed ? 0.5 : 1)
    }
}

/// A filled block with a text about the unit or the app. Ink on paper turned round: it may not look like an alert.
struct Block: View {
    let content: String
    var background = Color.ink
    var foreground = Color.paper
    var body: some View {
        Text(content).font(.subheadline).foregroundStyle(foreground)
            .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 16).padding(.vertical, 12)
            .background(background, in: .rect(cornerRadius: 12))
    }
}

/// Left to right like text, and on to the next line.
struct Flow: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Void) -> CGSize {
        let rows = place(subviews, in: proposal.width ?? .infinity)
        return CGSize(width: proposal.width ?? rows.map(\.maxX).max() ?? 0, height: rows.map(\.maxY).max() ?? 0)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Void) {
        for (view, frame) in zip(subviews, place(subviews, in: bounds.width)) {
            view.place(at: CGPoint(x: bounds.minX + frame.minX, y: bounds.minY + frame.minY), proposal: ProposedViewSize(frame.size))
        }
    }

    private func place(_ subviews: Subviews, in width: CGFloat) -> [CGRect] {
        var x: CGFloat = 0, y: CGFloat = 0, height: CGFloat = 0
        return subviews.map { view in
            var size = view.sizeThatFits(.unspecified)
            size.width = min(size.width, width)
            if x > 0, x + size.width > width { (x, y, height) = (0, y + height + spacing, 0) }
            defer { x += size.width + spacing; height = max(height, size.height) }
            return CGRect(origin: CGPoint(x: x, y: y), size: size)
        }
    }
}
