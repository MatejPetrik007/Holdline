// SPDX-License-Identifier: GPL-3.0-only
import CoreBluetooth
import HoldlineCore
import Observation
import OSLog

private let log = Logger(subsystem: "cz.holdline.app", category: "app")

/// A text of the app with its arguments.
struct Message: Equatable {
    let key: String
    var args: [String] = []
    var shown: String { args.isEmpty ? text(key) : String(format: text(key), arguments: args) }
}

@Observable @MainActor
final class AppModel {
    enum Link: Equatable {
        case idle(Message?), searching([FoundUnit]), connecting(String), connected(demo: Bool)
    }
    enum AlertState: Equatable { case loading, nothing, unsupported, shown(UnitAlert) }
    /// Accepted: the unit has the question. The state says how far it has come since, if the unit's firmware tells.
    enum AskState: Equatable { case ready, sending, accepted(QuestionState), problem(Message) }
    /// The unit's reports to the crisis centre, by the phone's clock.
    struct ReportState: Equatable { let on: Bool, received: Bool, last: Date?, next: Date? }
    enum UpdateState: Equatable {
        case checking, upToDate, available(Release), downloading, sending(percent: Int), restarting, done(Version)
        /// The release can be tried again, when there is one.
        case failed(Message, Release?)

        var busy: Bool {
            switch self { case .downloading, .sending, .restarting: true; default: false }
        }

        /// Running, or just ended: the person is waiting for exactly this.
        var urgent: Bool {
            switch self { case .done, .failed(_, .some): true; default: busy }
        }
    }

    private(set) var link = Link.idle(nil)
    private(set) var unit: UnitInfo?
    private(set) var alert = AlertState.loading
    private(set) var ask = AskState.ready
    private(set) var update = UpdateState.checking
    /// Nil as long as the unit has not told, or when its firmware does not know reports.
    private(set) var report: ReportState?

    /// How to reach the unit, also again after its restart.
    private struct Source { let demo: Bool; let open: () async throws -> any UnitPort }
    @ObservationIgnored private let bluetooth = Bluetooth()
    @ObservationIgnored private lazy var store = ReleaseStore()
    @ObservationIgnored private var source: Source?
    @ObservationIgnored private var client: UnitClient?
    /// The unit's number of the question asked last.
    @ObservationIgnored private var question: UInt32?
    @ObservationIgnored private var linkTask: Task<Void, Never>?
    @ObservationIgnored private var watchTask: Task<Void, Never>?
    @ObservationIgnored private var updateTask: Task<Void, Never>?

    // MARK: finding and connecting
    func search() {
        disconnect()
        link = .searching([])
        linkTask = Task {
            do {
                for await found in try await bluetooth.search() {
                    if Task.isCancelled { return }
                    link = .searching(found)
                }
            } catch {
                if !Task.isCancelled { fail(error) }
            }
        }
    }

    func connect(_ found: FoundUnit) {
        connect(found.name, Source(demo: false) { [bluetooth] in try await bluetooth.connect(found.peripheral) })
    }

    func connectDemo() {
        let flash = DemoUnit.Flash()
        connect("Demo", Source(demo: true) { DemoUnit(flash: flash) })
    }

    func disconnect(_ error: Message? = nil) {
        linkTask?.cancel()
        watchTask?.cancel()
        updateTask?.cancel()
        bluetooth.stopSearch()
        client?.close()
        (client, source, unit, question, report) = (nil, nil, nil, nil, nil)
        (alert, ask, update) = (.loading, .ready, .checking)
        link = .idle(error)
    }

    private func connect(_ name: String, _ to: Source) {
        disconnect()
        link = .connecting(name)
        source = to
        linkTask = Task {
            do {
                let (client, info) = try await open(to)
                if Task.isCancelled { return client.close() }
                use(client, info)
            } catch {
                if !Task.isCancelled { fail(error) }
            }
        }
    }

    private func fail(_ error: Error) {
        log.info("connect: \(String(describing: error))")
        let key = switch error {
        case BleError.off: "bluetooth_off"
        case BleError.denied: "bluetooth_denied"
        case BleError.missing: "bluetooth_missing"
        case BleError.pairing: "error_pairing"
        default: "error_connect"
        }
        disconnect(Message(key: key))
    }

    private func open(_ source: Source) async throws -> (UnitClient, UnitInfo) {
        let client = UnitClient(try await source.open())
        do { return (client, try await client.open()) } catch {
            client.close()
            throw error
        }
    }

    /// From here on this is the connection of the screen.
    private func use(_ client: UnitClient, _ info: UnitInfo) {
        self.client = client
        unit = info
        link = .connected(demo: source?.demo == true)
        // After the update the result stays on the screen instead of a new check.
        if !update.busy { checkForUpdate() }
        watchTask?.cancel()
        watchTask = Task {
            // At once when the unit has something new; every half a minute for what it does not tell by itself.
            let clock = Task {
                while !Task.isCancelled {
                    await refresh(client)
                    try? await Task.sleep(for: .seconds(30))
                }
            }
            defer { clock.cancel() }
            for await _ in client.news { await refresh(client) }
            // An update ends the connection on purpose and deals with it itself.
            if !Task.isCancelled, self.client === client, !update.busy { disconnect(Message(key: "error_lost")) }
        }
    }

