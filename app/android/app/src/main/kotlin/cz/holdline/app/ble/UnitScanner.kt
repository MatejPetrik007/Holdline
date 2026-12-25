// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.app.ble

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.os.ParcelUuid
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow

data class FoundUnit(val name: String, val address: String, val rssi: Int)

/** Units nearby, strongest first. Runs while the flow is collected. The caller holds the Bluetooth permission. */
@SuppressLint("MissingPermission")
fun BluetoothAdapter.findUnits(): Flow<List<FoundUnit>> = callbackFlow {
    val scanner = bluetoothLeScanner ?: run { close(); return@callbackFlow }
    val found = mutableMapOf<String, FoundUnit>()
    val callback = object : ScanCallback() {
        override fun onScanResult(callbackType: Int, result: ScanResult) {
            val name = result.scanRecord?.deviceName ?: result.device.name ?: result.device.address
            found[result.device.address] = FoundUnit(name, result.device.address, result.rssi)
            trySend(found.values.sortedByDescending { it.rssi })
        }

        override fun onScanFailed(errorCode: Int) {
            close(BleException("search failed ($errorCode)"))
        }
    }
    val filter = ScanFilter.Builder().setServiceUuid(ParcelUuid(BleUnit.SERVICE)).build()
    scanner.startScan(listOf(filter), ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), callback)
    awaitClose {
        // Fails when Bluetooth was turned off in the meantime.
        runCatching { scanner.stopScan(callback) }
    }
}
