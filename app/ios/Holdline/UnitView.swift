// SPDX-License-Identifier: GPL-3.0-only
import HoldlineCore
import SwiftUI

struct UnitView: View {
    @Environment(AppModel.self) private var model
    let unit: UnitInfo
    let demo: Bool

    var body: some View {
        ScrollViewReader { scroll in
            ScrollView {
                VStack(alignment: .leading, spacing: 32) {
                    HStack {
                        Text(verbatim: "Holdline").font(.headline).foregroundStyle(Color.accent)
                        Spacer()
                        Button(text("disconnect")) { model.disconnect() }.buttonStyle(LinkButton()).disabled(model.update.busy)
                    }.id("top")
                    if demo || unit.testKeys || !unit.activated {
                        VStack(spacing: 8) {
                            if demo { Block(content: text("banner_demo")) } else if unit.testKeys { Block(content: text("banner_test")) }
                            if !unit.activated { Block(content: text("banner_not_activated")) }
                        }
                    }
                    // The update comes first while it runs and when it has just ended: it needs the person's attention.
                    if model.update.urgent { UpdateSection() }
                    AlertSection()
                    if unit.activated, !unit.router { AskSection() }
                    if !model.update.urgent { UpdateSection() }
                    if let report = model.report { ReportSection(report: report) }
                    Part(title: "language_title") {
                        Picker(text("language_title"), selection: Binding { unit.language } set: { model.setLanguage($0) }) {
                            Text(verbatim: "Čeština").tag("cs")
                            Text(verbatim: "Polski").tag("pl")
                            Text(verbatim: "English").tag("en")
                        }
                        .pickerStyle(.segmented).disabled(model.update.busy)
                        Quiet("language_note")
                    }
                    Part(title: "details_title") {
                        detail("details_version", unit.version.description)
                        detail("details_id", String(format: "%08x", unit.unitID))
                        detail("details_board", unit.board)
                    }
                }
                .padding(.horizontal, 20).padding(.top, 4).padding(.bottom, 40).frame(maxWidth: 560).frame(maxWidth: .infinity)
            }
            .scrollDismissesKeyboard(.interactively)
            .background(Color.paper)
            .onChange(of: model.update.urgent) { _, urgent in if urgent { withAnimation { scroll.scrollTo("top", anchor: .top) } } }
        }
    }

    private func detail(_ label: String, _ value: String) -> some View {
        LabeledContent { Text(verbatim: value).foregroundStyle(Color.ink) } label: { Text(text(label)).foregroundStyle(Color.quiet) }
    }
}

private struct Part<Content: View>: View {
    let title: String
    @ViewBuilder let content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(text(title)).font(.title2.weight(.semibold)).accessibilityAddTraits(.isHeader)
            content
        }
    }
}

private struct Quiet: View {
    let key: String
    init(_ key: String) { self.key = key }
    var body: some View { Text(text(key)).font(.subheadline).foregroundStyle(Color.quiet) }
}

// MARK: alert

private struct AlertSection: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            switch model.alert {
            case .shown(let alert): block(alert)
            case .loading, .nothing:
                Text(text(model.alert == .nothing ? "alert_none" : "alert_title")).font(.title2.weight(.semibold)).foregroundStyle(model.alert == .nothing ? Color.ink : .quiet)
                    .frame(maxWidth: .infinity, alignment: .leading).padding(20)
                    .background(Color.raised, in: .rect(cornerRadius: 16)).overlay { RoundedRectangle(cornerRadius: 16).stroke(Color.line) }
            case .unsupported: Block(content: text("alert_unsupported"))
            }
            if case .shown(let alert) = model.alert, model.unit?.reports == true, !alert.expired { confirmation(alert) }
            if model.alert != .unsupported { Quiet("alert_note") }
        }
        .onChange(of: model.alert) { before, now in
            guard case .shown(let alert) = now else { return }
            if case .shown(let old) = before, old.id == alert.id, old.text == alert.text {
                if alert.confirmed { AccessibilityNotification.Announcement(text(alert.known ? "alert_known" : "alert_confirmed")).post() }
            } else {
                AccessibilityNotification.Announcement(alert.text).post()
            }
        }
    }

    @ViewBuilder
    private func confirmation(_ alert: UnitAlert) -> some View {
        if alert.confirmed {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Image(systemName: "checkmark.circle.fill").foregroundStyle(Color.accent).accessibilityHidden(true)
                Text(text(alert.known ? "alert_known" : "alert_confirmed"))
            }
        } else {
            Button(text("alert_confirm")) { model.confirm(alert) }.buttonStyle(MainButton()).disabled(model.update.busy)
            Quiet("alert_confirm_note")
        }
    }

    private func block(_ alert: UnitAlert) -> some View {
        let (background, foreground): (Color, Color) = if alert.expired { (.sunken, .ink) } else {
            switch alert.severity { case .danger: (.danger, .white); case .warning: (.warning, .onWarning); case .info: (.accentSoft, .onAccentSoft) }
        }
        let level = switch alert.severity { case .danger: "alert_danger"; case .warning: "alert_warning"; case .info: "alert_info" }
        func time(_ date: Date) -> String { date.formatted(date: .abbreviated, time: .shortened) }
        return VStack(alignment: .leading, spacing: 12) {
            Text(text(level)).font(.headline).accessibilityAddTraits(.isHeader)
            if alert.expired { Text(text("alert_expired", time(alert.expiresAt))).font(.headline) }
            Text(alert.text).font(.title2.weight(.semibold))
            VStack(alignment: .leading, spacing: 2) {
                Text(text("alert_issued", time(alert.issuedAt)))
                if !alert.expired { Text(text("alert_until", time(alert.expiresAt))) }
                if alert.original { Text(text("alert_original", alert.language.uppercased())) }
            }
            .font(.subheadline)
        }
        .foregroundStyle(foreground).frame(maxWidth: .infinity, alignment: .leading).padding(20)
        .background(background, in: .rect(cornerRadius: 16))
    }
}

