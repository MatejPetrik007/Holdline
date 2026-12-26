// SPDX-License-Identifier: GPL-3.0-only
import CoreBluetooth
import HoldlineCore

struct FoundUnit: Identifiable, Equatable {
    let peripheral: CBPeripheral
    let name: String
    let rssi: Int
    var id: UUID { peripheral.identifier }
}

enum BleError: Error {
    case off, denied, missing, pairing
    case failed(String)
}

/// Finds units and connects to them. Everything runs on the main queue.
@MainActor
final class Bluetooth: NSObject, @preconcurrency CBCentralManagerDelegate {
    static let service = CBUUID(string: "6ba1b218-15a8-461f-9fa8-5dcae273eafd")

    private var central: CBCentralManager!
    private var stateWaiters: [CheckedContinuation<Void, Never>] = []
    private var found: [UUID: FoundUnit] = [:]
    private var results: AsyncStream<[FoundUnit]>.Continuation?
    private var units: [UUID: BleUnit] = [:]

    /// The first use makes iOS ask for the permission.
    private func ready() async throws {
        if central == nil { central = CBCentralManager(delegate: self, queue: .main) }
        if central.state == .unknown || central.state == .resetting { await withCheckedContinuation { stateWaiters.append($0) } }
        switch central.state {
        case .poweredOn: return
        case .unauthorized: throw BleError.denied
        case .unsupported: throw BleError.missing
        default: throw BleError.off
        }
    }

    /// Units nearby, strongest first, until the stream is dropped.
    func search() async throws -> AsyncStream<[FoundUnit]> {
        try await ready()
        found = [:]
        let (stream, continuation) = AsyncStream<[FoundUnit]>.makeStream(bufferingPolicy: .bufferingNewest(1))
        results?.finish()
        results = continuation
        continuation.onTermination = { [weak self] _ in Task { @MainActor in self?.stopSearch() } }
        central.scanForPeripherals(withServices: [Self.service], options: [CBCentralManagerScanOptionAllowDuplicatesKey: true])
        return stream
    }

    func stopSearch() {
        results = nil
        if central?.state == .poweredOn { central.stopScan() }
    }

    func connect(_ peripheral: CBPeripheral) async throws -> BleUnit {
        try await ready()
        let unit = BleUnit(peripheral) { [weak self] in self?.central.cancelPeripheralConnection(peripheral) }
        units[peripheral.identifier] = unit
        do {
            try await unit.start { self.central.connect(peripheral) }
            return unit
        } catch {
            unit.close()
            throw error
        }
    }

    // MARK: CBCentralManagerDelegate
    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        guard central.state != .unknown, central.state != .resetting else { return }
        stateWaiters.forEach { $0.resume() }
        stateWaiters = []
        if central.state != .poweredOn { units.values.forEach { $0.ended() } }
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let name = advertisementData[CBAdvertisementDataLocalNameKey] as? String ?? peripheral.name ?? String(peripheral.identifier.uuidString.prefix(8))
        found[peripheral.identifier] = FoundUnit(peripheral: peripheral, name: name, rssi: RSSI.intValue == 127 ? -100 : RSSI.intValue)
        results?.yield(found.values.sorted { $0.rssi > $1.rssi })
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) { units[peripheral.identifier]?.connected() }
    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) { units[peripheral.identifier]?.ended(error) }
    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        // Before the connection stands, this is the end of an earlier one.
        if let unit = units[peripheral.identifier], unit.stands { unit.ended(error) }
    }
}

/// A unit over Bluetooth: Meshtastic's GATT service (src/nimble/NimbleBluetooth.cpp in the pinned firmware). The phone
/// writes ToRadio messages to one characteristic, and reads FromRadio messages from another until it gets an empty one;
/// a third one says when there is something to read.
@MainActor
final class BleUnit: NSObject, UnitPort, @preconcurrency CBPeripheralDelegate {
    private static let toRadio = CBUUID(string: "f75c76d2-129e-4dad-a1dd-7866124401e7")
    private static let fromRadio = CBUUID(string: "2c55e69e-4993-11ed-b878-0242ac120002")
    private static let fromNum = CBUUID(string: "ed9da18c-a800-4f66-a670-aa7547e34453")

    nonisolated let incoming: AsyncStream<Data>
    private nonisolated let out: AsyncStream<Data>.Continuation
    private nonisolated let wake: AsyncStream<Void>.Continuation
    private let wakes: AsyncStream<Void>
    private let peripheral: CBPeripheral
    private let disconnect: () -> Void
    private var characteristics: [CBUUID: CBCharacteristic] = [:]
    private var over = false
    fileprivate private(set) var stands = false