    // MARK: alert, language, question
    private func refresh(_ client: UnitClient) async {
        let shown: AlertState
        do { shown = try await client.alert().map(AlertState.shown) ?? .nothing } catch UnitError.refused(_, .unsupported) { shown = .unsupported } catch { return }
        guard self.client === client else { return }
        alert = shown
        if unit?.reports == true { await refreshReports(client) }
    }

    /// What has become of the last question, and the unit's reports to the crisis centre.
    private func refreshReports(_ client: UnitClient) async {
        do {
            if case .accepted = ask, let question {
                let known = try await client.questions().first { $0.id == question }
                if self.client === client, let known, case .accepted = ask { ask = .accepted(known.state) }
            }
            let report = try await client.report(), now = Date()
            guard self.client === client else { return }
            self.report = ReportState(
                on: report.on, received: report.received,
                last: report.sentAgo.map { now.addingTimeInterval(-$0) }, next: report.next.map { now.addingTimeInterval($0) })
        } catch { log.info("reports: \(String(describing: error))") } // the next round asks again
    }

    /// The person has read the alert. The unit tells the crisis centre with its next report.
    func confirm(_ alert: UnitAlert) {
        guard let client else { return }
        Task {
            // Refused when the alert has just ended, which the screen then shows.
            do { try await client.confirm(alert) } catch { log.info("confirm: \(String(describing: error))") }
            await refresh(client)
        }
    }

    func setLanguage(_ code: String) {
        guard let client else { return }
        Task {
            do {
                try await client.setLanguage(code)
                let info = try await client.info()
                if self.client === client { unit = info }
                await refresh(client)
            } catch { log.info("language: \(String(describing: error))") }
        }
    }

    func send(question: String, topic: Int) {
        guard let client else { return }
        ask = .sending
        Task {
            let result: AskState
            do {
                switch try await client.ask(category: UInt8(topic), text: question) {
                case .accepted: result = .accepted(.waiting)
                case .wait(let seconds): result = .problem(Message(key: "ask_wait", args: [String((seconds + 59) / 60)]))
                }
            } catch { result = .problem(message(error)) }
            guard self.client === client else { return }
            ask = result
            if case .accepted = result, unit?.reports == true { await follow(client) }
        }
    }

    /// Notes which question it was and looks at it sooner than usual: the unit sends it within seconds.
    private func follow(_ client: UnitClient) async {
        guard let newest = try? await client.questions().first, self.client === client else { return }
        question = newest.id
        try? await Task.sleep(for: .seconds(10))
        if self.client === client { await refresh(client) }
    }

    func askAgain() { ask = .ready }

    // MARK: update
    func checkForUpdate() {
        guard let client, let unit else { return }
        let demo = source?.demo == true
        update = .checking
        Task {
            let result: UpdateState
            do {
                let releases = demo ? [DemoUnit.firmware().release] : try await store.list()
                result = Release.newest(for: unit, in: releases).map(UpdateState.available) ?? .upToDate
            } catch { result = .failed(Message(key: "error_offline"), nil) }
            if self.client === client { update = result }
        }
    }

    func startUpdate(_ release: Release) {
        guard let client, let source, !update.busy else { return }
        update = .downloading
        updateTask = Task {
            do {
                let firmware = source.demo ? DemoUnit.firmware() : try await store.download(release)
                update = .sending(percent: 0)
                try await send(firmware, client)
                try Task.checkCancellation()
                update = .restarting
                for _ in 0..<20 where await client.isOpen { try await Task.sleep(for: .seconds(1)) }
                client.close()
                guard let (after, info) = try await comeBack(source) else { return disconnect(Message(key: "update_unconfirmed")) }
                use(after, info)
                update = info.version == release.version ? .done(info.version) : .failed(Message(key: "update_unchanged", args: [info.version.description]), release)
            } catch {
                if Task.isCancelled { return }
                log.info("update: \(String(describing: error))")
                if error as? UnitError == .disconnected { disconnect(message(error)) } else { update = .failed(message(error), release) }
            }
        }
    }

    private func send(_ firmware: Firmware, _ client: UnitClient) async throws {
        /// Written on the client's side before the error reaches this one.
        final class Delivered: @unchecked Sendable { var all = false }
        let delivered = Delivered()
        var secondTry = false
        while true {
            do {
                return try await client.update(firmware) { sent, total in
                    delivered.all = sent == total
                    Task { @MainActor in if case .sending = self.update { self.update = .sending(percent: 100 * sent / total) } }
                }
            } catch let error as UnitError {
                if case .refused = error { throw error }
                // With every byte delivered, only the answer to the last request is missing. The version after the restart tells.
                if delivered.all { return }
                if secondTry || error == .disconnected { throw error }
                secondTry = true
            }
        }
    }

    /// The unit needs a moment to start; e-paper boards take longer.
    private func comeBack(_ source: Source) async throws -> (UnitClient, UnitInfo)? {
        let end = Date(timeIntervalSinceNow: 120)
        while Date() < end {
            try await Task.sleep(for: .seconds(source.demo ? 1 : 4))
            if let back = try? await open(source) { return back }
        }
        return nil
    }

    private func message(_ error: Error) -> Message {
        switch error {
        case UnitError.disconnected: Message(key: "error_lost")
        case UnitError.refused(_, .notProvisioned): Message(key: "banner_not_activated")
        case UnitError.refused(_, let status): Message(key: "error_refused", args: ["\(status)"])
        case is BadFirmware: Message(key: "error_signature")
        case is URLError: Message(key: "error_offline")
        default: Message(key: "error_no_answer")
        }
    }
}
