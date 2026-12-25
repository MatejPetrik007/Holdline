// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.app.ble

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothProfile
import android.bluetooth.BluetoothStatusCodes
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import androidx.core.content.ContextCompat
import androidx.core.content.IntentCompat
import cz.holdline.core.UnitException
import cz.holdline.core.UnitPort
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import java.util.UUID
import kotlin.time.Duration
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds

open class BleException(message: String) : Exception(message)
class PairingFailed : BleException("pairing failed")

/**
 * A unit over Bluetooth: Meshtastic's GATT service (src/nimble/NimbleBluetooth.cpp in the pinned firmware). The phone
 * writes ToRadio messages to one characteristic, and reads FromRadio messages from another until it gets an empty one;
 * a third one says when there is something to read.
 */
@SuppressLint("MissingPermission")
class BleUnit private constructor(private val context: Context, private val device: BluetoothDevice) : BluetoothGattCallback(), UnitPort {
    override val incoming = Channel<ByteArray>(Channel.UNLIMITED)

    /** Android runs one GATT operation at a time and silently loses a second one. */
    private val oneAtATime = Mutex()

    @Volatile
    private var pending: CompletableDeferred<ByteArray>? = null
    private val wake = Channel<Unit>(Channel.CONFLATED)
    private var gatt: BluetoothGatt? = null
    private lateinit var toRadio: BluetoothGattCharacteristic
    private lateinit var fromRadio: BluetoothGattCharacteristic

    // ---- UnitPort
    override suspend fun send(toRadio: ByteArray) {
        val g = gatt ?: throw UnitException.Disconnected()
        operation(15.seconds) { g.write(this.toRadio, toRadio) }
    }

    override fun poll() {
        wake.trySend(Unit)
    }

    override fun hurry() {
        gatt?.requestConnectionPriority(BluetoothGatt.CONNECTION_PRIORITY_HIGH)
    }

    fun close() {
        ended()
        gatt?.disconnect()
        gatt?.close()
        gatt = null
    }

    // ---- set-up
    private suspend fun start(scope: CoroutineScope) {
        operation(20.seconds) {
            gatt = device.connectGatt(context, false, this, BluetoothDevice.TRANSPORT_LE)
            gatt != null
        }
        val g = gatt!!
        operation(10.seconds) { g.requestMtu(MTU) }
        operation(20.seconds) { g.discoverServices() }
        val service = g.getService(SERVICE) ?: throw BleException("not a unit")
        toRadio = service.getCharacteristic(TO_RADIO) ?: throw BleException("not a unit")
        fromRadio = service.getCharacteristic(FROM_RADIO) ?: throw BleException("not a unit")
        val fromNum = service.getCharacteristic(FROM_NUM) ?: throw BleException("not a unit")
        pair()
        g.setCharacteristicNotification(fromNum, true)
        val config = fromNum.getDescriptor(CLIENT_CONFIG) ?: throw BleException("no notifications")
        operation(15.seconds) { g.write(config, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE) }
        scope.launch {
            try {
                for (w in wake) {
                    while (true) {
                        // The unit holds this back until it has something to say during the handshake.
                        val message = operation(30.seconds) { g.readCharacteristic(fromRadio) }
                        if (message.isEmpty()) break
                        incoming.send(message)
                    }
                }
            } catch (_: UnitException) {
                ended()
            } catch (_: BleException) {
                ended()
            }
        }
    }