    /// One operation that waits for its delegate call. Reads and writes do not disturb each other.
    private final class Pending {
        var continuation: CheckedContinuation<Data, Error>?
        func finish(_ result: Result<Data, Error>) {
            continuation?.resume(with: result)
            continuation = nil
        }
    }
    private var setup: Pending?, reading: Pending?, writing: Pending?

    fileprivate init(_ peripheral: CBPeripheral, disconnect: @escaping () -> Void) {
        (incoming, out) = AsyncStream.makeStream()
        (wakes, wake) = AsyncStream.makeStream(bufferingPolicy: .bufferingNewest(1))
        self.peripheral = peripheral
        self.disconnect = disconnect
        super.init()
        peripheral.delegate = self
    }

    // MARK: UnitPort
    func send(_ toRadio: Data) async throws {
        guard let c = characteristics[Self.toRadio] else { throw UnitError.disconnected }
        _ = try await operation(\.writing, 15) { self.peripheral.writeValue(toRadio, for: c, type: .withResponse) }
    }

    nonisolated func poll() { wake.yield() }

    nonisolated func close() {
        Task { @MainActor in
            self.ended()
            self.disconnect()
        }
    }

    // MARK: set-up
    fileprivate func start(_ connect: () -> Void) async throws {
        _ = try await operation(\.setup, 20) { connect() }
        _ = try await operation(\.setup, 20) { self.peripheral.discoverServices([Bluetooth.service]) }
        guard let service = peripheral.services?.first(where: { $0.uuid == Bluetooth.service }) else { throw BleError.failed("not a unit") }
        _ = try await operation(\.setup, 20) { self.peripheral.discoverCharacteristics([Self.toRadio, Self.fromRadio, Self.fromNum], for: service) }
        for c in service.characteristics ?? [] { characteristics[c.uuid] = c }
        guard characteristics.count == 3, let fromRadio = characteristics[Self.fromRadio], let fromNum = characteristics[Self.fromNum] else { throw BleError.failed("not a unit") }
        // The first protected read makes iOS ask for the code on the unit's screen.
        _ = try await operation(\.setup, 90) { self.peripheral.readValue(for: fromNum) }
        _ = try await operation(\.setup, 15) { self.peripheral.setNotifyValue(true, for: fromNum) }
        Task {
            do {
                for await _ in wakes {
                    while true {
                        // The unit holds this back until it has something to say during the handshake.
                        let message = try await operation(\.reading, 30) { self.peripheral.readValue(for: fromRadio) }
                        if message.isEmpty { break }
                        out.yield(message)
                    }
                }
            } catch {
                ended()
            }
        }
    }

    private func operation(_ slot: ReferenceWritableKeyPath<BleUnit, Pending?>, _ seconds: Double, _ begin: () -> Void) async throws -> Data {
        if over { throw UnitError.disconnected }
        let pending = Pending()
        self[keyPath: slot] = pending
        let clock = Task {
            try await Task.sleep(for: .seconds(seconds))
            pending.finish(.failure(BleError.failed("a Bluetooth operation timed out")))
        }
        defer { clock.cancel() }
        return try await withCheckedThrowingContinuation {
            pending.continuation = $0
            begin()
        }
    }

    fileprivate func connected() {
        stands = true
        setup?.finish(.success(Data()))
    }

    fileprivate func ended(_ error: Error? = nil) {
        over = true
        let reason: Error = Self.isPairing(error) ? BleError.pairing : UnitError.disconnected
        for pending in [setup, reading, writing] { pending?.finish(.failure(reason)) }
        out.finish()
        wake.finish()
    }

    private static func isPairing(_ error: Error?) -> Bool {
        switch error {
        case let e as CBATTError: [.insufficientAuthentication, .insufficientEncryption, .insufficientAuthorization, .insufficientEncryptionKeySize].contains(e.code)
        case let e as CBError: [.peerRemovedPairingInformation, .encryptionTimedOut].contains(e.code)
        default: false
        }
    }

    private func finish(_ pending: Pending?, _ error: Error?, _ value: Data? = nil) {
        if let error { pending?.finish(.failure(Self.isPairing(error) ? BleError.pairing : error)) } else { pending?.finish(.success(value ?? Data())) }
    }

    // MARK: CBPeripheralDelegate
    func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) { finish(setup, error) }
    func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) { finish(setup, error) }
    func peripheral(_ p: CBPeripheral, didUpdateNotificationStateFor c: CBCharacteristic, error: Error?) { finish(setup, error) }
    func peripheral(_ p: CBPeripheral, didWriteValueFor c: CBCharacteristic, error: Error?) { finish(writing, error) }
    func peripheral(_ p: CBPeripheral, didUpdateValueFor c: CBCharacteristic, error: Error?) {
        if c.uuid == Self.fromRadio { finish(reading, error, c.value) } else {
            finish(setup, error) // the first read; later there is nobody waiting
            poll()
        }
    }
}