// MARK: question

private struct AskSection: View {
    @Environment(AppModel.self) private var model
    /// 1 was medical help. It is not offered: a question can wait for hours.
    private static let topics = 2...5
    @State private var topic = 0 // 0 = free text, as in the protocol
    @State private var question = ""
    @FocusState private var typing: Bool

    private var trimmed: String { question.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var prepared: [String] { Self.topics.map { text("topic_\($0)_text") } }

    var body: some View {
        Part(title: "ask_title") {
            Text(text("ask_112")).font(.headline).foregroundStyle(Color.problem)
            if case .accepted(let state) = model.ask {
                Text(progress(state))
                Button(text("ask_again")) { (topic, question) = (0, ""); model.askAgain() }.buttonStyle(QuietButton())
            } else {
                form
            }
        }
    }

    private func progress(_ state: QuestionState) -> String {
        switch state {
        case .waiting: text("ask_accepted")
        case .sent: text("ask_sent")
        case .arrived: text("ask_arrived")
        case .answered: text("ask_answered")
        }
    }

    @ViewBuilder
    private var form: some View {
        Flow {
            ForEach(Self.topics, id: \.self) { i in
                Button { choose(i) } label: {
                    Text(text("topic_\(i)")).font(.subheadline.weight(.medium)).padding(.horizontal, 14).frame(minHeight: 38)
                        .foregroundStyle(topic == i ? Color.onAccentSoft : .ink)
                        .background(topic == i ? Color.accentSoft : .raised, in: .capsule)
                        .overlay { Capsule().stroke(topic == i ? Color.accent : .line) }
                }
                .buttonStyle(.plain).accessibilityAddTraits(topic == i ? .isSelected : [])
            }
        }
        let length = trimmed.utf8.count
        TextField(text("ask_hint"), text: $question, axis: .vertical).lineLimit(2...6).focused($typing).accessibilityIdentifier("question")
            .padding(14).background(Color.raised, in: .rect(cornerRadius: 12))
            .overlay { RoundedRectangle(cornerRadius: 12).stroke(length > UnitClient.maxQuestion ? Color.problem : typing ? .accent : .line) }
        // The limit is in bytes: a letter with a diacritic counts as two.
        if length > UnitClient.maxQuestion / 2 {
            Text(text("ask_length", String(length), String(UnitClient.maxQuestion))).font(.footnote).foregroundStyle(length > UnitClient.maxQuestion ? Color.problem : .quiet)
        }
        Quiet("ask_privacy")
        if case .problem(let message) = model.ask { Text(message.shown).foregroundStyle(Color.problem) }
        Button(text("ask_send")) { typing = false; model.send(question: trimmed, topic: topic) }.buttonStyle(MainButton())
            .disabled(model.update.busy || model.ask == .sending || !(1...UnitClient.maxQuestion).contains(length))
    }

    private func choose(_ i: Int) {
        // A prepared sentence may be replaced, the person's own words may not.
        let own = !trimmed.isEmpty && !prepared.contains(question)
        topic = topic == i ? 0 : i
        if !own { question = topic == 0 ? "" : text("topic_\(i)_text") }
    }
}

// MARK: reports to the crisis centre

private struct ReportSection: View {
    let report: AppModel.ReportState
    var body: some View {
        Part(title: "report_title") {
            Text(report.on ? news : text("report_off"))
            if report.on { Quiet("report_note") }
        }
    }

    private var news: String {
        func time(_ date: Date) -> String { date.formatted(.dateTime.day().month().hour().minute()) }
        var parts = [text("report_none")]
        if let last = report.last { parts = [text("report_last", time(last)), text(report.received ? "report_received" : "report_unconfirmed")] }
        if let next = report.next { parts.append(text("report_next", time(next))) }
        return parts.joined(separator: " ")
    }
}

// MARK: update

private struct UpdateSection: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        Part(title: "update_title") {
            switch model.update {
            case .checking: Quiet("update_checking")
            case .upToDate: Quiet("update_none")
            case .available(let release):
                Text(text("update_available", release.versionText, (Double(release.size) / 1e6).formatted(.number.precision(.fractionLength(1)))))
                if let note = release.notes[Locale.current.language.languageCode?.identifier ?? "en"] { Text(note).font(.subheadline).foregroundStyle(Color.quiet) }
                Quiet("update_keep")
                Button(text("update_start", release.versionText)) { model.startUpdate(release) }.buttonStyle(MainButton())
            case .downloading: running(text("update_downloading"))
            case .sending(let percent): running(text("update_sending", String(percent)), Double(percent) / 100)
            case .restarting: running(text("update_restarting"))
            case .done(let version): Text(text("update_done", version.description)).font(.headline).foregroundStyle(Color.accent)
            case .failed(let message, let release):
                Text(message.shown).foregroundStyle(Color.problem)
                Button(text("retry")) { if let release { model.startUpdate(release) } else { model.checkForUpdate() } }.buttonStyle(QuietButton())
            }
        }
    }

    @ViewBuilder
    private func running(_ what: String, _ part: Double? = nil) -> some View {
        Text(what).font(.headline).monospacedDigit()
        if let part { ProgressView(value: part) } else { ProgressView() }
        Quiet("update_keep")
    }
}