    /** The unit shows a six-digit code and Android asks for it. Doing this first keeps reads from failing half-way. */
    private suspend fun pair() {
        if (device.bondState == BluetoothDevice.BOND_BONDED) return
        val done = CompletableDeferred<Boolean>()
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(c: Context, intent: Intent) {
                val who = IntentCompat.getParcelableExtra(intent, BluetoothDevice.EXTRA_DEVICE, BluetoothDevice::class.java)
                if (who?.address != device.address) return
                when (intent.getIntExtra(BluetoothDevice.EXTRA_BOND_STATE, BluetoothDevice.ERROR)) {
                    BluetoothDevice.BOND_BONDED -> done.complete(true)
                    BluetoothDevice.BOND_NONE -> done.complete(false)
                }
            }
        }
        ContextCompat.registerReceiver(context, receiver, IntentFilter(BluetoothDevice.ACTION_BOND_STATE_CHANGED), ContextCompat.RECEIVER_EXPORTED)
        try {
            if (device.bondState == BluetoothDevice.BOND_NONE && !device.createBond()) throw PairingFailed()
            if (withTimeoutOrNull(90.seconds) { done.await() } != true) throw PairingFailed()
        } finally {
            context.unregisterReceiver(receiver)
        }
    }

    private suspend fun operation(timeout: Duration, begin: () -> Boolean): ByteArray = oneAtATime.withLock {
        val result = CompletableDeferred<ByteArray>()
        pending = result
        try {
            if (!begin()) throw BleException("Android refused a Bluetooth operation")
            withTimeoutOrNull(timeout) { result.await() } ?: throw BleException("a Bluetooth operation timed out")
        } finally {
            pending = null
        }
    }

    private fun finished(status: Int, value: ByteArray = ByteArray(0)) {
        when (status) {
            BluetoothGatt.GATT_SUCCESS -> pending?.complete(value)
            BluetoothGatt.GATT_INSUFFICIENT_AUTHENTICATION, BluetoothGatt.GATT_INSUFFICIENT_ENCRYPTION -> pending?.completeExceptionally(PairingFailed())
            else -> pending?.completeExceptionally(BleException("GATT status $status"))
        }
    }

    private fun ended() {
        pending?.completeExceptionally(UnitException.Disconnected())
        incoming.close()
        wake.close()
    }

    // ---- BluetoothGattCallback
    override fun onConnectionStateChange(g: BluetoothGatt, status: Int, newState: Int) {
        if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) finished(status) else if (newState == BluetoothProfile.STATE_DISCONNECTED) ended()
    }

    // A small MTU is slower but works, so the result does not matter.
    override fun onMtuChanged(g: BluetoothGatt, mtu: Int, status: Int) = finished(BluetoothGatt.GATT_SUCCESS)
    override fun onServicesDiscovered(g: BluetoothGatt, status: Int) = finished(status)
    override fun onDescriptorWrite(g: BluetoothGatt, d: BluetoothGattDescriptor, status: Int) = finished(status)
    override fun onCharacteristicWrite(g: BluetoothGatt, c: BluetoothGattCharacteristic, status: Int) = finished(status)
    override fun onCharacteristicRead(g: BluetoothGatt, c: BluetoothGattCharacteristic, value: ByteArray, status: Int) = finished(status, value)
    override fun onCharacteristicChanged(g: BluetoothGatt, c: BluetoothGattCharacteristic, value: ByteArray) = poll()

    // Android 12 and older call these instead of the two above.
    @Deprecated("Deprecated in Java")
    @Suppress("DEPRECATION")
    override fun onCharacteristicRead(g: BluetoothGatt, c: BluetoothGattCharacteristic, status: Int) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) finished(status, c.value ?: ByteArray(0))
    }

    @Deprecated("Deprecated in Java")
    override fun onCharacteristicChanged(g: BluetoothGatt, c: BluetoothGattCharacteristic) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) poll()
    }

    companion object {
        val SERVICE: UUID = UUID.fromString("6ba1b218-15a8-461f-9fa8-5dcae273eafd")
        private val TO_RADIO = UUID.fromString("f75c76d2-129e-4dad-a1dd-7866124401e7")
        private val FROM_RADIO = UUID.fromString("2c55e69e-4993-11ed-b878-0242ac120002")
        private val FROM_NUM = UUID.fromString("ed9da18c-a800-4f66-a670-aa7547e34453")
        private val CLIENT_CONFIG = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
        private const val MTU = 517

        /** Connects and, the first time, pairs. The reading ends with [scope]. */
        suspend fun connect(context: Context, adapter: BluetoothAdapter, address: String, scope: CoroutineScope): BleUnit {
            var last: Exception = BleException("no connection")
            // Android often drops the first attempt for no reason (status 133).
            repeat(3) {
                val unit = BleUnit(context.applicationContext, adapter.getRemoteDevice(address))
                try {
                    unit.start(scope)
                    return unit
                } catch (e: PairingFailed) {
                    unit.close()
                    throw e
                } catch (e: UnitException) {
                    last = e
                } catch (e: BleException) {
                    last = e
                } catch (e: Throwable) { // cancelled
                    unit.close()
                    throw e
                }
                unit.close()
                delay(700.milliseconds)
            }
            throw last
        }

        private fun BluetoothGatt.write(c: BluetoothGattCharacteristic, value: ByteArray): Boolean =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                writeCharacteristic(c, value, BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT) == BluetoothStatusCodes.SUCCESS
            } else {
                @Suppress("DEPRECATION")
                c.run { writeType = BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT; this.value = value; writeCharacteristic(this) }
            }

        private fun BluetoothGatt.write(d: BluetoothGattDescriptor, value: ByteArray): Boolean =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                writeDescriptor(d, value) == BluetoothStatusCodes.SUCCESS
            } else {
                @Suppress("DEPRECATION")
                d.run { this.value = value; writeDescriptor(this) }
            }
    }
}
